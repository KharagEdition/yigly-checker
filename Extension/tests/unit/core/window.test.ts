// Ports of the check_window #[test]s in Desktop/src-tauri/src/session.rs.
import { describe, expect, it } from "vitest";
import { checkWindow, isSoftBreak, WINDOW_CHARS } from "../../../src/core/window";

describe("checkWindow (port of session.rs)", () => {
  it("short text is checked whole", () => {
    expect(checkWindow("I has a apple", 3, WINDOW_CHARS)).toEqual({ start: 0, part: "I has a apple" });
  });

  it("long text is checked around the caret by paragraph", () => {
    const para = "x".repeat(1_600);
    const text = [para, para, para, para, para].join("\n");
    // Caret in the third paragraph: it and both neighbours fit (3 × 1600 + 2 breaks), not a fourth.
    let w = checkWindow(text, 1_601 * 2 + 10, WINDOW_CHARS);
    expect(w.start).toBe(1_601);
    expect(w.part.length).toBe(1_600 * 3 + 2);
    // No caret: the end of the document, and the two paragraphs before it.
    w = checkWindow(text, null, WINDOW_CHARS);
    expect(w.start).toBe(1_601 * 2);
    expect(w.part.length).toBe(1_600 * 3 + 2);
  });

  it("a huge paragraph is cut at words around the caret", () => {
    const text = "word ".repeat(2_000); // 10 000 chars, one paragraph
    const { start, part } = checkWindow(text, 6_000, WINDOW_CHARS);
    expect(part.length).toBeLessThanOrEqual(WINDOW_CHARS);
    expect(start <= 6_000 && start + part.length >= 6_000).toBe(true);
    expect(part.startsWith("word ") && part.endsWith("word")).toBe(true);
  });

  it("a huge paragraph is cut at sentences when one is near", () => {
    const text = "The cat sat on the mat today. ".repeat(400); // 12 000 chars, one paragraph
    const { start, part } = checkWindow(text, 6_000, WINDOW_CHARS);
    expect(part.length).toBeLessThanOrEqual(WINDOW_CHARS);
    expect(part.startsWith("The cat")).toBe(true);
    expect(part.endsWith("today.")).toBe(true);
    expect(text.slice(start, start + 7)).toBe("The cat");
  });
});

describe("checkWindow, Tibetan and surrogate pairs", () => {
  it("cuts after a shad", () => {
    const text = "བཀྲ་ཤིས་བདེ་ལེགས། ".repeat(600);
    const { part } = checkWindow(text, 5_000, WINDOW_CHARS);
    expect(part.startsWith("བཀྲ")).toBe(true);
    expect(part.endsWith("།")).toBe(true);
  });

  it("never splits a surrogate pair", () => {
    const text = "😀".repeat(3_000);
    const { start, part } = checkWindow(text, 3_001, WINDOW_CHARS);
    expect(start % 2).toBe(0);
    expect(part.length % 2).toBe(0);
  });
});

describe("checkWindow, text without spaces (EXT-2)", () => {
  it("tsheg-only Tibetan is cut after a tsheg, not sent empty", () => {
    const text = "བཀྲ་ཤིས་".repeat(1_000);
    const { start, part } = checkWindow(text, 4_001, WINDOW_CHARS);
    expect(part.length).toBeGreaterThan(4_000);
    expect(part.length).toBeLessThanOrEqual(WINDOW_CHARS);
    expect(text[start - 1]).toBe("་");
    expect(part.endsWith("་")).toBe(true);
  });

  it("is never empty and never longer than the limit, wherever the caret is", () => {
    const texts = ["中".repeat(8_000), "བཀྲ་ཤིས་".repeat(1_000), "ཀྲུ".repeat(3_000), "😀".repeat(4_000), "日本語、テスト。".repeat(1_000)];
    for (const text of texts) {
      for (const caret of [null, 0, 1, 2_499, 2_500, 2_501, 4_000, 4_001, text.length - 1, text.length]) {
        for (const max of [5_000, 500, 3]) {
          const { start, part } = checkWindow(text, caret, max);
          expect(part.length).toBeGreaterThan(0);
          expect(part.length).toBeLessThanOrEqual(max + 1); // + the other half of a surrogate pair
          expect(text.slice(start, start + part.length)).toBe(part);
        }
      }
    }
  });

  it("a hard cut keeps a Tibetan letter with its vowel and subjoined letter", () => {
    const text = "ཀྲུ".repeat(3_000);
    const { start, part } = checkWindow(text, 4_500, WINDOW_CHARS);
    expect(start % 3).toBe(0);
    expect((start + part.length) % 3).toBe(0);
  });

  it("knows the tsheg, the shads and CJK punctuation, not letters or spaces", () => {
    for (const c of ["་", "༌", "།", "༎", "༑", "༔", "、", "。", "，", "！", "？", "：", "；"]) expect(isSoftBreak(c.charCodeAt(0))).toBe(true);
    for (const c of ["ཀ", "ི", " ", "a", ".", "中"]) expect(isSoftBreak(c.charCodeAt(0))).toBe(false);
  });
});
