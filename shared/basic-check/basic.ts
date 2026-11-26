// The basic check: English grammar rules that run on the device (the extension's service worker, the
// web editor), with no network call and no words from the user's plan. Harper (Automattic,
// Apache-2.0) runs as WebAssembly. Only the rule groups that were right 75–100% of the time on the benchmark's 354 English
// cases are used (docs/ai-models/ENGLISH-OPEN-SOURCE-ENGINES.md §4): spelling is left out because
// its dictionary flags Tibetan names and British spellings. The full AI check replaces these
// results when it runs.
//
// One engine per language, never mixed: text with Tibetan is split by script (shared/basic-check/split.ts),
// English sentences go to Harper and the Tibetan rule engine (tibetan.ts) judges only the Tibetan
// stretches. Each engine's results are on its own script; Harper's are moved back to offsets in the
// whole text.

import type { Correction, PossibleIssue } from "./types";
import { dropOverlaps, latinWords, shiftToText, splitByScript, type Run } from "./split";
import { tibetanRulesOn } from "./tibetan";

/** Harper lint kinds that are shown. Precision on the benchmark: 85, 93, 97, 75, 100 %. */
export const BASIC_KINDS: ReadonlySet<string> = new Set(["Grammar", "Miscellaneous", "Redundancy", "Usage", "BoundaryError"]);

/** Longest text the basic check reads (the same limit as a full check). */
export const MAX_BASIC_CHARS = 5000;

/** Harper's suggestion kinds (harper.js `SuggestionKind`). */
const REPLACE = 0;
const REMOVE = 1;
const INSERT_AFTER = 2;

/**
 * The parts of a harper.js `Lint` read here. Spans are UTF-16 offsets, like JavaScript string indexes
 * (checked against harper.js 3.2.0 with emoji in the text: Extension/tests/unit/bg/basic-real.test.ts).
 */
export interface LintLike {
  lint_kind(): string;
  span(): { start: number; end: number };
  message(): string;
  suggestions(): { kind(): number; get_replacement_text(): string }[];
}

export interface Linter {
  lint(text: string): Promise<LintLike[]>;
}

/**
 * In a text that also has Tibetan, an English run shorter than this is not checked: it is usually a
 * name, a brand or a loan word, and Harper needs a sentence to judge grammar. Text with no Tibetan is
 * always checked, however short.
 */
export const MIN_LATIN_WORDS_IN_MIXED_TEXT = 3;

/** Harper marks words with Markdown backticks (`About` is redundant); the card shows plain text. */
export function readable(message: string): string {
  return message.replace(/`([^`]*)`/g, "“$1”");
}

function errorType(kind: string): Correction["error_type"] {
  return kind === "Redundancy" || kind === "Usage" ? "word_choice" : kind === "BoundaryError" ? "spelling" : "grammar";
}

/**
 * The fixes of Harper's lints in the answer's shape (`corrections` of /v1/grammar/check-v2), with
 * UTF-16 offsets. Only BASIC_KINDS, only the first suggestion, and never two fixes on the same
 * text. An insertion is turned into a change of the word it follows, so it has an underline.
 */
export function toCorrections(text: string, lints: LintLike[]): Partial<Correction>[] {
  const out: Partial<Correction>[] = [];
  const taken: [number, number][] = [];
  for (const l of lints) {
    const kind = l.lint_kind();
    if (!BASIC_KINDS.has(kind)) continue;
    const s = l.suggestions()[0];
    if (!s) continue;
    const span = l.span();
    const start = span.start;
    const end = span.end;
    if (end <= start || end > text.length) continue;
    const original = text.slice(start, end);
    const k = s.kind();
    const replacement = k === REPLACE ? s.get_replacement_text() : k === REMOVE ? "" : k === INSERT_AFTER ? original + s.get_replacement_text() : null;
    if (replacement === null || replacement === original) continue;
    if (taken.some(([a, b]) => start < b && a < end)) continue;
    taken.push([start, end]);
    out.push({ error_type: errorType(kind), original, replacement, start_index: start, end_index: end, explanation: readable(l.message()), confidence: 0.8 });
  }
  return out;
}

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
 * Most English runs sent to Harper in one check of mixed text: each is one Harper call, so this bounds
 * the cost of a long text that keeps switching script. Runs after these are not checked.
 */
export const MAX_HARPER_RUNS = 20;

/**
 * The Tibetan half of the basic check on text that has Tibetan (`runs` = splitByScript(text)): the
 * Tibetan rules on the whole text, keeping only their results inside a Tibetan stretch (from the first
 * to the last Tibetan run between two English sentences), and the English sentences that end those
 * stretches (for Harper). Synchronous and Harper-free, so the phones' quick check (quick.ts) uses it
 * too and gives exactly basicCheck's Tibetan results. Results may overlap; the caller drops overlaps.
 */
export function tibetanInMixedText(
  text: string,
  runs: Run[],
): { corrections: Partial<Correction>[]; possibleIssues: Partial<PossibleIssue>[]; english: Run[] } {
  // English sentences: Harper reads them, and they end a Tibetan stretch.
  const english = runs.filter((r) => r.script === "latin" && latinWords(r.text) >= MIN_LATIN_WORDS_IN_MIXED_TEXT);
  const stretches: [number, number][] = [];
  for (const r of runs) {
    if (r.script !== "tibetan") continue;
    const last = stretches[stretches.length - 1];
    if (last && !english.some((e) => e.start >= last[1] && e.end <= r.start)) last[1] = r.end;
    else stretches.push([r.start, r.end]);
  }
  const inStretch = (c: { start_index?: number; end_index?: number }) =>
    stretches.some(([a, b]) => c.start_index! >= a && c.end_index! <= b);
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
 */
export async function basicCheck(linter: () => Promise<Linter>, text: string): Promise<BasicAnswer> {
  if (!text.trim() || text.length > MAX_BASIC_CHARS) return { original: text, corrections: [] };
  const runs = splitByScript(text);
  if (!runs.some((r) => r.script === "tibetan")) {
    return { original: text, corrections: toCorrections(text, await (await linter()).lint(text)) };
  }

  const tibetan = tibetanInMixedText(text, runs);
  const corrections: Partial<Correction>[] = [...tibetan.corrections];
  const english = tibetan.english;
  let englishSkipped = false;
  for (const run of english.slice(0, MAX_HARPER_RUNS)) {
    try {
      const lints = await (await linter()).lint(run.text);
      corrections.push(...shiftToText(toCorrections(run.text, lints), run.start));
    } catch {
      englishSkipped = true; // this run is left to the full check; the Tibetan results still count
    }
  }
  const answer: BasicAnswer = { original: text, corrections: dropOverlaps(corrections), possibleIssues: dropOverlaps(tibetan.possibleIssues) };
  return englishSkipped ? { ...answer, englishSkipped: true } : answer;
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
