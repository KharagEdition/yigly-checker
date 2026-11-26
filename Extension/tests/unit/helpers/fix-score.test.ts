import { describe, expect, it } from "vitest";
import { errorLocationProblems, errorSpots, isRightFix, overlaps, protectedSpots, tokenDistance, tokens } from "./fix-score";

describe("fix scoring for the Harper measurement", () => {
  it("splits words and punctuation, keeping inner apostrophes", () => {
    expect(tokens("It's Pema's book, isn't it?")).toEqual(["It's", "Pema's", "book", ",", "isn't", "it", "?"]);
    expect(tokens("the students' bags")).toEqual(["the", "students", "'", "bags"]);
  });

  it("counts token edits", () => {
    expect(tokenDistance(tokens("She go home"), tokens("She goes home"))).toBe(1);
    expect(tokenDistance(tokens("a b c"), tokens("a c"))).toBe(1);
    expect(tokenDistance([], tokens("a b"))).toBe(2);
  });

  it("a fix is right only when it moves the text toward the expected text", () => {
    const input = "I recieved the letter in july.";
    const expected = "I received the letter in July.";
    expect(isRightFix(input, "I received the letter in july.", expected)).toBe(true);
    expect(isRightFix(input, "I recieved the letter in July.", expected)).toBe(true);
    // A poor suggestion on a real mistake changes one wrong word into another: not right.
    expect(isRightFix(input, "I recieved the letter in jury.", expected)).toBe(false);
    // homeworks → homework's is no closer to "homework".
    expect(isRightFix("three homeworks", "three homework's", "three pieces of homework")).toBe(false);
    // Changing a correct word is a false alarm.
    expect(isRightFix(input, "I recieved the letter in july!", expected)).toBe(false);
  });

  it("finds error spots and protected words", () => {
    // Only the changed word counts as the error spot, not the name next to it.
    expect(errorSpots("Dawa win the debate.", [{ wrong: "Dawa win", right: "Dawa won" }, { wrong: "missing", right: "x" }])).toEqual([[5, 8]]);
    expect(errorSpots("I ate Pemas momo.", [{ wrong: "Pemas", right: "Pema's" }])).toEqual([[6, 11]]);
    // A missing comma after "Yangchen" touches that word.
    expect(errorSpots("Yangchen please sit.", [{ wrong: "Yangchen please", right: "Yangchen, please" }])).toEqual([[0, 8]]);
    // A comma changed into a full stop is the punctuation and the next word, not the name before it.
    expect(errorSpots("in Leh, please call.", [{ wrong: "Leh, please", right: "Leh. Please" }])).toEqual([[6, 14]]);
    expect(protectedSpots("Tenzin met Tenzing in Leh.", ["Tenzin", "Leh"])).toEqual([
      { word: "Tenzin", at: [0, 6] },
      { word: "Leh", at: [22, 25] },
    ]);
    expect(overlaps([0, 3], [3, 5])).toBe(false);
    expect(overlaps([0, 4], [3, 5])).toBe(true);
  });

  it("reports errors it cannot place: missing from the input, there more than once, or empty", () => {
    const input = "The meeting is scheduled on tommorow at 11 am.";
    expect(errorLocationProblems(input, [{ wrong: "tommorow" }, { wrong: "scheduled on" }])).toEqual([]);
    // Written against the text after the first fix ("tomorrow"), so not in the input (case 088 before the fix).
    expect(errorLocationProblems(input, [{ wrong: "tommorow" }, { wrong: "scheduled on tomorrow" }])).toEqual([
      'error 2: "scheduled on tomorrow" is not in the input',
    ]);
    // "the" is there twice: errorSpots would take the first, maybe the wrong one.
    expect(errorLocationProblems("the cat and the dog", [{ wrong: "the" }])).toEqual(['error 1: "the" occurs more than once in the input']);
    expect(errorLocationProblems("aaa", [{ wrong: "aa" }])).toEqual(['error 1: "aa" occurs more than once in the input']);
    expect(errorLocationProblems(input, [{ wrong: "" }])).toEqual(["error 1: empty wrong text"]);
  });
});
