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

/** Harper lint kinds that are shown. Precision on the benchmark: 85, 93, 97, 75, 100 %. */
export const BASIC_KINDS: ReadonlySet<string> = new Set(["Grammar", "Miscellaneous", "Redundancy", "Usage", "BoundaryError"]);

/** Longest text the basic check reads (the same limit as a full check). */
export const MAX_BASIC_CHARS = 5000;

/** Harper's suggestion kinds (harper.js `SuggestionKind`). */
const REPLACE = 0;
const REMOVE = 1;
const INSERT_AFTER = 2;

/** The parts of a harper.js `Lint` read here. Spans are in Unicode code points. */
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

/** Code-point offset → UTF-16 offset in `text`. */
export function cpToUtf16(text: string, cp: number): number {
  let i = 0;
  let n = 0;
  for (const ch of text) {
    if (n === cp) return i;
    i += ch.length;
    n++;
  }
  return i;
}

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
    const start = cpToUtf16(text, span.start);
    const end = cpToUtf16(text, span.end);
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
