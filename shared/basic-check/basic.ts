// The basic check: English grammar rules that run inside the extension, with no network call and no
// words from the user's plan. Harper (Automattic, Apache-2.0) runs as WebAssembly in the service
// worker. Only the rule groups that were right 75–100% of the time on the benchmark's 354 English
// cases are used (docs/ai-models/ENGLISH-OPEN-SOURCE-ENGINES.md §4): spelling is left out because
// its dictionary flags Tibetan names and British spellings. The full AI check replaces these
// results when it runs.
//
// One engine per language, never mixed: the text is split by script (shared/basic-check/split.ts),
// Tibetan runs go to the Tibetan rule engine (bg/tibetan.ts) and Latin runs to Harper. Each engine
// reads only its own script; its results are moved back to offsets in the whole text.

import type { Correction, PossibleIssue } from "./types";
import { dropOverlaps, latinWords, shiftToText, splitByScript } from "./split";
import { tibetanBasicCheck } from "./tibetan";
import { MAX_BASIC_CHARS, MIN_LATIN_WORDS_IN_MIXED_TEXT, toCorrections, type Linter } from "./harper-lints";

export { BASIC_KINDS, MAX_BASIC_CHARS, MIN_LATIN_WORDS_IN_MIXED_TEXT, cpToUtf16, readable, toCorrections } from "./harper-lints";
export type { LintLike, Linter } from "./harper-lints";

/** What a basic check returns: the shape of a /v1/grammar/check-v2 answer, offsets in `original`. */
export interface BasicAnswer {
  original: string;
  corrections: Partial<Correction>[];
  possibleIssues?: Partial<PossibleIssue>[];
}

/**
 * The basic check of `text`: an answer the session reads like a server's. Tibetan runs get the Tibetan
 * rules (sure fixes and possible issues), English runs get Harper, text in other scripts is left to the
 * full check. Harper is not loaded when there is no English run to check.
 */
export async function basicCheck(linter: () => Promise<Linter>, text: string): Promise<BasicAnswer> {
  if (!text.trim() || text.length > MAX_BASIC_CHARS) return { original: text, corrections: [] };
  const runs = splitByScript(text);
  const hasTibetan = runs.some((r) => r.script === "tibetan");
  const corrections: Partial<Correction>[] = [];
  const possibleIssues: Partial<PossibleIssue>[] = [];
  for (const run of runs) {
    if (run.script === "tibetan") {
      const found = tibetanBasicCheck(run.text);
      corrections.push(...shiftToText(found.corrections, run.start));
      possibleIssues.push(...shiftToText(found.possibleIssues, run.start));
    } else if (!hasTibetan || latinWords(run.text) >= MIN_LATIN_WORDS_IN_MIXED_TEXT) {
      const lints = await (await linter()).lint(run.text);
      corrections.push(...shiftToText(toCorrections(run.text, lints), run.start));
    }
  }
  const answer = { original: text, corrections: dropOverlaps(corrections) };
  return hasTibetan ? { ...answer, possibleIssues: dropOverlaps(possibleIssues) } : answer;
}

/**
 * Loads Harper once, on first use (about 1 s; the WebAssembly file is 20 MB). A failed load is
 * tried again on the next call.
 */
export function lazyLinter(load: () => Promise<Linter>): () => Promise<Linter> {
  let p: Promise<Linter> | null = null;
  return () => {
    p ??= load();
    p.catch(() => (p = null));
    return p;
  };
}
