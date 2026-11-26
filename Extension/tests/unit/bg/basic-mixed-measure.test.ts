// Measurement, not a check: the Tibetan side of the basic check on mixed text, compared with the
// Tibetan rules run on the whole text (what #256 did). Every benchmark Tibetan sentence gets English
// put in at three syllable breaks (a quarter, half and three quarters of the way in): one word (a
// name, never sent to Harper) and a phrase of four words (sent to Harper; Harper is faked to find
// nothing, so only the Tibetan results are compared).
//
// "extra" = a sure fix the whole-text check does not give (wrong: Accept all applies it);
// "lost" = a whole-text sure fix the mixed check does not give, not counting fixes that touch the
// English (the mixed check leaves an English sentence to Harper on purpose).
//
// Off by default (it reads 734 cases three times). Run it with:
//   MEASURE_MIXED=1 npx vitest run tests/unit/bg/basic-mixed-measure.test.ts
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { basicCheck, type Linter } from "../../../src/bg/basic";
import { tibetanBasicCheck } from "../../../src/bg/tibetan";

const nothing = async (): Promise<Linter> => ({ lint: async () => [] });

type Fix = { start_index?: number; end_index?: number; replacement?: string };
const key = (c: Fix) => `${c.start_index}:${c.end_index}:${c.replacement}`;

/** Offsets just after a tsheg that is followed by a Tibetan letter: places where a word can be put in. */
function syllableBreaks(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length - 1; i++) if (text[i] === "་" && /[ཀ-ཬ]/.test(text[i + 1]!)) out.push(i + 1);
  return out;
}

interface MixedMeasure {
  cases: number;
  casesWithExtra: number;
  extra: number;
  lost: number;
  wholeTextFixes: number;
}

/** The measurement for English `insert` (with its spaces) put in at three syllable breaks of each input. */
async function measureMixed(inputs: string[], insert: string): Promise<MixedMeasure> {
  const m: MixedMeasure = { cases: 0, casesWithExtra: 0, extra: 0, lost: 0, wholeTextFixes: 0 };
  for (const input of inputs) {
    const breaks = syllableBreaks(input);
    if (breaks.length < 3) continue;
    for (const q of [0.25, 0.5, 0.75]) {
      const at = breaks[Math.floor(breaks.length * q)]!;
      const text = input.slice(0, at) + insert + input.slice(at);
      const englishStart = at;
      const englishEnd = at + insert.length;
      const all = tibetanBasicCheck(text).corrections;
      const whole = all.filter((c) => c.end_index! <= englishStart || c.start_index! >= englishEnd);
      const mixed = (await basicCheck(nothing, text)).corrections;
      const wholeKeys = new Set(all.map(key));
      const mixedKeys = new Set(mixed.map(key));
      const extra = mixed.filter((c) => !wholeKeys.has(key(c))).length;
      m.cases++;
      m.wholeTextFixes += whole.length;
      m.extra += extra;
      if (extra) m.casesWithExtra++;
      m.lost += whole.filter((c) => !mixedKeys.has(key(c))).length;
    }
  }
  return m;
}

describe.skipIf(!process.env.MEASURE_MIXED)("measurement: mixed text vs the whole-text Tibetan check", () => {
  const file = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../benchmark/data/grammar/bo.jsonl");
  const inputs = () =>
    readFileSync(file, "utf8")
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => (JSON.parse(l) as { input: string }).input);

  it.each([
    ["one word", " Google "],
    ["a phrase sent to Harper", " (I read this book) "],
  ])("%s", { timeout: 600_000 }, async (name, insert) => {
    const m = await measureMixed(inputs(), insert);
    console.warn(`[measure] ${name}: ${JSON.stringify(m)}`);
    expect(m.cases).toBeGreaterThan(0);
  });
});
