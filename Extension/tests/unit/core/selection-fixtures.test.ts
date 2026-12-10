// Runs every case in shared/selection-fixtures/ (see its README) against the extension:
//  - snap.json: the snapSelection port (core/selection.ts) gives the server's range;
//  - filter.json: the server's answer for the case (its kept fixes and range) goes through the
//    extension's real Fix path (SelectionAssist → CheckSession → core/offsets.ts → the textarea
//    adapter), and Accept all leaves the field holding `expected.corrected`, with the popup's range
//    on the returned selection;
//  - the offsets the extension sends for a selection after an emoji, a decomposed Tibetan letter and
//    across lines, and the window of a long field mapped back (§4.1).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { WorkerRequest } from "../../../src/bg/wire";
import { fixWindow, selectionEligible, snapSelection, usedRange, MAX_CONTEXT_CHARS, MAX_SELECTION_CHARS } from "../../../src/core/selection";
import { assistOn, flush, trusted } from "../helpers/assist";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../../shared/selection-fixtures");

interface Range {
  start: number;
  end: number;
}
interface SnapCase {
  name: string;
  input: { text: string; selection: Range };
  expected: Range;
}
interface FixtureCorrection {
  start_index: number;
  end_index: number;
  original: string;
  replacement: string;
}
interface FilterCase {
  name: string;
  input: { text: string; selection: Range; corrections: FixtureCorrection[] };
  expected: { kept: number[]; selection: Range & { original: string; corrected: string }; corrected: string };
}

const load = <T>(file: string): T[] => JSON.parse(readFileSync(join(DIR, file), "utf8")) as T[];
const snapCases = load<SnapCase>("snap.json");
const filterCases = load<FilterCase>("filter.json");

describe("shared/selection-fixtures/snap.json: the snapSelection port", () => {
  it("has cases", () => expect(snapCases.length).toBeGreaterThan(10));
  for (const c of snapCases) {
    it(c.name, () => {
      expect(snapSelection(c.input.text, c.input.selection)).toEqual(c.expected);
    });
  }

  it("never shrinks and is idempotent on every case", () => {
    for (const c of snapCases) {
      const once = snapSelection(c.input.text, c.input.selection);
      expect(once.start).toBeLessThanOrEqual(c.input.selection.start);
      expect(once.end).toBeGreaterThanOrEqual(c.input.selection.end);
      expect(snapSelection(c.input.text, once), c.name).toEqual(once);
    }
  });

  it("clamps a range outside the text instead of reading past it", () => {
    expect(snapSelection("abc", { start: -4, end: 99 })).toEqual({ start: 0, end: 3 });
  });
});

describe("shared/selection-fixtures/filter.json: the server's answer through the extension's Fix and Accept all", () => {
  const open: { cleanup: () => void }[] = [];
  afterEach(() => {
    for (const h of open.splice(0)) h.cleanup();
  });

  for (const c of filterCases) {
    it(c.name, async () => {
      const { text, selection, corrections } = c.input;
      // What the server answers for this case: the kept fixes, offsets into the text as sent.
      const kept = c.expected.kept.map((i) => ({ ...corrections[i]!, error_type: "grammar", explanation: "", confidence: 0.9 }));
      const answer = { original: text, corrections: kept, possibleIssues: [], selection: c.expected.selection };
      const h = assistOn(text, (req) => (req.action === "check" ? { ok: true, data: { answer, requestId: "r1" } } : { ok: true, data: { premium: true } }));
      open.push(h);

      await h.select(selection.start, selection.end);
      expect(h.assist.state.button).toEqual(selection);
      h.assist.buttonClick(trusted);
      await flush();

      // The request: the whole text (short field) and the selection's offsets into it, untrimmed.
      const check = h.asks.find((a): a is Extract<WorkerRequest, { action: "check" }> => a.action === "check")!;
      expect(check).toEqual({ action: "check", text, selection, key: expect.any(String) });
      // The popup moves to the range the server used.
      expect(h.assist.state.range).toEqual({ start: c.expected.selection.start, end: c.expected.selection.end });
      const fix = h.view().popup!.fix;
      expect(fix.status).toBe("done");
      expect(fix.cards).toHaveLength(kept.length);

      h.assist.actions.acceptAll(trusted);
      await flush(12);
      expect(h.ta.value).toBe(c.expected.corrected);
      const { start } = c.expected.selection;
      expect(h.assist.state.range).toEqual({ start, end: start + c.expected.selection.corrected.length });
      expect(h.ta.value.slice(start, start + c.expected.selection.corrected.length)).toBe(c.expected.selection.corrected);
      if (kept.length > 0) expect(h.view().popup!.fix.applied).toBe(true);
    });
  }
});

