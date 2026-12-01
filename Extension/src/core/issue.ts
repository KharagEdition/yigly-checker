// One suggested fix and how it is found again in the text.
// Port of Desktop/src-tauri/src/issue.rs (itself a port of Android `ReviewIssue.kt`).
//
// Offsets are UTF-16 code units, like the backend (JavaScript strings), so a JS string index is
// already the right unit: no conversion is needed here.

import type { IssueType, WordChange } from "./types";

export type { IssueType, WordChange };

/** How far (in UTF-16 units) a fix may have drifted from its reported offset and still be found. */
export const MAX_DRIFT = 40;
/**
 * Shortest `original` (UTF-16 units) searched for away from its offset: shorter ones ("a", "i",
 * ",", "to") are everywhere, so the nearest copy is a guess.
 */
export const MIN_DRIFT_UNITS = 3;

/** Longest replacement accepted from the API (UTF-16 units): this many, or 4 times the original. */
export const MAX_REPLACEMENT = 200;

/** The API's `error_type`; anything unknown is shown as grammar, as on Android. */
export function issueTypeFromErrorType(value: string): IssueType {
  switch (value) {
    case "spelling":
    case "punctuation":
    case "honorific":
    case "word_choice":
      return value;
    default:
      return "grammar";
  }
}

/** One suggested fix. [start, end) are UTF-16 offsets into the text at the time of the check. */
export interface ReviewIssue {
  id: number;
  type: IssueType;
  start: number;
  end: number;
  original: string;
  replacement: string;
  explanation: string;
  confidence: number;
  /**
   * Set for a possible issue (a Tibetan rule is unsure, `possibleIssues` in the answer): the
   * replacements the user may pick, best first, possibly none. `replacement` is the first one (or
   * the original). Never applied by Accept all; "Keep as is" dismisses it.
   */
  options?: string[];
  /** Found by the basic check (local rules, bg/basic.ts), not by the full check. */
  basic?: true;
}

/** Rust `char::is_control`: general category Cc. */
function isControl(cp: number): boolean {
  return cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f);
}

/**
 * Characters that change how text is entered or shown without being visible: C0/C1 controls
 * (a typed U+0008 is Backspace), line breaks and tabs, bidi embeddings/overrides/isolates (Trojan
 * Source), zero-width and other format characters, invisible fillers, variation selectors and tag
 * characters (hidden "ASCII smuggling"). Takes a code point.
 */
export function isHiddenChar(cp: number): boolean {
  return (
    isControl(cp) ||
    cp === 0x00ad ||
    cp === 0x061c ||
    cp === 0x180e ||
    (cp >= 0x200b && cp <= 0x200f) ||
    (cp >= 0x2028 && cp <= 0x202e) ||
    (cp >= 0x2060 && cp <= 0x206f) ||
    cp === 0xfeff ||
    (cp >= 0xfff9 && cp <= 0xfffb) ||
    cp === 0x034f ||
    cp === 0x115f ||
    cp === 0x1160 ||
    cp === 0x3164 ||
    cp === 0xffa0 ||
    (cp >= 0xfe00 && cp <= 0xfe0f) ||
    (cp >= 0xe0000 && cp <= 0xe007f) ||
    (cp >= 0xe0100 && cp <= 0xe01ef)
  );
}

/**
 * Bullets that browsers report as part of a list item's text (`•This` for a bulleted line) but
 * that are drawn by the page, not typed: a fix that removes or changes one could never be written.
 */
const LIST_MARKERS = ["•", "◦", "▪", "‣", "⁃"];

function countOf(s: string, marker: string): number {
  return s.split(marker).length - 1;
}

/** False when the fix would remove a list bullet. */
export function keepsListMarkers(original: string, replacement: string): boolean {
  return LIST_MARKERS.every((m) => countOf(original, m) <= countOf(replacement, m));
}

