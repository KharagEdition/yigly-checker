// One suggested fix and how it is found again in the text.
// Port of Desktop/src-tauri/src/issue.rs (itself a port of Android `ReviewIssue.kt`).
//
// Offsets are UTF-16 code units, like the backend (JavaScript strings), so a JS string index is
// already the right unit: no conversion is needed here.

import type { IssueType, WordChange } from "./types";

export type { IssueType, WordChange };

/** How far (in UTF-16 units) a fix may have drifted from its reported offset and still be found. */
export const MAX_DRIFT = 40;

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
 * Where `issue.original` really is in `text`: at start..end when it matches, otherwise the nearest
 * place within MAX_DRIFT units. null when it is not there any more.
 */
export function locateIn(issue: ReviewIssue, text: string): [number, number] | null {
  const { original } = issue;
  const s = issue.start;
  const e = issue.end;
  if (!validRange(s, e)) return null; // Rust's usize cannot be negative or fractional
  if (s <= e && e <= text.length && e - s === original.length && text.slice(s, e) === original) {
    return [s, e];
  }
  if (original.length === 0) return null;
  const from = Math.max(0, s - MAX_DRIFT);
  const to = Math.min(s + MAX_DRIFT, text.length);
  let best: number | null = null;
  let at = text.indexOf(original, from);
  while (at !== -1) {
    if (at > to) break;
    if (best === null || Math.abs(at - s) < Math.abs(best - s)) best = at;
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
