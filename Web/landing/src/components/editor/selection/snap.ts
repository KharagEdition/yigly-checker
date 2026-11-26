// ============================================
// Selection assist: grow a selection to whole words.
//
// Port of snapSelection in backend/src/utils/selection-range.ts (docs/engineering/SELECTION-ASSIST.md
// §3.2, §5.1). The server grows the range of a ranged Fix itself; Rewrite, Translate and Humanize have
// no range parameter, so the popup grows the selection here before it sends the text. Tested against
// shared/selection-fixtures/snap.json, whose expected values come from the server code.
// All offsets are UTF-16 code units (JavaScript string indices).
// ============================================

/** What the diff treats as one word, read by code point: letters, marks, digits, ' ’ -. */
const WORD_CHAR = /^[\p{L}\p{M}\p{Nd}'’-]$/u;
const MARK = /^\p{M}$/u;

const isHigh = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff;
const isLow = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff;

/** The code point that starts at `i` ('' at the end of the text). */
function charAt(text: string, i: number): string {
  return i < text.length ? String.fromCodePoint(text.codePointAt(i)!) : "";
}

/** The code point that ends at `i` ('' at the start of the text). */
function charBefore(text: string, i: number): string {
  if (i <= 0) return "";
  if (i >= 2 && isLow(text.charCodeAt(i - 1)) && isHigh(text.charCodeAt(i - 2))) return text.slice(i - 2, i);
  return text[i - 1];
}

const insidePair = (text: string, i: number): boolean => i > 0 && i < text.length && isHigh(text.charCodeAt(i - 1)) && isLow(text.charCodeAt(i));

/** True when the text may not be cut at `i`: inside a surrogate pair, before a combining mark, or inside a word. */
function isJoined(text: string, i: number): boolean {
  if (i <= 0 || i >= text.length) return false;
  if (insidePair(text, i)) return true;
  const next = charAt(text, i);
  if (MARK.test(next)) return true;
  return WORD_CHAR.test(next) && WORD_CHAR.test(charBefore(text, i));
}

export interface TextRange {
  start: number;
  end: number;
}

/** The grown range, and the same range without the whitespace at its edges. */
export interface SnappedRange extends TextRange {
  innerStart: number;
  innerEnd: number;
}

/** Integers with 0 <= start < end <= text.length. */
export function isValidRange(text: string, r: TextRange): boolean {
  return Number.isInteger(r.start) && Number.isInteger(r.end) && r.start >= 0 && r.start < r.end && r.end <= text.length;
}

/**
 * Grow [start, end) to whole words. A Tibetan syllable is a word (tsheg and shad are not word
 * characters); so is "don't" or "well-known". The range only ever grows; whitespace and punctuation
 * at its edges stay in it. The caller passes a valid range (isValidRange).
 */
export function snapSelection(text: string, range: TextRange): SnappedRange {
  let { start, end } = range;
  while (isJoined(text, start)) start -= insidePair(text, start) ? 1 : charBefore(text, start).length;
  while (isJoined(text, end)) end += insidePair(text, end) ? 1 : charAt(text, end).length;

  let innerStart = start;
  let innerEnd = end;
  while (innerStart < end && /\s/.test(text[innerStart])) innerStart++;
  while (innerEnd > innerStart && /\s/.test(text[innerEnd - 1])) innerEnd--;
  return { start, end, innerStart, innerEnd };
}