/**
 * Whether a fix from the model may be shown and written: it brings in no hidden character (see
 * isHiddenChar) that `original` did not already have, and it is not far longer. Model output is
 * untrusted; a fix that fails this is dropped, not cleaned.
 */
export function acceptableReplacement(original: string, replacement: string): boolean {
  const cap = Math.max(MAX_REPLACEMENT, original.length * 4);
  if (replacement.length > cap) return false;
  for (const ch of replacement) {
    const cp = ch.codePointAt(0) ?? 0;
    if (isHiddenChar(cp) && !original.includes(ch)) return false;
  }
  return true;
}

/** `text` with [start, end) replaced by `replacement` (all UTF-16 offsets). */
export function replaceRange(text: string, start: number, end: number, replacement: string): string {
  return text.slice(0, start) + replacement + text.slice(end);
}

/** Rust `char::is_whitespace` (Unicode White_Space). Differs from JS `\s` on U+0085 and U+FEFF. */
export function isRustWhitespace(cp: number): boolean {
  return (
    (cp >= 0x09 && cp <= 0x0d) ||
    cp === 0x20 ||
    cp === 0x85 ||
    cp === 0xa0 ||
    cp === 0x1680 ||
    (cp >= 0x2000 && cp <= 0x200a) ||
    cp === 0x2028 ||
    cp === 0x2029 ||
    cp === 0x202f ||
    cp === 0x205f ||
    cp === 0x3000
  );
}

/** Rust `str::trim_end` (White_Space at the end). All White_Space characters are one UTF-16 unit. */
export function rustTrimEnd(s: string): string {
  let b = s.length;
  while (b > 0 && isRustWhitespace(s.charCodeAt(b - 1))) b--;
  return s.slice(0, b);
}

/** Rust `str::trim` (White_Space at both ends). */
export function rustTrim(s: string): string {
  const t = rustTrimEnd(s);
  let a = 0;
  while (a < t.length && isRustWhitespace(t.charCodeAt(a))) a++;
  return t.slice(a);
}

/** Tsheg ་, shad ། and ༎ and Latin punctuation end a word. Takes one UTF-16 unit. */
const WORD_BOUNDARY = "་།༎,.;:!?()[]{}\"“”‘’";

export function isWordBoundary(unit: number): boolean {
  if (unit >= 0xd800 && unit <= 0xdfff) return false; // half of a surrogate pair: part of a word
  return isRustWhitespace(unit) || WORD_BOUNDARY.includes(String.fromCharCode(unit));
}

function validRange(start: number, end: number): boolean {
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end >= 0;
}

/**
 * Whether a unit ends a word, for the search near a fix's offset: isWordBoundary, Tibetan's other
 * tsheg and shad marks, dashes and the list bullets.
 */
function isSearchBoundary(unit: number): boolean {
  if (isWordBoundary(unit)) return true;
  return (unit >= 0x0f0f && unit <= 0x0f12) || [0x0f0c, 0x0f14, 0x2013, 0x2014, 0x2026, 0x2022, 0x25e6, 0x25aa, 0x2023, 0x2043, 0x2d, 0x2f].includes(unit);
}

/** Whether [at, at + needle) of `text` is whole words (or Tibetan syllables): not a piece of one. */
function wholeWords(text: string, needle: string, at: number): boolean {
  const end = at + needle.length;
  const left = at === 0 || isSearchBoundary(text.charCodeAt(at - 1)) || isSearchBoundary(needle.charCodeAt(0));
  const right = end === text.length || isSearchBoundary(text.charCodeAt(end)) || isSearchBoundary(needle.charCodeAt(needle.length - 1));
  return left && right;
}

/** One changed stretch between two texts: [start, end) of the old one became `len` units. */
export interface Hunk {
  start: number;
  end: number;
  len: number;
}

/** Largest word-by-word comparison made (old words x new words); a bigger change counts as one. */
const MAX_DIFF_CELLS = 4_000_000;

