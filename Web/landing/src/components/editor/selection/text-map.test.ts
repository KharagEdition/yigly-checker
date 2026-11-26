import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-client", () => ({ apiClient: {}, ApiError: class extends Error {} }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), languageOf: () => "en" }));

import { docFor, loadFixtures, type FilterCase, type SnapCase } from "./fixtures";
import { buildTextMap, offsetsOf, posOfOffset, rangeOf, textOfRange } from "./text-map";
import { eligibleSelection, innerRange, snappedRange } from "./useSelectionAssist";

let editor: Editor;
beforeEach(() => {
  editor = new Editor({ extensions: [StarterKit] });
});
afterEach(() => editor.destroy());

const text = () => editor.getText({ blockSeparator: "\n\n" });
/** Document range of the first occurrence of `needle` in the plain text. */
const find = (needle: string, from = 0) => {
  const map = buildTextMap(editor.state.doc);
  const at = map.text.indexOf(needle, from);
  if (at < 0) throw new Error(`no ${needle}`);
  return rangeOf(map, at, at + needle.length);
};

describe("the plain text is exactly what the editor sends", () => {
  const html: Record<string, string> = {
    paragraphs: "<p>one</p><p>two</p>",
    "empty paragraph": "<p>one</p><p></p><p>two</p>",
    "line break": "<p>one<br>two</p>",
    list: "<ul><li><p>apples</p></li><li><p>pears</p></li></ul><p>after</p>",
    quote: "<blockquote><p>quoted</p><p>more</p></blockquote><p>after</p>",
    heading: "<h2>Title</h2><p>body <strong>bold</strong> text</p>",
  };
  for (const [name, h] of Object.entries(html)) {
    it(name, () => {
      editor.commands.setContent(h);
      const map = buildTextMap(editor.state.doc);
      expect(map.text).toBe(text());
      // Every word maps to its own document range and back.
      for (const w of map.text.split(/\s+/).filter(Boolean)) {
        const r = find(w);
        expect(editor.state.doc.textBetween(r.from, r.to)).toBe(w);
        expect(map.text.slice(offsetsOf(map, r.from, r.to).start, offsetsOf(map, r.from, r.to).end)).toBe(w);
      }
    });
  }
});

describe("positions <-> UTF-16 offsets", () => {
  it("after an emoji (a surrogate pair is two units)", () => {
    editor.commands.setContent(docFor("I \u{1F600} you"));
    const r = find("you");
    expect(offsetsOf(buildTextMap(editor.state.doc), r.from, r.to)).toEqual({ start: 5, end: 8 });
    expect(r.to - r.from).toBe(3);
    // The emoji itself is two units in both.
    const e = find("\u{1F600}");
    expect(e.to - e.from).toBe(2);
  });

  it("a decomposed letter keeps its combining mark, and a mid-letter selection grows to the word", () => {
    editor.commands.setContent(docFor("café au lait"));
    const map = buildTextMap(editor.state.doc);
    expect(map.text).toBe("café au lait");
    const r = rangeOf(map, 3, 4); // the "e" alone, without its accent
    const snapped = snappedRange(editor.state.doc, r.from, r.to)!;
    expect(snapped.text).toBe("café");
    expect(offsetsOf(map, snapped.range.from, snapped.range.to)).toEqual({ start: 0, end: 5 });
  });

  it("a Tibetan stack is never cut; a syllable is a word", () => {
    // བསྒྲུབས་པ། : the stack སྒྲུ is ས + ྒ + ྲ + ུ
    const bo = "བསྒྲུབས་པ།";
    editor.commands.setContent(docFor(bo));
    const map = buildTextMap(editor.state.doc);
    const r = rangeOf(map, 3, 4); // the subjoined ྲ alone
    const snapped = snappedRange(editor.state.doc, r.from, r.to)!;
    expect(snapped.text).toBe("བསྒྲུབས");
    expect(textOfRange(editor.state.doc, snapped.range.from, snapped.range.to)).toBe(snapped.text);
  });

  it("a selection across paragraphs counts the \\n\\n separators", () => {
    editor.commands.setContent(docFor("Frist line.\n\nSecond lien."));
    const map = buildTextMap(editor.state.doc);
    const from = find("line").from;
    const to = find("lien").to;
    expect(offsetsOf(map, from, to)).toEqual({ start: 6, end: 24 });
    expect(textOfRange(editor.state.doc, from, to)).toBe("line.\n\nSecond lien");
    // Positions inside the separator go to the next paragraph (start) or the previous one (end).
    expect(posOfOffset(map, 12, "start")).toBe(find("Second").from);
    expect(posOfOffset(map, 12, "end")).toBe(find(".").to);
  });

  it("a whole-paragraph selection starts at the paragraph's text", () => {
    editor.commands.setContent(docFor("one\n\ntwo"));
    const map = buildTextMap(editor.state.doc);
    // From the very start of the document to the end: the whole text.
    expect(offsetsOf(map, 0, editor.state.doc.content.size)).toEqual({ start: 0, end: 8 });
  });

  it("innerRange leaves the spaces at the edges in place", () => {
    editor.commands.setContent(docFor("say  hello  there"));
    const map = buildTextMap(editor.state.doc);
    const r = rangeOf(map, 3, 12); // "  hello  "
    const inner = innerRange(editor.state.doc, r);
    expect(inner.text).toBe("hello");
    expect(editor.state.doc.textBetween(inner.range.from, inner.range.to)).toBe("hello");
  });
});

describe("shared/selection-fixtures: the editor's offsets are the ones the server expects", () => {
  const filter = loadFixtures<FilterCase>("filter");
  const snap = loadFixtures<SnapCase>("snap").filter((c) => !/^\s|\s$/.test(c.input.text));
  it.each([...filter, ...snap].map((c) => [c.name, c] as const))("%s", (_n, c) => {
    editor.commands.setContent(docFor(c.input.text));
    const map = buildTextMap(editor.state.doc);
    expect(map.text).toBe(c.input.text);
    const r = rangeOf(map, c.input.selection.start, c.input.selection.end);
    expect(offsetsOf(map, r.from, r.to)).toEqual(c.input.selection);
    const s = snappedRange(editor.state.doc, r.from, r.to)!;
    const expected = "kept" in c.expected ? c.expected.selection : c.expected;
    expect(offsetsOf(map, s.range.from, s.range.to)).toEqual({ start: expected.start, end: expected.end });
  });
});

describe("which selections get the button", () => {
  it("not empty, not only spaces, at most 3,000 characters", () => {
    editor.commands.setContent(docFor("a   b"));
    editor.commands.setTextSelection({ from: 2, to: 2 });
    expect(eligibleSelection(editor)).toBeNull();
    editor.commands.setTextSelection({ from: 2, to: 5 }); // the spaces
    expect(eligibleSelection(editor)).toBeNull();
    editor.commands.setTextSelection({ from: 1, to: 6 });
    expect(eligibleSelection(editor)).toMatchObject({ from: 1, to: 6 });
    editor.commands.setContent(docFor("x".repeat(3001)));
    editor.commands.selectAll();
    expect(eligibleSelection(editor)).toBeNull();
    editor.commands.setContent(docFor(` ${"x".repeat(3000)} `));
    editor.commands.selectAll();
    expect(eligibleSelection(editor)).not.toBeNull();
  });
});
