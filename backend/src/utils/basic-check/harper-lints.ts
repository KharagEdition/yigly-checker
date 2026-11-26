// Harper's lints → fixes in the check-v2 answer's shape. Pure (no imports), used by the backend's quick
// check (modules/grammar/quick.service.ts) and, through shared/basic-check/basic.ts, by the extension,
// web app and desktop app. Harper (Automattic, Apache-2.0) itself is loaded by each caller.
//
// Only the rule groups that were right 75–100% of the time on the benchmark's 354 English cases are
// used (docs/ai-models/ENGLISH-OPEN-SOURCE-ENGINES.md §4): spelling is left out because its dictionary
// flags Tibetan names and British spellings.

/** The fields of a correction this file fills (a subset of the API's GrammarCorrection). */
export interface LintCorrection {
  error_type: "spelling" | "grammar" | "punctuation" | "honorific" | "word_choice";
  original: string;
  replacement: string;
  start_index: number;
  end_index: number;
  explanation: string;
  confidence: number;
}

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

/**
 * Most English runs sent to Harper in one check of mixed text: each is one Harper call, so this bounds
 * the cost of a long text that keeps switching script. Runs after these are not checked.
 */
export const MAX_HARPER_RUNS = 20;

/** Harper marks words with Markdown backticks (`About` is redundant); the card shows plain text. */
export function readable(message: string): string {
  return message.replace(/`([^`]*)`/g, "“$1”");
}

function errorType(kind: string): LintCorrection["error_type"] {
  return kind === "Redundancy" || kind === "Usage" ? "word_choice" : kind === "BoundaryError" ? "spelling" : "grammar";
}

/**
 * The fixes of Harper's lints in the answer's shape (`corrections` of /v1/grammar/check-v2), with
 * UTF-16 offsets. Only BASIC_KINDS, only the first suggestion, and never two fixes on the same
 * text. An insertion is turned into a change of the word it follows, so it has an underline.
 */
export function toCorrections(text: string, lints: LintLike[]): LintCorrection[] {
  const out: LintCorrection[] = [];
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