/** `text` cut into words and single boundary characters, each with where it starts. */
function tokens(text: string): { at: number; word: string }[] {
  const out: { at: number; word: string }[] = [];
  let i = 0;
  while (i < text.length) {
    let end = i + 1;
    if (!isSearchBoundary(text.charCodeAt(i))) {
      while (end < text.length && !isSearchBoundary(text.charCodeAt(end))) end++;
    }
    out.push({ at: i, word: text.slice(i, end) });
    i = end;
  }
  return out;
}

/**
 * The stretches that turn `before` into `after`, word by word (syllable by syllable in Tibetan), in
 * order. Separate changes stay separate, so a fix between two of them is not "touched".
 */
export function changes(before: string, after: string): Hunk[] {
  const a = tokens(before);
  const b = tokens(after);
  const same = (i: number, j: number): boolean => a[i]?.word === b[j]?.word;
  let p = 0;
  while (p < a.length && p < b.length && same(p, p)) p++;
  let q = 0;
  while (q < a.length - p && q < b.length - p && same(a.length - 1 - q, b.length - 1 - q)) q++;
  const n = a.length - p - q;
  const m = b.length - p - q;
  if (n === 0 && m === 0) return [];
  // The unit where token `k` starts (the text's end past the last one).
  const start = (t: { at: number }[], length: number, k: number): number => t[k]?.at ?? length;
  const hunk = (i0: number, i1: number, j0: number, j1: number): Hunk => ({
    start: start(a, before.length, p + i0),
    end: start(a, before.length, p + i1),
    len: start(b, after.length, p + j1) - start(b, after.length, p + j0),
  });
  if (n === 0 || m === 0 || n * m > MAX_DIFF_CELLS) return [hunk(0, n, 0, m)];
  // Longest common subsequence of the words in between (`lcs[i * w + j]`: of the ones from i, j on).
  const w = m + 1;
  const lcs = new Uint32Array((n + 1) * w);
  const get = (i: number, j: number): number => lcs[i * w + j] ?? 0;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * w + j] = same(p + i, p + j) ? get(i + 1, j + 1) + 1 : Math.max(get(i + 1, j), get(i, j + 1));
    }
  }
  const out: Hunk[] = [];
  let i = 0;
  let j = 0;
  let i0 = 0;
  let j0 = 0;
  while (i < n && j < m) {
    if (same(p + i, p + j)) {
      if (i > i0 || j > j0) out.push(hunk(i0, i, j0, j));
      i0 = ++i;
      j0 = ++j;
    } else if (get(i + 1, j) >= get(i, j + 1)) {
      i++;
    } else {
      j++;
    }
  }
  if (i0 < n || j0 < m) out.push(hunk(i0, n, j0, m));
  return out;
}

/**
 * Whose change a fix is moved through. "known": Yigly's own edits, or the editor rewording the same
 * text (a fix next to one stays). "unknown": the user typed, so an insertion right where the change
 * is, or a fix that adds text there, is about a place that is not the same any more.
 */
export type Change = "known" | "unknown";

/**
 * `issue` after `hunks` (offsets in the text they change, none overlapping each other): moved by
 * what changed before it, or null when one overlaps it.
 */
export function shifted(issue: ReviewIssue, hunks: Hunk[], change: Change): ReviewIssue | null {
  const { start: s, end: e, original, replacement } = issue;
  if (s > e) return null;
  const adds = replacement.length > original.length;
  let delta = 0;
  for (const h of hunks) {
    let overlaps: boolean;
    if (s === e) {
      overlaps = change === "known" ? (h.start < s && s < h.end) || (h.start === s && h.end === s) : h.start <= s && s <= h.end;
    } else {
      const inside = h.start === h.end ? s < h.start && h.start < e : h.start < e && s < h.end;
      // `Hello` -> `Hello,`: a change right where the comma would go.
      overlaps =
        inside ||
        (change === "unknown" && adds && ((h.start === e && replacement.startsWith(original)) || (h.end === s && replacement.endsWith(original))));
    }
    if (overlaps) return null;
    if (h.end <= s) delta += h.len - (h.end - h.start);
  }
  return { ...issue, start: s + delta, end: e + delta };
}

