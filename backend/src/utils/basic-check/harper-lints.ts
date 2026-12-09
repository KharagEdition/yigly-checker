// Harper's lints → fixes in the check-v2 answer's shape. Pure (no imports), used by the backend's quick
// check (modules/grammar/quick.service.ts) and, through shared/basic-check/basic.ts, by the extension,
// web app and desktop app. Harper (Automattic, Apache-2.0) itself is loaded by each caller.
//
// Two outputs:
// - toCorrections: sure fixes from the rule groups in BASIC_KINDS (grammar, agreement, capitals,
//   word use, punctuation; docs/ai-models/HARPER-SPELLING-FRESH-CASES.md §6).
// - spellingIssues: misspelt words as possible issues (the user picks one of Harper's options, or
//   keeps the word), never a one-click fix: Harper's first suggestion is right only about half the
//   time. Guards keep names and loan words alone: capitalised words, short words, words Harper knows
//   with a capital, and code, links and addresses are never flagged.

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

/**
 * Harper lint kinds shown as fixes. Right on the fresh English cases (British, names list; 2026-11-30):
 * Grammar 13/17, Miscellaneous 12/13, Redundancy 8/8, Usage 4/5, BoundaryError 3/3, Agreement 7/7,
 * Capitalization 9/9 once acronyms are left out (capitalFix), Punctuation 2/2. Eggcorn, Malapropism,
 * Nonstandard, Repetition and WordOrder are fixed phrases ("could of", "the the") and did not fire.
 *
 * Kept off (docs/ai-models/HARPER-SPELLING-FRESH-CASES.md §6): Spelling (spellingIssues instead),
 * Typo (0 of 12: splits loan words, "roti" → "rot i"), WordChoice (7 of 12: joins correct compounds,
 * "guest house" → "guesthouse"), Style (0 of 6: Oxford commas), Enhancement, Readability and
 * Formatting (taste, not errors), Regionalism (flags British or American spelling as wrong).
 */
export const BASIC_KINDS: ReadonlySet<string> = new Set([
  "Grammar",
  "Miscellaneous",
  "Redundancy",
  "Usage",
  "BoundaryError",
  "Agreement",
  "Capitalization",
  "Eggcorn",
  "Malapropism",
  "Nonstandard",
  "Punctuation",
  "Repetition",
  "WordOrder",
]);

/** The Harper lint kind shown as possible issues (spellingIssues). */
export const SPELLING_KIND = "Spelling";

/** Most options a spelling issue offers (Harper's suggestions, best first). */
export const MAX_SPELLING_OPTIONS = 3;

/** Shortest word flagged as misspelt: Harper's suggestions for two letters ("ai" → "a") are guesses. */
export const MIN_SPELLING_LENGTH = 3;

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

/** A place Harper thinks a word is misspelt: the check-v2 answer's `possibleIssues` shape. */
export interface LintPossibleIssue {
  rule_id: string;
  error_type: "spelling";
  original: string;
  /** Harper's suggestions, best first; empty = it has none (advice only). */
  options: string[];
  start_index: number;
  end_index: number;
  explanation: string;
}

function errorType(kind: string): LintCorrection["error_type"] {
  return kind === "Redundancy" || kind === "Usage" ? "word_choice" : kind === "BoundaryError" ? "spelling" : "grammar";
}

/**
 * Harper's lints are about English only when most words are English. With fewer than half of the
 * words (of at least three) unknown to it (Spelling, or Typo: "shis" → "sh is"), the text is
 * English. With half or more unknown, a typo-heavy English line ("whcih speeling chekcing") is told
 * from other text in Latin letters (Wylie "bkra shis bde legs", Nepali, a list of names) by the
 * suggestions: it is English only when most of the unknown words look like a slip in an English
 * word (likelyTypo). Otherwise nothing is shown.
 */
export function looksEnglish(text: string, lints: LintLike[]): boolean {
  const words = text.match(/\p{L}+/gu)?.length ?? 0;
  if (words < 3) return true;
  const unknown = lints.filter((l) => l.lint_kind() === SPELLING_KIND || l.lint_kind() === "Typo");
  if (unknown.length * 2 < words) return true;
  const typos = unknown.filter((l) => {
    const { start, end } = l.span();
    return likelyTypo(text.slice(start, end), l);
  }).length;
  return typos * 2 > unknown.length;
}

/**
 * True when one of Harper's first suggestions is so near the word that it is most likely a slip in
 * an English word. Strict on purpose, as almost any short foreign word is one letter from some
 * English one ("kya" → "ya", "naam" → "naan"): two neighbouring letters swapped (4 letters or more),
 * one letter off (6 or more) or two (10 or more). Never a split into two words or a name, and not a
 * final vowel added or dropped ("importante" → "important" is another language, not a typo).
 */
function likelyTypo(word: string, lint: LintLike): boolean {
  if (!/^[a-z]{4,}$/.test(word)) return false;
  const allowed = word.length >= 10 ? 2 : word.length >= 6 ? 1 : 0;
  return lint
    .suggestions()
    .slice(0, MAX_SPELLING_OPTIONS)
    .some((s) => {
      const to = s.get_replacement_text();
      if (s.kind() !== REPLACE || to === word || !/^[a-z]+$/.test(to)) return false;
      if (swappedNeighbours(word, to)) return true;
      const [short, long] = word.length < to.length ? [word, to] : [to, word];
      if (long.length === short.length + 1 && long.startsWith(short) && /[aeiou]$/.test(long)) return false;
      return Math.abs(word.length - to.length) <= allowed && editDistance(word, to) <= allowed;
    });
}

