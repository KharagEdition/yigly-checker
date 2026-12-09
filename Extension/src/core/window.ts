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

/**
 * Marks a cut may follow when a long run has no space: the Tibetan tsheg ་ (U+0F0B) and
 * non-breaking tsheg ༌ (U+0F0C), the shads ། ༎ ༏ ༐ ༑ (U+0F0D–U+0F11) and ༔ (U+0F14), and CJK
 * punctuation: 、。 (U+3001, U+3002), ，！？：；． (U+FF0C, U+FF01, U+FF1F, U+FF1A, U+FF1B, U+FF0E).
 * The cut goes just after the mark, so it stays with the word it ends.
 */
export function isSoftBreak(u: number): boolean {
  return (
    (u >= 0x0f0b && u <= 0x0f11) ||
    u === 0x0f14 ||
    u === 0x3001 ||
    u === 0x3002 ||
    u === 0xff0c ||
    u === 0xff01 ||
    u === 0xff1f ||
    u === 0xff1a ||
    u === 0xff1b ||
    u === 0xff0e
  );
}

function isLowSurrogate(u: number): boolean {
  return u >= 0xdc00 && u < 0xe000;
}

const COMBINING = /^[\p{M}‌‍]$/u;

/**
 * True when a cut at `i` would split a user-perceived character: `i` is inside a surrogate pair,
 * before a combining mark (a Tibetan vowel sign or subjoined letter, an accent, a variation
 * selector), before a zero-width joiner, or just after one.
 */
function insideCluster(text: string, i: number): boolean {
  if (i <= 0 || i >= text.length) return false;
  const u = text.charCodeAt(i);
  if (isLowSurrogate(u)) return true;
  const cp = text.codePointAt(i) ?? 0;
  if (COMBINING.test(String.fromCodePoint(cp))) return true;
  return text.charCodeAt(i - 1) === 0x200d;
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
 *
 * A side of a huge paragraph with no space between the cut and the caret (Tibetan written with
 * tsheg only, Chinese, Japanese) is cut just after the nearest tsheg, shad or CJK punctuation mark
 * (isSoftBreak) instead, and with none of those either, exactly at `maxChars / 2` from the caret,
 * moved to the nearest whole character towards the caret. The part is never empty.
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
    const half = Math.max(1, Math.floor(maxChars / 2));
    const quarter = Math.floor(maxChars / 4);
    let s = Math.max(Math.max(0, at - half), start);
    let e = Math.min(at + half, end);
    const sentenceEnd = (i: number): boolean => i > 0 && isSentenceEnd(u(i - 1)) && u(i) === SPACE;
    if (s > start) {
      const s0 = s;
      let near = -1;
      for (let i = s; i < Math.min(at, s + quarter); i++) {
        if (sentenceEnd(i)) {
          near = i;
          break;
        }
      }
      if (near >= 0) s = near + 1;
      else {
        while (s < at && u(s - 1) !== SPACE) s++;
        if (s === at) {
          // No space: after the first tsheg, shad or CJK mark, else a hard cut.
          s = s0;
          while (s < at && !isSoftBreak(u(s - 1))) s++;
          if (s === at) {
            s = s0;
            while (s < at && insideCluster(text, s)) s++;
            if (s === at) s = s0;
          }
        }
      }
    }
    if (e < end) {
      const e0 = e;
      let near = -1;
      for (let i = e - 1; i >= Math.max(at, Math.max(0, e - quarter)); i--) {
        if (sentenceEnd(i)) {
          near = i;
          break;
        }
      }
      if (near >= 0) e = near;
      else {
        while (e > at && u(e) !== SPACE) e--;
        if (e === at) {
          e = e0;
          while (e > at && !isSoftBreak(u(e - 1))) e--;
          if (e === at) {
            e = e0;
            while (e > at && insideCluster(text, e)) e--;
            if (e === at) e = e0;
          }
        }
      }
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