/**
 * `issues` (offsets in `before`) on `after`, moved through what changed between them. A fix that a
 * change overlaps is dropped, never searched for again.
 */
export function follow(issues: ReviewIssue[], before: string, after: string, change: Change): ReviewIssue[] {
  const hunks = changes(before, after);
  const out: ReviewIssue[] = [];
  for (const issue of issues) {
    const moved = shifted(issue, hunks, change);
    if (moved && after.slice(moved.start, moved.end) === moved.original) out.push(moved);
  }
  return out;
}

/**
 * Where `issue.original` really is in `text`: at start..end when it matches, otherwise the nearest
 * place within MAX_DRIFT units where it is whole words. null when it is not there any more, or is
 * too short (MIN_DRIFT_UNITS; an insertion has nothing) to be searched for. After the text changes,
 * fixes are moved by `follow` instead.
 */
export function locateIn(issue: ReviewIssue, text: string): [number, number] | null {
  const { original } = issue;
  const s = issue.start;
  const e = issue.end;
  if (!validRange(s, e)) return null; // Rust's usize cannot be negative or fractional
  if (s <= e && e <= text.length && e - s === original.length && text.slice(s, e) === original) {
    return [s, e];
  }
  if (original.length < MIN_DRIFT_UNITS) return null;
  const from = Math.max(0, s - MAX_DRIFT);
  const to = Math.min(s + MAX_DRIFT, text.length);
  let best: number | null = null;
  let at = text.indexOf(original, from);
  while (at !== -1) {
    if (at > to) break;
    if (wholeWords(text, original, at) && (best === null || Math.abs(at - s) < Math.abs(best - s))) best = at;
    at = text.indexOf(original, at + 1);
  }
  return best === null ? null : [best, best + original.length];
}

/**
 * The whole word around the change. The API reports the smallest change (`dont` → `don't` arrives
 * as an apostrophe); people read the whole word.
 */
export function wordChange(issue: ReviewIssue, text: string): WordChange {
  const found = locateIn(issue, text);
  if (!found) {
    const at = validRange(issue.start, issue.start) ? Math.min(issue.start, text.length) : text.length;
    return { before: issue.original, after: issue.replacement, start: at, end: at };
  }
  const [s, e] = found;
  let ws = s;
  while (ws > 0 && !isWordBoundary(text.charCodeAt(ws - 1))) ws--;
  let we = e;
  while (we < text.length && !isWordBoundary(text.charCodeAt(we))) we++;
  const before = text.slice(ws, we);
  const after = replaceRange(before, s - ws, e - ws, issue.replacement);
  return { before, after, start: ws, end: we };
}

/**
 * Puts each fix where its `original` really is in `text` and drops fixes that cannot be found or
 * that overlap an earlier one, so Accept never splices a fix into the wrong place.
 */
export function anchor(issues: ReviewIssue[], text: string): ReviewIssue[] {
  const placed: ReviewIssue[] = [];
  for (const i of issues) {
    const at = locateIn(i, text);
    if (at) placed.push({ ...i, start: at[0], end: at[1] });
  }
  placed.sort((a, b) => a.start - b.start || a.end - b.end);
  const kept: ReviewIssue[] = [];
  let lastEnd = -1;
  let lastStart = -1;
  for (const issue of placed) {
    const { start: s, end: e } = issue;
    const overlaps = s < lastEnd || (s === lastStart && s === e);
    if (overlaps) continue;
    lastEnd = Math.max(lastEnd, e);
    lastStart = s;
    kept.push(issue);
  }
  kept.sort((a, b) => a.id - b.id);
  return kept;
}
