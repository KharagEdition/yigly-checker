import { describe, expect, it } from "vitest";
import { countLabel, PROBLEM_TEXT, problemText, searchWords } from "./dictionary";

describe("personal dictionary words", () => {
  it("says every refusal of the core and the backend as a sentence", () => {
    for (const code of ["empty", "too_long", "has_space", "mixed_script", "unsupported_character", "no_letter", "too_many_syllables", "list_full"]) {
      expect(PROBLEM_TEXT[code], code).toBeTruthy();
      expect(problemText(code)).toBe(PROBLEM_TEXT[code]);
    }
    expect(problemText("list_full")).toContain("1,000");
    expect(problemText(new Error("has_space"))).toBe(PROBLEM_TEXT.has_space);
    // Anything else is shown as it came (never empty).
    expect(problemText("Can't reach Yigly.")).toBe("Can't reach Yigly.");
    expect(problemText(undefined)).toBe("Something went wrong. Try again.");
  });

  it("counts against the limit", () => {
    expect(countLabel(0)).toBe("0 / 1,000");
    expect(countLabel(1000)).toBe("1,000 / 1,000");
  });

  it("searches without caring about English case, Tibetan as written", () => {
    const words = ["Samye", "momo", "བསམ་ཡས", "Lhasa"];
    expect(searchWords(words, "SAM")).toEqual(["Samye"]);
    expect(searchWords(words, " ")).toEqual(words);
    expect(searchWords(words, "ཡས")).toEqual(["བསམ་ཡས"]);
    expect(searchWords(words, "zz")).toEqual([]);
  });
});
