// Regression test with the real Harper: its spans are UTF-16 offsets. They were read as code points,
// so with an emoji earlier in the same English text a fix landed on the wrong characters ("more better"
// became "re better." → "better"; "a" → "an" replaced the space after "a").
import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { describe, expect, it } from "vitest";
import { toCorrections } from "../../../src/bg/basic";

describe("real Harper spans with emoji and curly quotes before the fix", () => {
  const harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
  const fixes = async (text: string) => toCorrections(text, await harper.lint(text, { language: "plaintext" }));

  it.each([
    ["😀😀 He is more better.", "more better"],
    ["He said “hello” 😀 and it is a example.", "a"],
    ["🙂 This is a example.", "a"],
  ])("%s: the fix covers exactly %s", { timeout: 60_000 }, async (text, word) => {
    const out = await fixes(text);
    expect(out.map((c) => c.original)).toContain(word);
    for (const c of out) expect(text.slice(c.start_index!, c.end_index!)).toBe(c.original);
  });
});
