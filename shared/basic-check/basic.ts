// The basic check: English grammar rules that run on the device (the extension's service worker, the
// web editor, the desktop app), with no network call and no words from the user's plan. Harper
// (Automattic, Apache-2.0) runs as WebAssembly. Grammar, agreement, capitals, word use and punctuation
// come as fixes (BASIC_KINDS); misspelt lowercase words come as possible issues with Harper's options
// (spellingIssues), names and loan words left alone (harper-lints.ts). The full AI check replaces
// these results when it runs.
//
// One engine per language, never mixed: text with Tibetan is split by script (shared/basic-check/split.ts),
// English sentences go to Harper and the Tibetan rule engine (tibetan.ts) judges only the Tibetan
// stretches. Each engine's results are on its own script; Harper's are moved back to offsets in the
// whole text.

import type { Correction, PossibleIssue } from "./types";
import { dropOverlaps, englishAndStretches, inStretches, shiftToText, splitByScript, type Run } from "./split";
import { tibetanRulesOn } from "./tibetan";
import { filterAnswer } from "./dictionary";
import { MAX_BASIC_CHARS, MAX_HARPER_RUNS, MIN_LATIN_WORDS_IN_MIXED_TEXT, spellingIssues, toCorrections, type Linter, type LintLike } from "./harper-lints";

// Harper's lints to fixes, and the limits, live with the backend's quick check (one copy, which the
// backend's own build can read): backend/src/utils/basic-check/harper-lints.ts.
export {
  BASIC_KINDS,
  MAX_BASIC_CHARS,
  MAX_HARPER_RUNS,
  MAX_SPELLING_OPTIONS,
  MIN_LATIN_WORDS_IN_MIXED_TEXT,
  MIN_SPELLING_LENGTH,
  looksEnglish,
  readable,
  skipSpelling,
  spellingIssues,
  toCorrections,
} from "./harper-lints";
export type { LintLike, LintOptions, LintPossibleIssue, Linter } from "./harper-lints";

/** What a basic check returns: the shape of a /v1/grammar/check-v2 answer, offsets in `original`. */
export interface BasicAnswer {
  original: string;
  corrections: Partial<Correction>[];
  possibleIssues?: Partial<PossibleIssue>[];
  /**
   * Set when Harper could not load or failed on an English run of mixed text: the Tibetan results are
   * here, the English was not checked. A caller that remembers which texts it has read should read
   * this one again later.
   */
  englishSkipped?: true;
}

/**
 * The Tibetan half of the basic check on text that has Tibetan (`runs` = splitByScript(text)): the
 * Tibetan rules on the whole text, keeping only their results inside a Tibetan stretch (split.ts
 * englishAndStretches), and the English sentences that end those stretches (for Harper). Synchronous and
 * Harper-free, so the phones' quick check (quick.ts) uses it too and gives exactly basicCheck's Tibetan
 * results. Results may overlap; the caller drops overlaps.
 */
export function tibetanInMixedText(
  text: string,
  runs: Run[],
): { corrections: Partial<Correction>[]; possibleIssues: Partial<PossibleIssue>[]; english: Run[] } {
  const { english, stretches } = englishAndStretches(runs, MIN_LATIN_WORDS_IN_MIXED_TEXT);
  const inStretch = (c: { start_index?: number; end_index?: number }) => inStretches(stretches, c);
  const tibetan = tibetanRulesOn(text);
  return { corrections: tibetan.corrections.filter(inStretch), possibleIssues: tibetan.possibleIssues.filter(inStretch), english };
}

/**
 * The basic check of `text`: an answer the session reads like a server's. Text with no Tibetan goes to
 * Harper whole, as it always did. Text with Tibetan is split by script: English runs long enough to be
 * a sentence (MIN_LATIN_WORDS_IN_MIXED_TEXT) go to Harper; everything else is Tibetan territory.
 *
 * The Tibetan rules read the whole text, so a rule about the end of a sentence or of the text sees what
 * really comes next ("ཡིན་ (I read this book) ཞེས" does not end at ཡིན), and only their results inside a
 * Tibetan stretch are kept: from the first to the last Tibetan run between two English sentences,
 * with the names and short words inside it. So the Tibetan rules never judge English, and Harper never
 * reads Tibetan. Text in other scripts is left to the full check. Harper is not loaded when there is no
 * English run to check.
 *
 * If Harper fails (the WebAssembly does not load, offline on a first visit), text with no Tibetan
 * rejects; mixed text still gets its Tibetan results, with `englishSkipped`.
 *
 * `words` is the user's personal dictionary: after both engines, every suggestion that touches one of
 * them is dropped (withDictionary). It stays on the device. No words: the answer is unchanged.
 */
export async function basicCheck(linter: () => Promise<Linter>, text: string, words?: readonly string[]): Promise<BasicAnswer> {
  const { inputs, mixed } = harperPlan(text);
  const lints: (LintLike[] | null)[] = [];
  for (const input of inputs) {
    if (!mixed) {
      lints.push(await (await linter()).lint(input));
      continue;
    }
    try {
      lints.push(await (await linter()).lint(input));
    } catch {
      lints.push(null); // this run is left to the full check; the Tibetan results still count
    }
  }
  return basicCheckFromLints(text, lints, words);
}

