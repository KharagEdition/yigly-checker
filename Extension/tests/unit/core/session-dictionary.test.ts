// The check session and the personal dictionary: fixes that touch a dictionary word are never shown,
// and adding a word takes its cards away at once, with no new check.
import { describe, expect, it } from "vitest";
import type { Correction } from "../../../src/core/api-types";
import type { CheckAnswer } from "../../../src/core/session";
import { CheckSession, dictionaryWordFor, withoutWords } from "../../../src/core/session";

const TEXT = "We went to Samye with Tashi, teh monk.";

function fix(text: string, original: string, replacement: string, type: Correction["error_type"] = "spelling"): Partial<Correction> {
  const start = text.indexOf(original);
  return { error_type: type, original, replacement, start_index: start, end_index: start + original.length, explanation: "", confidence: 0.9 };
}

const ANSWER: CheckAnswer = {
  original: TEXT,
  corrections: [fix(TEXT, "Samye", "Same"), fix(TEXT, "Tashi", "Tashi,", "punctuation"), fix(TEXT, "teh", "the")],
  possibleIssues: [],
};

function checked(words: string[] = []) {
  const s = new CheckSession();
  s.setDictionary(words);
  s.setText(TEXT);
  const req = s.check()!;
  s.finishCheck(req, { ok: true, response: ANSWER, requestId: "r1" });
  return s;
}

const originals = (s: CheckSession) => s.state.issues.map((i) => i.original);

describe("the session with a dictionary", () => {
  it("never shows a fix that changes a dictionary word", () => {
    expect(originals(checked())).toEqual(["Samye", "Tashi", "teh"]);
    expect(originals(checked(["Samye"]))).toEqual(["Tashi", "teh"]);
  });

  it("drops every card touching a word the moment it is added, and keeps the rest", () => {
    const s = checked();
    s.setDictionary(["Samye"]);
    expect(originals(s)).toEqual(["Tashi", "teh"]);
    // A fix that keeps the word (a comma after it) stays.
    s.setDictionary(["Samye", "Tashi"]);
    expect(originals(s)).toEqual(["Tashi", "teh"]);
    // Nothing was sent again: the text still counts as checked.
    expect(s.check()).toBeNull();
  });

  it("filters the basic check's answer too", () => {
    const s = new CheckSession();
    s.setDictionary(["teh"]);
    s.setText(TEXT);
    expect(s.finishBasic(TEXT, ANSWER)).toBe(true);
    expect(originals(s)).toEqual(["Samye", "Tashi"]);
  });

  it("filters a kept field when it comes back after a word was added", () => {
    const s = checked();
    s.park("field-a");
    s.setDictionary(["teh"]);
    s.resume("field-a", TEXT);
    expect(originals(s)).toEqual(["Samye", "Tashi"]);
  });

  it("drops a possible issue on a word unless every option keeps it", () => {
    const text = "ལྷ་སར་ཕྱིན།";
    const issues = [
      { id: 0, type: "grammar" as const, start: 0, end: 4, original: "ལྷ་ས", replacement: "ལྷ་ཟ", explanation: "", confidence: 0.5, options: ["ལྷ་ཟ"] },
      { id: 1, type: "grammar" as const, start: 4, end: 6, original: "ར་", replacement: "འི་", explanation: "", confidence: 0.5, options: ["འི་"] },
    ];
    expect(withoutWords(issues, text, ["ལྷ་ས"]).map((i) => i.id)).toEqual([1]);
  });

  it("offers 'Add to dictionary' only for one word whose fix the word would take away", () => {
    const s = checked();
    const byOriginal = (o: string) => s.state.issues.find((i) => i.original === o)!;
    expect(dictionaryWordFor(byOriginal("Samye"), TEXT)).toBe("Samye");
    expect(dictionaryWordFor(byOriginal("teh"), TEXT)).toBe("teh");
    // "Tashi" → "Tashi,": adding Tashi would not remove the comma fix.
    expect(dictionaryWordFor(byOriginal("Tashi"), TEXT)).toBeNull();
    const two = { id: 9, type: "grammar" as const, start: 0, end: 7, original: "We went", replacement: "We go", explanation: "", confidence: 1 };
    expect(dictionaryWordFor(two, TEXT)).toBeNull();
  });

  it("returns the dismissed fix, so its word can be counted", () => {
    const s = checked();
    const id = s.state.issues.find((i) => i.original === "Samye")!.id;
    expect(s.dismiss(id)?.original).toBe("Samye");
    expect(s.dismiss(id)).toBeNull();
  });
});
