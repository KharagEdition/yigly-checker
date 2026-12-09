import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { describe, expect, it, vi } from "vitest";
import { basicCheck, lazyLinter, MAX_BASIC_CHARS, readable, toCorrections, type LintLike, type Linter } from "../../../src/bg/basic";
import { replaceRange } from "../../../src/core/issue";

/** A fake harper.js lint. Spans are UTF-16 code units, as Harper's are. */
function lint(kind: string, start: number, end: number, suggestion: [number, string] | null, message = "msg"): LintLike {
  return {
    lint_kind: () => kind,
    span: () => ({ start, end }),
    message: () => message,
    suggestions: () => (suggestion ? [{ kind: () => suggestion[0], get_replacement_text: () => suggestion[1] }] : []),
  };
}

describe("toCorrections", () => {
  it("keeps only the precise rule groups: never spelling, which flags names", () => {
    const text = "Tenzin has a apple.";
    const out = toCorrections(text, [lint("Spelling", 0, 6, [0, "Tenpin"]), lint("Miscellaneous", 11, 12, [0, "an"]), lint("Style", 13, 18, [0, "pear"])]);
    expect(out).toEqual([{ error_type: "grammar", original: "a", replacement: "an", start_index: 11, end_index: 12, explanation: "msg", confidence: 0.8 }]);
  });

  it("reads Harper's spans as UTF-16 offsets (an emoji before the fix is two units)", () => {
    const text = "😀 He is more better.";
    // "more better" is UTF-16 units 9..20, as harper.js reports it.
    const [c] = toCorrections(text, [lint("Redundancy", 9, 20, [0, "better"])]);
    expect(c).toMatchObject({ original: "more better", start_index: 9, end_index: 20, error_type: "word_choice" });
    expect(replaceRange(text, c!.start_index!, c!.end_index!, c!.replacement!)).toBe("😀 He is better.");
  });

  it("reads removals and insertions; an insertion changes the word it follows", () => {
    const text = "I very very like it";
    const out = toCorrections(text, [lint("Grammar", 2, 7, [1, ""]), lint("Grammar", 12, 16, [2, " to"])]);
    expect(out.map((c) => [c.original, c.replacement])).toEqual([
      ["very ", ""],
      ["like", "like to"],
    ]);
  });

  it("skips lints with no suggestion, empty spans, no-op fixes and overlaps", () => {
    const text = "alot of things";
    const out = toCorrections(text, [
      lint("Grammar", 0, 4, null),
      lint("Grammar", 3, 3, [0, "x"]),
      lint("Grammar", 0, 4, [0, "alot"]),
      lint("BoundaryError", 0, 4, [0, "a lot"]),
      lint("Grammar", 2, 7, [0, "zz"]),
      lint("Grammar", 0, 99, [0, "zz"]),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ original: "alot", replacement: "a lot", error_type: "spelling" });
  });

  it("shows Harper's backticked words as quotes", () => {
    expect(readable("`About` is redundant")).toBe("“About” is redundant");
  });

});

describe("basicCheck", () => {
  const never = () => Promise.reject(new Error("must not load Harper"));

  it("never loads Harper for Tibetan-only, empty or over-long text", async () => {
    for (const text of ["བཀྲ་ཤིས་བདེ་ལེགས།", "   ", "a".repeat(MAX_BASIC_CHARS + 1)]) {
      expect((await basicCheck(never, text)).corrections).toEqual([]);
    }
  });

  it("answers in the shape the session reads", async () => {
    const linter = async (): Promise<Linter> => ({ lint: async () => [lint("Miscellaneous", 2, 3, [0, "an"])] });
    expect(await basicCheck(linter, "I a apple")).toMatchObject({ original: "I a apple", corrections: [{ original: "a", replacement: "an" }] });
  });

  it("loads Harper once, and again after a failed load", async () => {
    const ok: Linter = { lint: async () => [] };
    const load = vi.fn<() => Promise<Linter>>().mockRejectedValueOnce(new Error("no wasm")).mockResolvedValue(ok);
    const get = lazyLinter(load);
    await expect(get()).rejects.toThrow("no wasm");
    expect(await get()).toBe(ok);
    expect(await get()).toBe(ok);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("with a back-off, a failed load is not tried again until the time is up", async () => {
    const ok: Linter = { lint: async () => [] };
    let t = 1000;
    const load = vi.fn<() => Promise<Linter>>().mockRejectedValueOnce(new Error("no wasm")).mockResolvedValue(ok);
    const get = lazyLinter(load, 60_000, () => t);
    await expect(get()).rejects.toThrow("no wasm");
    await expect(get()).rejects.toThrow("no wasm"); // within the back-off: same error, no new fetch
    t += 59_999;
    await expect(get()).rejects.toThrow("no wasm");
    expect(load).toHaveBeenCalledTimes(1);
    t += 1;
    expect(await get()).toBe(ok);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("text with no Tibetan rejects when Harper cannot load", async () => {
    await expect(basicCheck(() => Promise.reject(new Error("no wasm")), "She go to school.")).rejects.toThrow("no wasm");
  });

  it("mixed text keeps its Tibetan results when Harper cannot load, and says the English was skipped", async () => {
    const text = "I have a apple and a pear. ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག";
    const r = await basicCheck(() => Promise.reject(new Error("no wasm")), text);
    expect(r.englishSkipped).toBe(true);
    expect(r.corrections.map((c) => c.original)).toContain("སཀད");
    expect(r.corrections.every((c) => c.start_index! >= text.indexOf("ཁོང"))).toBe(true);
  });

  it("mixed text with a working Harper has no englishSkipped", async () => {
    const r = await basicCheck(async () => ({ lint: async () => [] }), "I have a apple and a pear. ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག");
    expect(r.englishSkipped).toBeUndefined();
  });
});

describe("basic check with the real Harper", () => {
  const harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
  const linter = async (): Promise<Linter> => ({ lint: (t) => harper.lint(t, { language: "plaintext" }) });
  const fix = async (text: string) => {
    let out = text;
    const { corrections } = await basicCheck(linter, text);
    for (const c of [...corrections].sort((a, b) => b.start_index! - a.start_index!)) out = replaceRange(out, c.start_index!, c.end_index!, c.replacement!);
    return out;
  };

  it("fixes common mistakes", { timeout: 30_000 }, async () => {
    expect(await fix("I have a apple and a orange.")).toBe("I have an apple and an orange.");
    expect(await fix("He is more better than me at this.")).toBe("He is better than me at this.");
    expect(await fix("There is alot of work.")).toBe("There is a lot of work.");
  });

  it("does not flag Tibetan names, foods and places, or British spelling", { timeout: 30_000 }, async () => {
    for (const text of ["Tenzin and Pema ate momos in Dharamsala during Losar.", "Our neighbour's colour scheme is lovely; we organised a party."]) {
      expect((await basicCheck(linter, text)).corrections, text).toEqual([]);
    }
  });
});
