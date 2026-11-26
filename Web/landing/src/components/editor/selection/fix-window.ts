// ============================================
// Selection assist: what a ranged Fix sends (docs/engineering/SELECTION-ASSIST.md §4.1).
//
// A text of at most 5,000 characters is sent whole with the selection's offsets. A longer one is
// sent as a window of at most 5,000 characters that holds the whole selection with about equal
// context on both sides, cut at whitespace; the offsets are then relative to the window and
// `start` is added back to every offset of the answer.
// ============================================

import type { TextRange } from "./snap";

/** The grammar endpoint's maximum `text` length. */
export const FIX_WINDOW_CHARS = 5000;

export interface FixRequestText {
  /** Where the sent text starts in the whole text. */
  start: number;
  text: string;
  /** The selection, relative to `text`. */
  selection: TextRange;
}

const isLowSurrogate = (u: number) => u >= 0xdc00 && u <= 0xdfff;

export function fixRequestText(full: string, sel: TextRange, max = FIX_WINDOW_CHARS): FixRequestText {
  if (full.length <= max) return { start: 0, text: full, selection: { ...sel } };
  const room = Math.max(0, max - (sel.end - sel.start));
  let before = Math.floor(room / 2);
  let after = room - before;
  // Context one side does not need goes to the other.
  if (sel.start < before) {
    after += before - sel.start;
    before = sel.start;
  }
  if (full.length - sel.end < after) {
    before += after - (full.length - sel.end);
    after = full.length - sel.end;
  }
  let start = Math.max(0, sel.start - before);
  let end = Math.min(full.length, sel.end + after);
  // Cut at whitespace, never inside the selection.
  if (start > 0) {
    let s = start;
    while (s < sel.start && !/\s/.test(full[s - 1])) s++;
    start = s < sel.start ? s : start;
  }
  if (end < full.length) {
    let e = end;
    while (e > sel.end && !/\s/.test(full[e])) e--;
    end = e > sel.end ? e : end;
  }
  // Never cut a surrogate pair.
  if (start > 0 && isLowSurrogate(full.charCodeAt(start))) start++;
  if (end < full.length && isLowSurrogate(full.charCodeAt(end))) end--;
  return { start, text: full.slice(start, end), selection: { start: sel.start - start, end: sel.end - start } };
}