/**
 * The texts Harper must read for the basic check of `text`, in order: none for an empty or too long
 * text, the whole text when it has no Tibetan, otherwise the English runs long enough to be a
 * sentence (at most MAX_HARPER_RUNS). `mixed`: the text has Tibetan (a failed run is skipped, not
 * an error); `starts`: where each input begins in `text` (UTF-16). The phones lint these with their own
 * Harper and pass the lints to basicCheckFromLints.
 */
export function harperPlan(text: string): { inputs: string[]; starts: number[]; mixed: boolean } {
  if (!text.trim() || text.length > MAX_BASIC_CHARS) return { inputs: [], starts: [], mixed: false };
  const runs = splitByScript(text);
  if (!runs.some((r) => r.script === "tibetan")) return { inputs: [text], starts: [0], mixed: false };
  const english = englishAndStretches(runs, MIN_LATIN_WORDS_IN_MIXED_TEXT).english.slice(0, MAX_HARPER_RUNS);
  return { inputs: english.map((r) => r.text), starts: english.map((r) => r.start), mixed: true };
}

/**
 * basicCheck with Harper's lints already in hand: `lints[i]` are Harper's lints of
 * harperPlan(text).inputs[i], or null when Harper failed on that run. basicCheck is this function
 * after linting, so a phone that lints with its own Harper (Android: native harper-core of the same
 * version) and calls this gives exactly basicCheck's answer (shared/rule-fixtures/english-basic-check.json).
 */
export function basicCheckFromLints(text: string, lints: readonly (LintLike[] | null)[], words?: readonly string[]): BasicAnswer {
  if (!text.trim() || text.length > MAX_BASIC_CHARS) return { original: text, corrections: [] };
  const runs = splitByScript(text);
  if (!runs.some((r) => r.script === "tibetan")) {
    const found = harperFindings(text, lintsAt(lints, 0));
    return withDictionary(text, { original: text, ...found }, words);
  }

  const tibetan = tibetanInMixedText(text, runs);
  const corrections: Partial<Correction>[] = [...tibetan.corrections];
  const possibleIssues: Partial<PossibleIssue>[] = [...tibetan.possibleIssues];
  const english = tibetan.english;
  let englishSkipped = false;
  english.slice(0, MAX_HARPER_RUNS).forEach((run, i) => {
    const found = lints[i];
    if (!found) {
      englishSkipped = true; // this run is left to the full check; the Tibetan results still count
      return;
    }
    // A run that starts after Tibetan in the middle of a sentence keeps its lowercase first word.
    const midSentence = run.start > 0 && !/[.!?\u0F0D-\u0F12\n]\s*$/u.test(text.slice(0, run.start));
    const result = harperFindings(run.text, found, midSentence);
    corrections.push(...shiftToText(result.corrections, run.start));
    possibleIssues.push(...shiftToText(result.possibleIssues ?? [], run.start));
  });
  const answer: BasicAnswer = { original: text, corrections: dropOverlaps(corrections), possibleIssues: dropOverlaps(possibleIssues) };
  return withDictionary(text, englishSkipped ? { ...answer, englishSkipped: true } : answer, words);
}

/** The lints of the only input of an English-only text: missing means Harper failed, an error as in basicCheck. */
function lintsAt(lints: readonly (LintLike[] | null)[], i: number): LintLike[] {
  const found = lints[i];
  if (!found) throw new Error("Harper did not lint the text");
  return found;
}

/**
 * Harper's lints on an English text: sure fixes, and misspelt words as possible issues (only when
 * there are some, so an answer with none keeps its old shape).
 */
function harperFindings(text: string, lints: LintLike[], midSentence = false): Pick<BasicAnswer, "corrections" | "possibleIssues"> {
  const corrections = toCorrections(text, lints, { midSentence });
  const spelling = spellingIssues(text, lints, corrections);
  return spelling.length ? { corrections, possibleIssues: spelling } : { corrections };
}

/**
 * `answer` without the suggestions that touch a word of the user's dictionary (dictionary.ts
 * filterAnswer: a fix that changes the word takes its whole group; an unsure place on it goes unless
 * every option keeps it). The same object when there are no words.
 */
export function withDictionary<A extends BasicAnswer>(text: string, answer: A, words: readonly string[] | undefined): A {
  return words?.length ? filterAnswer(text, answer, words) : answer;
}

/**
 * Loads Harper once, on first use (about 1 s; the WebAssembly file is 20 MB). A failed load is
 * tried again on the next call, or, with `retryAfterMs`, not before that long after the failure:
 * until then every call rejects at once with the same error, so a page that checks paragraph after
 * paragraph does not fetch the WebAssembly again for each one.
 */
export function lazyLinter(load: () => Promise<Linter>, retryAfterMs = 0, now: () => number = Date.now): () => Promise<Linter> {
  let p: Promise<Linter> | null = null;
  let failedAt = -Infinity;
  let failure: unknown = null;
  return () => {
    if (!p && now() - failedAt < retryAfterMs) return Promise.reject(failure);
    if (!p) {
      const loading = load();
      p = loading;
      loading.catch((e: unknown) => {
        if (p !== loading) return;
        p = null;
        failedAt = now();
        failure = e;
      });
    }
    return p;
  };
}
