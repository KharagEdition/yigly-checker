import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { describe, expect, it } from "vitest";
import { basicCheck, lazyLinter } from "../../../../../shared/basic-check/basic";
import { himalayanWords } from "../../../../../shared/basic-check/words";
import { basicToStored } from "./basic-issues";

describe("basicToStored", () => {
  const text = "She go to school.";
  it("keeps a correction whose offsets match the text", () => {
    const out = basicToStored(text, { original: text, corrections: [{ error_type: "grammar", original: "go", replacement: "goes", start_index: 4, end_index: 6, explanation: "x", confidence: 0.8 }] });
    expect(out).toEqual([{ type: "grammar", s: 4, e: 6, o: "go", r: "goes", x: "x" }]);
  });

  it("drops results whose offsets do not match, and no-ops", () => {
    const base = { error_type: "grammar" as const, replacement: "goes", explanation: "", confidence: 0.8 };
    const out = basicToStored(text, {
      original: text,
      corrections: [
        { ...base, original: "go", start_index: 5, end_index: 7 }, // wrong place
        { ...base, original: "go", start_index: 4, end_index: 99 }, // past the end
        { ...base, original: "go", replacement: "go", start_index: 4, end_index: 6 }, // changes nothing
        { ...base, original: "go" }, // no offsets
      ],
    });
    expect(out).toEqual([]);
  });

  it("keeps a possible issue with its options (advice only = empty options)", () => {
    const t = "བཀྲ་ཤིས།";
    const out = basicToStored(t, {
      original: t,
      corrections: [],
      possibleIssues: [
        { rule_id: "r1", error_type: "grammar", original: "བཀྲ", options: ["བཀྲ་", "བཀྲ།"], start_index: 0, end_index: 3, explanation: "e" },
        { rule_id: "r2", error_type: "bogus" as never, original: "ཤིས", options: [], start_index: 4, end_index: 7, explanation: "advice" },
      ],
    });
    expect(out).toEqual([
      { type: "grammar", s: 0, e: 3, o: "བཀྲ", r: "བཀྲ་", x: "e", alt: ["བཀྲ་", "བཀྲ།"] },
      { type: "grammar", s: 4, e: 7, o: "ཤིས", r: "ཤིས", x: "advice", alt: [] },
    ]);
  });
});

describe("the real rules, as the editor uses them (real Harper, real Tibetan engine)", () => {
  const linter = lazyLinter(async () => {
    const harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
    await harper.setup();
    await harper.importWords(himalayanWords());
    return { lint: (t: string) => harper.lint(t, { language: "plaintext" }) };
  });

  it("English: every suggestion points at the text it replaces", { timeout: 60_000 }, async () => {
    const text = "She go to school every days. This is a example of it.";
    const stored = basicToStored(text, await basicCheck(linter, text));
    expect(stored.length).toBeGreaterThan(0);
    for (const s of stored) expect(text.slice(s.s, s.e)).toBe(s.o);
  });

  it("a Tibetan name in English is not flagged, and English is not read by the Tibetan rules", { timeout: 60_000 }, async () => {
    const text = "I met Tenzin and Dolma in Dharamsala yesterday.";
    expect(basicToStored(text, await basicCheck(linter, text))).toEqual([]);
  });

  it("mixed text: each run goes to its own engine and offsets are in the whole paragraph", { timeout: 60_000 }, async () => {
    const text = "This is a example of it. བཀྲ་ཤིས་བདེ་ལེགས། I like it very much.";
    const stored = basicToStored(text, await basicCheck(linter, text));
    for (const s of stored) expect(text.slice(s.s, s.e)).toBe(s.o);
    const bo = text.indexOf("བ");
    expect(stored.length).toBeGreaterThan(0);
    // Everything found is in the English before the Tibetan: Harper never read the Tibetan.
    for (const s of stored) expect(s.e).toBeLessThanOrEqual(bo);
  });
});
