// The basic check: English grammar rules that run inside the extension, with no network call and no
// words from the user's plan. Harper (Automattic, Apache-2.0) runs as WebAssembly in the service
// worker. Only the rule groups that were right 75–100% of the time on the benchmark's 354 English
// cases are used (docs/ai-models/ENGLISH-OPEN-SOURCE-ENGINES.md §4): spelling is left out because
// its dictionary flags Tibetan names and British spellings. The full AI check replaces these
// results when it runs. Mostly-Tibetan text goes to the Tibetan rule engine instead (bg/tibetan.ts).

import type { Correction, PossibleIssue } from "../core/api-types";
import { isTibetan, tibetanBasicCheck } from "./tibetan";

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

const TIBETAN = /[ༀ-࿿]/u;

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

/**
 * The basic check of `text`: an answer the session reads like a server's. Mostly-Tibetan text gets
 * the Tibetan rules (sure fixes and possible issues); other text with Tibetan in it is left to the
 * full check (Harper reads English only, and would flag the Tibetan). Harper is not loaded for
 * Tibetan text.
 */
export async function basicCheck(
  linter: () => Promise<Linter>,
  text: string,
): Promise<{ original: string; corrections: Partial<Correction>[]; possibleIssues?: Partial<PossibleIssue>[] }> {
  if (!text.trim() || text.length > MAX_BASIC_CHARS) return { original: text, corrections: [] };
  if (isTibetan(text)) return tibetanBasicCheck(text);
  if (TIBETAN.test(text)) return { original: text, corrections: [] };
  const lints = await (await linter()).lint(text);
  return { original: text, corrections: toCorrections(text, lints) };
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