describe("offsets the extension sends (UTF-16 units into the text as sent)", () => {
  const cases: { name: string; text: string; pick: string; at: number }[] = [
    { name: "after an emoji (two units)", text: "I 😀 has a apple", pick: "has", at: 5 },
    { name: "after a decomposed Tibetan letter (U+0F71 U+0F72, not NFC-composed)", text: "ཀཱི་ བཀྲ་ཤིས", pick: "བཀྲ", at: 5 },
    { name: "across lines", text: "first line\nsecond has a apple\nthird", pick: "has a apple\nthird", at: 18 },
  ];
  for (const k of cases) {
    it(k.name, async () => {
      expect(k.text.indexOf(k.pick)).toBe(k.at);
      const sel = { start: k.at, end: k.at + k.pick.length };
      const h = assistOn(k.text, () => ({ ok: true, data: { answer: { original: k.text, corrections: [], selection: sel }, requestId: "r" } }));
      await h.select(sel.start, sel.end);
      h.assist.buttonClick(trusted);
      await flush();
      const check = h.asks.find((a) => a.action === "check") as Extract<WorkerRequest, { action: "check" }>;
      expect(check.text.slice(check.selection!.start, check.selection!.end)).toBe(k.pick);
      expect(check.selection).toEqual(sel);
      h.cleanup();
    });
  }
});

describe("fixWindow: a long field sends at most 5,000 characters around the selection", () => {
  const para = (word: string, n: number) => Array.from({ length: n }, () => word).join(" ");

  it("sends a short field whole", () => {
    const w = fixWindow("abc def", { start: 4, end: 7 });
    expect(w).toEqual({ start: 0, part: "abc def", selection: { start: 4, end: 7 } });
  });

  it("holds the whole selection, maps it into the window, and the server's range maps back", () => {
    // Three long paragraphs, emoji and Tibetan in the selected one.
    const text = `${para("alpha", 600)}\n${para("beta", 300)} 😀 has བཀྲ་ཤིས a apple ${para("gamma", 300)}\n${para("delta", 600)}`;
    expect(text.length).toBeGreaterThan(MAX_CONTEXT_CHARS);
    const start = text.indexOf("has");
    const sel = { start, end: text.indexOf("apple") + 5 };
    const w = fixWindow(text, sel);
    expect(w.part.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    expect(text.slice(w.start, w.start + w.part.length)).toBe(w.part);
    expect(w.part.slice(w.selection.start, w.selection.end)).toBe(text.slice(sel.start, sel.end));
    // Context on both sides.
    expect(w.selection.start).toBeGreaterThan(100);
    expect(w.part.length - w.selection.end).toBeGreaterThan(100);
    // The server's range (offsets into the window) maps back onto the field's text.
    const server = { selection: { start: w.selection.start, end: w.selection.end } };
    expect(usedRange(server, w)).toEqual(sel);
  });

  it("never cuts a surrogate pair at a window edge, and cuts at whitespace when it can", () => {
    const filler = "😀".repeat(2000) + " word ".repeat(400);
    const text = `${filler}has a apple${filler}`;
    const at = text.indexOf("has a apple");
    const w = fixWindow(text, { start: at, end: at + 11 });
    expect(w.part.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    const first = w.part.charCodeAt(0);
    expect(first >= 0xdc00 && first <= 0xdfff).toBe(false);
    const last = w.part.charCodeAt(w.part.length - 1);
    expect(last >= 0xd800 && last <= 0xdbff).toBe(false);
    expect(w.part.slice(w.selection.start, w.selection.end)).toBe("has a apple");
  });

  it("a selection in one huge paragraph still sits whole in the window", () => {
    const text = para("word", 3000);
    const sel = { start: 7000, end: 9500 };
    const w = fixWindow(text, sel);
    expect(w.part.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    expect(w.start).toBeLessThanOrEqual(sel.start);
    expect(w.start + w.part.length).toBeGreaterThanOrEqual(sel.end);
  });

  it("usedRange ignores a missing or broken range and never shrinks the asked one", () => {
    const w = fixWindow("one two three", { start: 4, end: 7 });
    for (const bad of [null, {}, { selection: null }, { selection: { start: "4", end: 7 } }, { selection: { start: 7, end: 4 } }, { selection: { start: 0, end: 99 } }]) {
      expect(usedRange(bad, w), JSON.stringify(bad)).toEqual({ start: 4, end: 7 });
    }
    expect(usedRange({ selection: { start: 5, end: 6 } }, w)).toEqual({ start: 4, end: 7 });
    expect(usedRange({ selection: { start: 0, end: 7 } }, w)).toEqual({ start: 0, end: 7 });
  });
});

describe("selectionEligible: which selections get the button (§1.1, §5.4)", () => {
  it("not empty, not only whitespace, at most 3,000 characters after trimming", () => {
    expect(selectionEligible("abc", null)).toBe(false);
    expect(selectionEligible("abc", { start: 1, end: 1 })).toBe(false);
    expect(selectionEligible("a  \n b", { start: 1, end: 4 })).toBe(false);
    expect(selectionEligible("abc", { start: 0, end: 4 })).toBe(false);
    expect(selectionEligible(" abc ", { start: 0, end: 5 })).toBe(true);
    const long = "x".repeat(MAX_SELECTION_CHARS);
    expect(selectionEligible(`  ${long}  `, { start: 0, end: long.length + 4 })).toBe(true);
    expect(selectionEligible(`${long}y`, { start: 0, end: long.length + 1 })).toBe(false);
  });
});
