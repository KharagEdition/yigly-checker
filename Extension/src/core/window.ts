// The part of a long text sent for a check. Port of `check_window` in
// Desktop/src-tauri/src/session.rs. All offsets are UTF-16 units (JS string indices).

/** The server takes 5000 characters per check; longer texts are checked around the caret. */
export const WINDOW_CHARS = 5000;

const SPACE = 0x20;

function isBreak(u: number): boolean {
  return u === 0x0a || u === 0x0d;
}

/** `.`, `!`, `?` and the Tibetan shad ། and ༎. */
export function isSentenceEnd(u: number): boolean {
  return u === 0x2e || u === 0x21 || u === 0x3f || u === 0x0f0d || u === 0x0f0e;
}

function isLowSurrogate(u: number): boolean {
  return u >= 0xdc00 && u < 0xe000;
}

export interface CheckWindow {
  /** Where the part starts in the text (UTF-16 units). */
  start: number;
  part: string;
}

/**
 * The part of `text` to send when it is longer than `maxChars` (WINDOW_CHARS, or less for the
 * plan): the paragraphs around the caret, cut at a sentence end or a space when one paragraph is
 * itself too long. A text that fits is sent whole. `caret` null means the end of the text.
 */
export function checkWindow(text: string, caret: number | null, maxChars: number): CheckWindow {
  const len = text.length;
  if (len <= maxChars) return { start: 0, part: text };
  const u = (i: number): number => text.charCodeAt(i);
  const at = Math.min(caret ?? len, len);
  // The paragraph that holds the caret, then whole neighbouring paragraphs while they fit.
  let start = at;
  while (start > 0 && !isBreak(u(start - 1))) start--;
  let end = at;
  while (end < len && !isBreak(u(end))) end++;
  if (end - start > maxChars) {
    // One huge paragraph: `maxChars` around the caret. Cut at sentence ends when one is near (a
    // fragment starting mid-sentence draws "capitalise this" suggestions), else at words.
    const half = Math.floor(maxChars / 2);
    const quarter = Math.floor(maxChars / 4);
    let s = Math.max(Math.max(0, at - half), start);
    let e = Math.min(at + half, end);
    const sentenceEnd = (i: number): boolean => i > 0 && isSentenceEnd(u(i - 1)) && u(i) === SPACE;
    if (s > start) {
      let near = -1;
      for (let i = s; i < Math.min(at, s + quarter); i++) {
        if (sentenceEnd(i)) {
          near = i;
          break;
        }
      }
      if (near >= 0) s = near + 1;
      else while (s < at && u(s - 1) !== SPACE) s++;
    }
    if (e < end) {
      let near = -1;
      for (let i = e - 1; i >= Math.max(at, Math.max(0, e - quarter)); i--) {
        if (sentenceEnd(i)) {
          near = i;
          break;
        }
      }
      if (near >= 0) e = near;
      else while (e > at && u(e) !== SPACE) e--;
    }
    start = s;
    end = e;
  } else {
    for (;;) {
      let grew = false;
      let s = start;
      while (s > 0 && isBreak(u(s - 1))) s--;
      while (s > 0 && !isBreak(u(s - 1))) s--;
      if (s < start && end - s <= maxChars) {
        start = s;
        grew = true;
      }
      let e = end;
      while (e < len && isBreak(u(e))) e++;
      while (e < len && !isBreak(u(e))) e++;
      if (e > end && e - start <= maxChars) {
        end = e;
        grew = true;
      }
      if (!grew) break;
    }
  }
  // Never split a surrogate pair. (charCodeAt past the end is NaN: not a surrogate.)
  if (isLowSurrogate(u(start))) start--;
  if (isLowSurrogate(u(end))) end++;
  return { start, part: text.slice(start, end) };
}