/** `b` is `a` with one pair of neighbouring letters swapped. */
function swappedNeighbours(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

/** Letters to add, remove or change to turn `a` into `b` (Levenshtein). */
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length]!;
}

/** Options of toCorrections. */
export interface LintOptions {
  /**
   * The text continues a sentence begun before it (an English run after Tibetan in mixed text):
   * Harper's "start the sentence with a capital" on its first word is not shown.
   */
  midSentence?: boolean;
}

/**
 * The fixes of Harper's lints in the answer's shape (`corrections` of /v1/grammar/check-v2), with
 * UTF-16 offsets. Only BASIC_KINDS, only the first suggestion, and never two fixes on the same
 * text. An insertion is turned into a change of the word it follows, so it has an underline.
 * Nothing when the text does not look English (looksEnglish).
 */
export function toCorrections(text: string, lints: LintLike[], options: LintOptions = {}): LintCorrection[] {
  const out: LintCorrection[] = [];
  const taken: [number, number][] = [];
  if (!looksEnglish(text, lints)) return out;
  const firstWord = text.search(/\S/);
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
    if (kind === "Capitalization" && (!capitalFix(original, replacement) || (options.midSentence && start === firstWord))) continue;
    if (taken.some(([a, b]) => start < b && a < end)) continue;
    taken.push([start, end]);
    out.push({ error_type: errorType(kind), original, replacement, start_index: start, end_index: end, explanation: readable(l.message()), confidence: 0.8 });
  }
  return out;
}

/**
 * A capitals fix worth showing: not an acronym made of a word ("Ama" → "AMA", a name Harper takes
 * for an abbreviation). "i" → "I" and "what" → "What" are kept.
 */
function capitalFix(original: string, replacement: string): boolean {
  const letters = original.replace(/[^\p{L}]/gu, "");
  return !(letters.length > 1 && replacement === replacement.toUpperCase() && original !== original.toUpperCase());
}

/**
 * The whitespace-separated token around [start, end), without the punctuation that ends a sentence
 * or closes a bracket or quote.
 */
function tokenAround(text: string, start: number, end: number): string {
  let a = start;
  let b = end;
  while (a > 0 && !/\s/.test(text[a - 1]!)) a--;
  while (b < text.length && !/\s/.test(text[b]!)) b++;
  // A loop, not /[…]+$/: that regex is quadratic on a long run of punctuation.
  while (b > end && `.,!?;:)]}"'”’`.includes(text[b - 1]!)) b--;
  return text.slice(a, b);
}

/**
 * True when a flagged word is not an English word to spell-check: a name or loan word (starts with a
 * capital, or Harper only knows it with one: "gompa" → "Gompa"), too short to judge, or part of code,
 * a link, an address, a file name or a tag (the token has a digit, @, /, \, _, #, or a dot inside).
 */
export function skipSpelling(text: string, start: number, end: number, suggestions: readonly string[]): boolean {
  const word = text.slice(start, end);
  if (!/^\p{Ll}/u.test(word)) return true;
  if ([...word].length < MIN_SPELLING_LENGTH) return true;
  const lower = word.toLowerCase();
  if (suggestions.some((s) => s.toLowerCase() === lower)) return true;
  if (/[\d@/\\_#]|\.\p{L}/u.test(tokenAround(text, start, end))) return true;
  return false;
}

/**
 * Harper's spelling lints as possible issues (UTF-16 offsets, like toCorrections): lowercase words
 * only, with up to MAX_SPELLING_OPTIONS of Harper's replacements (none = advice only), never on a
 * span a fix in `fixes` already covers, never two on the same text. See skipSpelling for what is
 * left alone. The user's personal dictionary is applied later, by the caller (basic.ts withDictionary).
 */
export function spellingIssues(text: string, lints: LintLike[], fixes: readonly LintCorrection[] = []): LintPossibleIssue[] {
  const out: LintPossibleIssue[] = [];
  const taken: [number, number][] = fixes.map((f) => [f.start_index, f.end_index]);
  if (!looksEnglish(text, lints)) return out;
  for (const l of lints) {
    if (l.lint_kind() !== SPELLING_KIND) continue;
    const { start, end } = l.span();
    if (end <= start || end > text.length) continue;
    const original = text.slice(start, end);
    const options: string[] = [];
    for (const s of l.suggestions()) {
      if (s.kind() !== REPLACE) continue;
      const r = s.get_replacement_text();
      if (r && r !== original && !options.includes(r)) options.push(r);
    }
    if (skipSpelling(text, start, end, options)) continue;
    if (taken.some(([a, b]) => start < b && a < end)) continue;
    taken.push([start, end]);
    out.push({
      rule_id: "harper:spelling",
      error_type: "spelling",
      original,
      options: options.slice(0, MAX_SPELLING_OPTIONS),
      start_index: start,
      end_index: end,
      explanation: readable(l.message()),
    });
  }
  return out;
}
