// Ports of the #[test]s in Desktop/src-tauri/src/offsets.rs, plus the trim undo (plan §5.3).
import { describe, expect, it } from "vitest";
import type { ReviewIssue } from "../../../src/core/issue";
import { remap, toFieldOffsets, trimmedLead } from "../../../src/core/offsets";

function issue(id: number, start: number, end: number, original: string, replacement: string): ReviewIssue {
  return { id, type: "grammar", start, end, original, replacement, explanation: "", confidence: 0.9 };
}

describe("offsets (port of offsets.rs)", () => {
  it("same text is unchanged", () => {
    const i = [issue(0, 0, 3, "teh", "the")];
    expect(remap(i, "teh", "teh")).toEqual(i);
  });

  it("maps past a decomposed Tibetan letter", () => {
    // U+0F73 in the field becomes U+0F71 U+0F72 on the server: one unit longer.
    const text = "ཀཱི་ཤིས";
    const server = text.normalize("NFC");
    expect(text.length).not.toBe(server.length);
    const at = server.length - "ཤིས".length;
    const fixed = remap([issue(0, at, at + 3, "ཤིས", "ཤེས")], text, server);
    const clientAt = text.length - 3;
    expect([fixed[0]?.start, fixed[0]?.end]).toEqual([clientAt, clientAt + 3]);
    expect(fixed[0]?.original).toBe("ཤིས");
  });

  it("a possible issue's options are widened to the whole letter like its replacement (EXT-5)", () => {
    const text = "\u0f40\u0f73"; // ཀ + precomposed U+0F73: the server sees ཀ U+0F71 U+0F72
    const server = text.normalize("NFC");
    const flag = { ...issue(0, 2, 3, "\u0f72", "\u0f74"), options: ["\u0f74", "\u0f7a"] };
    const [moved] = remap([flag], text, server);
    expect(moved?.original).toBe(text);
    expect(moved?.options).toEqual(["\u0f40\u0f71\u0f74", "\u0f40\u0f71\u0f7a"]);
    expect(moved?.replacement).toBe(moved?.options?.[0]);
  });

  it("unrelated server text is left alone", () => {
    const i = [issue(0, 0, 3, "teh", "the")];
    expect(remap(i, "teh cat", "something else")).toEqual(i);
  });
});

describe("toFieldOffsets", () => {
  it("undoes the server's trim and adds the window start", () => {
    expect(trimmedLead("  \n a")).toBe(4);
    const out = toFieldOffsets([issue(0, 2, 5, "has", "have")], "\n  I has a apple ", "I has a apple", 10);
    expect([out[0]?.start, out[0]?.end]).toEqual([15, 18]);
  });

  it("undoes trim and NFC together", () => {
    const part = "   ཀཱི་ཤིས";
    const server = part.trim().normalize("NFC");
    const out = toFieldOffsets([issue(0, 4, 7, "ཤིས", "ཤེས")], part, server, 0);
    expect(part.slice(out[0]?.start, out[0]?.end)).toBe("ཤིས");
  });

  it("an answer in offsets into exactly the part sent (the server since API-1) only adds the window start", () => {
    // Regression: with leading whitespace the old path added the trimmed lead a second time, and
    // the fix only landed through anchor's drift search (and not at all past 40 units).
    const part = `${" ".repeat(50)}I has a apple`;
    const out = toFieldOffsets([issue(0, 52, 55, "has", "have")], part, part, 10);
    expect([out[0]?.start, out[0]?.end]).toEqual([62, 65]);
    expect(`${"x".repeat(10)}${part}`.slice(out[0]!.start, out[0]!.end)).toBe("has");
  });

  it("drops offsets that would not fit", () => {
    expect(toFieldOffsets([issue(0, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, "a", "b")], "a", "a", 5)).toEqual([]);
    expect(toFieldOffsets([issue(0, -9, -8, "a", "b")], "a", "a", 0)).toEqual([]);
  });
});
