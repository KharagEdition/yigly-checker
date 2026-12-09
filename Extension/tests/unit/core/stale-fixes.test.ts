// Suggestions left after a change (owner report 2026-12-01 on Desktop, whose rules these port: cards
// offered "format → fothat rmat", "written → writtenadd", "Safety → SAfety"). Same cases as
// `stale_tests` in Desktop/src-tauri/src/session.rs.
import { describe, expect, it } from "vitest";
import { changes, follow, locateIn, type ReviewIssue } from "../../../src/core/issue";
import { cards, CheckSession, TRIGGER_BUTTON } from "../../../src/core/session";

type Fix = [start: number, original: string, replacement: string];

const issue = (id: number, start: number, original: string, replacement: string): ReviewIssue => ({
  id,
  type: "grammar",
  start,
  end: start + original.length,
  original,
  replacement,
  explanation: "",
  confidence: 0.9,
});

function checked(text: string, fixes: Fix[]): CheckSession {
  const s = new CheckSession({});
  s.setText(text);
  const req = s.check(TRIGGER_BUTTON)!;
  const corrections = fixes.map(([start, original, replacement]) => ({
    error_type: "grammar" as const,
    original,
    replacement,
    start_index: start,
    end_index: start + original.length,
    explanation: "fix",
    confidence: 0.9,
  }));
  s.finishCheck(req, { ok: true, response: { original: text, corrections }, requestId: "req-1" });
  return s;
}

const places = (s: CheckSession) => s.state.issues.map((i) => [i.start, i.original]);
const shown = (s: CheckSession) => cards(s.state).map((c) => `${c.word.before} → ${c.word.after}`);

describe("suggestions left after a change", () => {
  it("Accept all moves an insertion it leaves in the list", () => {
    const s = checked("I tthinkk format is fine", [
      [2, "tthinkk", "think"],
      [10, "", "that "],
    ]);
    // The insertion is a possible issue here, which Accept all never applies.
    const state = (s as unknown as { st: { issues: ReviewIssue[] } }).st;
    state.issues[1]!.options = ["that "];
    s.acceptAll();
    expect(s.state.text).toBe("I think format is fine");
    expect(places(s)).toEqual([[8, ""]]);
  });

  it("an insertion follows text typed before it, or goes", () => {
    const s = checked("Well, we can to the list", [[13, "", "add "]]);
    s.setText("I had written. Well, we can to the list");
    expect(places(s)).toEqual([[28, ""]]);
    s.setText("I had written. Well, we can now to the list");
    expect(shown(s)).toEqual([]);
  });

  it("a short fix is never moved into another word", () => {
    const s = checked("We saw a dog", [[7, "a", "A"]]);
    s.setText("Safety first. We saw a dog");
    expect(places(s)).toEqual([[21, "a"]]);
  });

  it("the search nearby takes whole words only", () => {
    expect(locateIn(issue(0, 3, "a", "A"), "Safety first")).toBeNull();
    expect(locateIn(issue(0, 0, "for", "from"), "the format")).toBeNull();
    expect(locateIn(issue(0, 1, "for", "from"), "format for me")).toEqual([7, 10]);
    expect(locateIn(issue(0, 0, "to", "too"), "go to bed")).toBeNull();
    expect(locateIn(issue(0, 0, "ཤིས", "ཤེས"), "བཀྲ་ཤིས་བདེ།")).toEqual([4, 7]);
    expect(locateIn(issue(0, 0, "ཤིས", "ཤེས"), "བཀྲ་ཤིསུ་")).toBeNull();
  });

  it("separate changes stay separate, and a fix under one goes", () => {
    expect(changes("teh cat saw teh dog", "the cat saw the big dog")).toEqual([
      { start: 0, end: 3, len: 3 },
      { start: 12, end: 15, len: 7 },
    ]);
    const fixes = [issue(0, 0, "teh", "the"), issue(1, 8, "sat", "sits"), issue(2, 15, "teh", "the")];
    const kept = follow(fixes, "teh cat sat on teh mat", "the big cat sat on a mat", "unknown");
    expect(kept.map((i) => [i.id, i.start])).toEqual([[1, 12]]);
  });
});
