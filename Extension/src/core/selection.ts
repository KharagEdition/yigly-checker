// Selection assist (docs/engineering/SELECTION-ASSIST.md): the rules every client shares.
//  - snapSelection: port of backend/src/utils/selection-range.ts. The server grows a ranged Fix
//    itself; the client grows the selection the same way before Rewrite, Translate and Humanize,
//    which have no range parameter (§5.1). Tested against shared/selection-fixtures/snap.json.
//  - which selections get the button (§1.1, §5.4),
//  - the part of a long field sent with a ranged Fix (§4.1), and the server's range mapped back.
// All offsets are UTF-16 code units (JavaScript string indices).

import { checkWindow, WINDOW_CHARS } from "./window";

export interface SelRange {
  start: number;
  end: number;
}

/** Longest selection (after trimming) that gets the button: the tools' own maximum (§2). */
export const MAX_SELECTION_CHARS = 3000;
/** Most characters sent as the context of a ranged Fix (§2, the server's limit). */
export const MAX_CONTEXT_CHARS = WINDOW_CHARS;
/** The button shows this long after the selection stops changing (§1.1). */
export const SELECTION_SETTLE_MS = 300;

/** What the diff treats as one word (grammar-diff.ts `isLatinWordChar`), read by code point. */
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
  return text[i - 1] ?? "";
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

/**
 * Grows [start, end) to whole words, as the server does: a Tibetan syllable is a word (tsheg and
 * shad are not word characters), so is an English word with its apostrophes and hyphens. The range
 * never shrinks; whitespace and punctuation at its edges stay. A range outside the text is clamped.
 */
export function snapSelection(text: string, selection: SelRange): SelRange {
  let start = Math.max(0, Math.min(selection.start, text.length));
  let end = Math.max(start, Math.min(selection.end, text.length));
  while (isJoined(text, start)) start -= insidePair(text, start) ? 1 : charBefore(text, start).length;
  while (isJoined(text, end)) end += insidePair(text, end) ? 1 : charAt(text, end).length;
  return { start, end };
}

/**
 * Whether this selection gets the button (§1.1): not empty, not only whitespace, at most
 * MAX_SELECTION_CHARS after trimming.
 */
export function selectionEligible(text: string, sel: SelRange | null): sel is SelRange {
  if (!sel || sel.start < 0 || sel.end > text.length || sel.end <= sel.start) return false;
  const trimmed = text.slice(sel.start, sel.end).trim();
  return trimmed.length > 0 && trimmed.length <= MAX_SELECTION_CHARS;
}

export interface FixWindow {
  /** Where `part` starts in the field's text. */
  start: number;
  /** The text sent as `text` (never trimmed: the server's offsets are into exactly this). */
  part: string;
  /** The selection as offsets into `part`. */
  selection: SelRange;
}

const isSpace = (u: number): boolean => u === 0x20 || u === 0x0a || u === 0x0d || u === 0x09;

/**
 * What a ranged Fix sends (§4.1). A field of at most `max` characters goes whole. A longer one
 * sends a window of at most `max` characters that holds the whole selection with about equal
 * context on both sides, cut at whitespace: the check window (core/window.ts) around the
 * selection's midpoint, or, when that window does not hold the whole selection, a window centred
 * on the selection.
 */
export function fixWindow(text: string, sel: SelRange, max = MAX_CONTEXT_CHARS): FixWindow {
  const inPart = (start: number, part: string): FixWindow => ({ start, part, selection: { start: sel.start - start, end: sel.end - start } });
  if (text.length <= max) return inPart(0, text);
  const mid = Math.floor((sel.start + sel.end) / 2);
  const w = checkWindow(text, mid, max);
  if (w.start <= sel.start && sel.end <= w.start + w.part.length) return inPart(w.start, w.part);
  // Centred on the selection; cut inwards at the nearest whitespace that leaves the selection whole.
  const len = sel.end - sel.start;
  const spare = Math.max(0, max - len);
  let start = Math.max(0, sel.start - Math.floor(spare / 2));
  let end = Math.min(text.length, start + max);
  start = Math.max(0, end - max);
  let s = start;
  while (s > 0 && s < sel.start && !isSpace(text.charCodeAt(s - 1))) s++;
  if (s < sel.start) start = s;
  let e = end;
  while (e < text.length && e > sel.end && !isSpace(text.charCodeAt(e))) e--;
  if (e > sel.end) end = e;
  // Never split a surrogate pair.
  if (start > 0 && isLow(text.charCodeAt(start))) start++;
  if (end < text.length && isLow(text.charCodeAt(end))) end--;
  return inPart(start, text.slice(start, end));
}

/**
 * The range the server used (`data.selection`), as offsets into the field's text. Falls back to
 * the requested range when the answer has none or one that does not make sense; it never shrinks
 * below what was asked.
 */
export function usedRange(answer: unknown, win: FixWindow): SelRange {
  const asked = { start: win.start + win.selection.start, end: win.start + win.selection.end };
  const sel = (answer as { selection?: { start?: unknown; end?: unknown } } | null)?.selection;
  const s = sel?.start;
  const e = sel?.end;
  if (typeof s !== "number" || typeof e !== "number" || !Number.isSafeInteger(s) || !Number.isSafeInteger(e)) return asked;
  if (s < 0 || e > win.part.length || s >= e) return asked;
  return { start: Math.min(win.start + s, asked.start), end: Math.max(win.start + e, asked.end) };
}
