/**
 * Selection assist: a grammar check that answers for one selected range of the text only
 * (docs/engineering/SELECTION-ASSIST.md).
 *
 * The client sends the whole text (the model needs the words around the selection) and
 * `selection: { start, end }`, UTF-16 offsets into that text. The server:
 *   1. snaps the range outward so it never cuts a word, a Tibetan syllable, a letter with its
 *      combining marks, or a surrogate pair (snapSelection),
 *   2. keeps only the fixes that lie wholly inside the snapped range (insideSelection); a fix that
 *      crosses an edge is dropped, never cut in two,
 *   3. returns the range it used.
 *
 * Pure functions on the text the client sent: no model, no storage. The same cases are in
 * shared/selection-fixtures so clients can test against them.
 */

/** What the diff treats as one word (grammar-diff.ts `isLatinWordChar`), read by code point. */
const WORD_CHAR = /^[\p{L}\p{M}\p{Nd}'’-]$/u;
const MARK = /^\p{M}$/u;

const isHigh = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff;
const isLow = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff;

/** The code point that starts at `i` ('' at the end of the text). */
function charAt(text: string, i: number): string {
  return i < text.length ? String.fromCodePoint(text.codePointAt(i)!) : '';
}

/** The code point that ends at `i` ('' at the start of the text). */
function charBefore(text: string, i: number): string {
  if (i <= 0) return '';
  if (i >= 2 && isLow(text.charCodeAt(i - 1)) && isHigh(text.charCodeAt(i - 2))) return text.slice(i - 2, i);
  return text[i - 1];
}

const insidePair = (text: string, i: number): boolean =>
  i > 0 && i < text.length && isHigh(text.charCodeAt(i - 1)) && isLow(text.charCodeAt(i));

/** True when the text may not be cut at `i`: inside a surrogate pair, before a combining mark, or inside a word. */
function isJoined(text: string, i: number): boolean {
  if (i <= 0 || i >= text.length) return false;
  if (insidePair(text, i)) return true;
  const next = charAt(text, i);
  if (MARK.test(next)) return true;
  return WORD_CHAR.test(next) && WORD_CHAR.test(charBefore(text, i));
}

export interface SelectionRange {
  start: number;
  end: number;
}

/** The range a ranged check answers for. */
export interface UsedSelection extends SelectionRange {
  /** The range without the whitespace at its edges: where an insertion at an edge still counts. */
  innerStart: number;
  innerEnd: number;
}

/** True for integers with 0 <= start < end <= length. */
export function isValidSelection(text: string, selection: unknown): selection is SelectionRange {
  if (typeof selection !== 'object' || selection === null) return false;
  const { start, end } = selection as Record<string, unknown>;
  return (
    typeof start === 'number' &&
    typeof end === 'number' &&
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    start < end &&
    end <= text.length
  );
}

/**
 * Grow [start, end) to whole words. A Tibetan syllable is a word here (tsheg and shad are not word
 * characters); so is an English word with its apostrophes and hyphens ("don't", "well-known").
 * The range only ever grows. The caller has validated it (isValidSelection).
 */
export function snapSelection(text: string, selection: SelectionRange): UsedSelection {
  let { start, end } = selection;
  while (isJoined(text, start)) start -= insidePair(text, start) ? 1 : charBefore(text, start).length;
  while (isJoined(text, end)) end += insidePair(text, end) ? 1 : charAt(text, end).length;

  let innerStart = start;
  let innerEnd = end;
  while (innerStart < end && /\s/.test(text[innerStart])) innerStart++;
  while (innerEnd > innerStart && /\s/.test(text[innerEnd - 1])) innerEnd--;
  return { start, end, innerStart, innerEnd };
}

/**
 * Whether a fix at [start, end) of the text belongs to the selection.
 *  - A replacement or deletion: only when all of it is inside the range.
 *  - An insertion (start === end): when its point is inside the range or at an edge of the
 *    selected words (so "add a full stop after the last selected word" is kept, but an insertion
 *    after the selection's trailing space, which belongs to the next word, is not).
 */
export function insideSelection(used: UsedSelection, start: number, end: number): boolean {
  if (end > start) return start >= used.start && end <= used.end;
  return start >= used.innerStart && start <= used.innerEnd;
}

interface Span {
  start_index: number;
  end_index: number;
}

/**
 * The fixes of a whole-text check that belong to the selection, in text order. A fix that overlaps
 * an earlier kept one is dropped, so the kept fixes can always be applied together.
 */
export function keepInsideSelection<T extends Span>(used: UsedSelection, items: T[]): T[] {
  const inside = items
    .filter((c) => insideSelection(used, c.start_index, c.end_index))
    .map((c, order) => ({ c, order }))
    .sort((a, b) => a.c.start_index - b.c.start_index || a.order - b.order);
  const kept: T[] = [];
  let cursor = used.start;
  for (const { c } of inside) {
    if (c.start_index < cursor) continue;
    kept.push(c);
    cursor = c.end_index;
  }
  return kept;
}

/** The selected part of `text` with the kept fixes applied (they are sorted and do not overlap). */
export function applyInsideSelection(
  text: string,
  used: UsedSelection,
  kept: (Span & { replacement: string })[],
): string {
  let out = '';
  let cursor = used.start;
  for (const c of kept) {
    out += text.slice(cursor, c.start_index) + c.replacement;
    cursor = c.end_index;
  }
  return out + text.slice(cursor, used.end);
}
