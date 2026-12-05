/** Character classes, by UTF-16 code unit / code point. */

export const TSHEG = 0x0f0b;
export const TSHEG_NB = 0x0f0c;

export const isTsheg = (c: number): boolean => c === TSHEG || c === TSHEG_NB;

/** Letters and signs that build a Tibetan syllable (consonants, subjoined letters, vowel signs, marks). */
export const isTibetanLetter = (c: number): boolean =>
  (c >= 0x0f40 && c <= 0x0fbc && c !== 0x0f85) ||
  c === 0x0f00 ||
  c === 0x0f18 ||
  c === 0x0f19 ||
  c === 0x0f35 ||
  c === 0x0f37 ||
  c === 0x0f39;

export const isTibetanDigit = (c: number): boolean => c >= 0x0f20 && c <= 0x0f33;
export const isAsciiDigit = (c: number): boolean => c >= 0x30 && c <= 0x39;
export const isTibetanBlock = (c: number): boolean => c >= 0x0f00 && c <= 0x0fff;

export const isSpace = (c: number): boolean =>
  c === 0x20 ||
  (c >= 0x09 && c <= 0x0d) ||
  c === 0xa0 ||
  c === 0x85 ||
  c === 0x1680 ||
  (c >= 0x2000 && c <= 0x200b) ||
  c === 0x2028 ||
  c === 0x2029 ||
  c === 0x202f ||
  c === 0x205f ||
  c === 0x3000 ||
  c === 0xfeff;

/** Punctuation outside the Tibetan block: ASCII, general punctuation, CJK and full-width marks. */
export const isOtherPunctuation = (c: number): boolean =>
  (c >= 0x21 && c <= 0x2f) ||
  (c >= 0x3a && c <= 0x40) ||
  (c >= 0x5b && c <= 0x60) ||
  (c >= 0x7b && c <= 0x7e) ||
  (c >= 0xa1 && c <= 0xbf && c !== 0xaa && c !== 0xb5 && c !== 0xba) ||
  (c >= 0x2010 && c <= 0x205e) ||
  (c >= 0x3001 && c <= 0x303f) ||
  (c >= 0xfe30 && c <= 0xfe6f) ||
  (c >= 0xff01 && c <= 0xff0f) ||
  (c >= 0xff1a && c <= 0xff20) ||
  (c >= 0xff3b && c <= 0xff40) ||
  (c >= 0xff5b && c <= 0xff65);

/** Code units that NFC rewrites (precomposed letters and vowel signs). */
const NFC_CHANGES = new Set([
  0x0f43, 0x0f4d, 0x0f52, 0x0f57, 0x0f5c, 0x0f69, 0x0f73, 0x0f75, 0x0f76, 0x0f77, 0x0f78, 0x0f79, 0x0f81, 0x0f93, 0x0f9d, 0x0fa2,
  0x0fa7, 0x0fac, 0x0fb9,
]);
/**
 * Marks that NFC may put in another order when two of them follow each other: every Tibetan code point
 * with a non-zero combining class (a few extra ones only cost an unneeded `normalize`). A test checks
 * this against `normalize` for every pair.
 */
const isReorderable = (c: number): boolean =>
  (c >= 0x0f71 && c <= 0x0f84) ||
  c === 0x0f86 ||
  c === 0x0f87 ||
  c === 0x0fc6 ||
  c === 0x0f18 ||
  c === 0x0f19 ||
  c === 0x0f35 ||
  c === 0x0f37 ||
  c === 0x0f39;

/**
 * Lookup form of one syllable (no tsheg): its NFC form. `normalize` is only called when it can change
 * something, which is rare. The output text of the segmenter is never changed.
 */
export function lookupForm(syllable: string): string {
  let prevMark = false;
  for (let i = 0; i < syllable.length; i++) {
    const c = syllable.charCodeAt(i);
    const mark = isReorderable(c);
    if (NFC_CHANGES.has(c) || (mark && prevMark)) return syllable.normalize('NFC');
    prevMark = mark;
  }
  return syllable;
}
