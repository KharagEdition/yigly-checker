import { describe, expect, it } from "vitest";
import { countLabel, DEFAULT_MAX_WORDS, PROBLEM_TEXT, problemText, searchWords } from "./dictionary";

describe("personal dictionary words", () => {
  it("says every refusal of the core and the backend as a sentence", () => {
    for (const code of ["empty", "too_long", "has_space", "mixed_script", "unsupported_character", "no_letter", "too_many_syllables", "list_full"]) {
      expect(PROBLEM_TEXT[code], code).toBeTruthy();
      expect(problemText(code)).toBe(PROBLEM_TEXT[code]);
    }
    expect(problemText(new Error("has_space"))).toBe(PROBLEM_TEXT.has_space);
    // Anything else is shown as it came (never empty).
    expect(problemText("Can't reach Yigly.")).toBe("Can't reach Yigly.");
    expect(problemText(undefined)).toBe("Something went wrong. Try again.");
  });

  it("says the account's limit when the list is full", () => {
    // The core sends the limit with the code.
    expect(problemText("list_full:5000")).toBe("Your dictionary is full (5,000 words on your plan). Remove a word to add another.");
    expect(problemText(new Error("list_full:50000"))).toContain("50,000 words");
    expect(problemText("list_full:5000", "bo")).toContain("5000");
    // A bare code: the limit the window knows, else the default (Free) one.
    expect(problemText("list_full", "en", 5000)).toContain("5,000 words");
    expect(problemText("list_full")).toContain(`${DEFAULT_MAX_WORDS} words`);
    expect(problemText("list_full:abc")).toBe("list_full:abc");
  });

  it("counts against the account's limit", () => {
    expect(countLabel(0)).toBe(`0 / ${DEFAULT_MAX_WORDS}`);
    expect(countLabel(12, 5000)).toBe("12 / 5,000");
    expect(countLabel(50000, 50000)).toBe("50,000 / 50,000");
    // Over it after the plan went down.
    expect(countLabel(120, 100)).toBe("120 / 100");
  });

  it("searches without caring about English case, Tibetan as written", () => {
    const words = ["Samye", "momo", "བསམ་ཡས", "Lhasa"];
    expect(searchWords(words, "SAM")).toEqual(["Samye"]);
    expect(searchWords(words, " ")).toEqual(words);
    expect(searchWords(words, "ཡས")).toEqual(["བསམ་ཡས"]);
    expect(searchWords(words, "zz")).toEqual([]);
  });
});
