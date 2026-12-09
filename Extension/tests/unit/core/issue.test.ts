// Ports of the #[test]s in Desktop/src-tauri/src/issue.rs, plus checks of the TS-only helpers.
import { describe, expect, it } from "vitest";
import {
  acceptableReplacement,
  anchor,
  issueTypeFromErrorType,
  isWordBoundary,
  keepsListMarkers,
  locateIn,
  MAX_REPLACEMENT,
  replaceRange,
  rustTrim,
  wordChange,
  type ReviewIssue,
} from "../../../src/core/issue";

function issue(id: number, start: number, end: number, original: string, replacement: string): ReviewIssue {
  return { id, type: "grammar", start, end, original, replacement, explanation: "", confidence: 0.9 };
}

describe("issue (port of issue.rs)", () => {
  it("huge offsets do not panic", () => {
    const max = Number.MAX_SAFE_INTEGER;
    expect(locateIn(issue(0, max, max, "a", "b"), "a b")).toBeNull();
    expect(locateIn(issue(0, max - 1, max, "zz", "b"), "a b")).toBeNull();
  });

  it("offsets JSON can carry but usize cannot are refused", () => {
    // Deviation guard: Rust's usize has no negative, fractional or infinite values.
    expect(locateIn(issue(0, -3, 0, "teh", "the"), "teh")).toBeNull();
    expect(locateIn(issue(0, 0.5, 3.5, "teh", "the"), "teh")).toBeNull();
    expect(locateIn(issue(0, Infinity, Infinity, "teh", "the"), "teh")).toBeNull();
  });

  it("replacements with new hidden characters are refused", () => {
    expect(acceptableReplacement("teh", "the")).toBe(true);
    expect(acceptableReplacement("བཀྲ་ཤིས", "བཀྲ་ཤིས་")).toBe(true);
    for (const bad of [
      "the\u{E0049}\u{E0047}",
      "the\u{FE0F}",
      "the\u0008\u0008",
      "the‮gnp.exe",
      "th​e",
      "the\nsend",
      "the\t",
      "a⁦b",
      "\u001B[2J",
    ]) {
      expect(acceptableReplacement("teh", bad), JSON.stringify(bad)).toBe(false);
    }
    // A line break or joiner the text already had may stay.
    expect(acceptableReplacement("line one\nline tow", "line one\nline two")).toBe(true);
    expect(acceptableReplacement("a‍b", "a‍c")).toBe(true);
  });

  it("a fix never removes a list bullet", () => {
    expect(keepsListMarkers("•This", "This")).toBe(false);
    expect(keepsListMarkers("• teh", "- the")).toBe(false);
    expect(keepsListMarkers("•teh", "•the")).toBe(true);
    expect(keepsListMarkers("teh", "the")).toBe(true);
  });

  it("replacement length is capped", () => {
    expect(acceptableReplacement("a", "b".repeat(MAX_REPLACEMENT))).toBe(true);
    expect(acceptableReplacement("a", "b".repeat(MAX_REPLACEMENT + 1))).toBe(false);
    const long = "x".repeat(100);
    expect(acceptableReplacement(long, "y".repeat(400))).toBe(true);
    expect(acceptableReplacement(long, "y".repeat(401))).toBe(false);
  });

  it("locates at the reported offset", () => {
    expect(locateIn(issue(0, 4, 7, "teh", "the"), "Say teh word")).toEqual([4, 7]);
  });

  it("finds a drifted fix nearby", () => {
    expect(locateIn(issue(0, 2, 5, "teh", "the"), "Hello, teh end")).toEqual([7, 10]);
  });

  it("picks the nearest of two matches", () => {
    expect(locateIn(issue(0, 12, 15, "teh", "the"), "teh cat and teh dog")).toEqual([12, 15]);
    expect(locateIn(issue(0, 10, 13, "teh", "the"), "teh cat and teh dog")).toEqual([12, 15]);
  });

  it("gone text is not found", () => {
    expect(locateIn(issue(0, 0, 3, "teh", "the"), "the end")).toBeNull();
  });

  it("offsets are UTF-16 units", () => {
    // 😀 is two UTF-16 units: "teh" starts at 3, not 2.
    expect(locateIn(issue(0, 3, 6, "teh", "the"), "😀 teh")).toEqual([3, 6]);
    expect(replaceRange("😀 teh", 3, 6, "the")).toBe("😀 the");
  });

  it("word change shows the whole word", () => {
    const i = { ...issue(0, 3, 3, "", "'"), original: "t", replacement: "'t", start: 3, end: 4 };
    const w = wordChange(i, "dont go");
    expect(w.before).toBe("dont");
    expect(w.after).toBe("don't");
  });

  it("word change stops at tsheg", () => {
    const text = "བཀྲ་ཤིས་བདེ་ལེགས།";
    const start = "བཀྲ་".length;
    const w = wordChange(issue(0, start, start + "ཤིས".length, "ཤིས", "ཤེས"), text);
    expect(w.before).toBe("ཤིས");
    expect(w.after).toBe("ཤེས");
    expect(w.end).toBeLessThanOrEqual(text.length);
  });

  it("anchor drops overlaps and missing", () => {
    const text = "I has a apple";
    const kept = anchor(
      [issue(0, 2, 5, "has", "have"), issue(1, 3, 6, "as ", "x"), issue(2, 6, 7, "a", "an"), issue(3, 0, 3, "zzz", "y")],
      text,
    );
    expect(kept.map((i) => i.id)).toEqual([0, 2]);
  });
});

describe("issue helpers", () => {
  it("word change stops at shad and keeps surrogate pairs inside a word", () => {
    const text = "ལེགས།བདེ";
    const w = wordChange(issue(0, 0, 4, "ལེགས", "ལེགས་"), text);
    expect([w.start, w.end]).toEqual([0, 4]);
    expect(isWordBoundary("😀".charCodeAt(0))).toBe(false);
    expect(isWordBoundary("༎".charCodeAt(0))).toBe(true);
  });

  it("a fix that is not found reports its place without a word", () => {
    const w = wordChange(issue(0, 99, 102, "zzz", "y"), "short");
    expect(w).toEqual({ before: "zzz", after: "y", start: 5, end: 5 });
  });

  it("maps unknown error types to grammar", () => {
    expect(issueTypeFromErrorType("word_choice")).toBe("word_choice");
    expect(issueTypeFromErrorType("style")).toBe("grammar");
  });

  it("trims Rust whitespace, not U+FEFF", () => {
    expect(rustTrim("\u0085 a 　")).toBe("a");
    expect(rustTrim("﻿a")).toBe("﻿a");
  });
});
