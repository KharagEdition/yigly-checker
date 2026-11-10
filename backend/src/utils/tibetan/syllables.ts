/**
 * Tibetan text primitives: tokenizing into syllables and finding the letter a syllable ends in.
 *
 * Tibetan has no spaces between words; syllables are separated by a tsheg (་) and clauses end with a
 * shad (།). A syllable's FINAL letter decides which form of a grammatical particle must follow it
 * (genitive གི / ཀྱི / གྱི / འི, ergative གིས / ཀྱིས / གྱིས / ས, and so on).
 */

const TSHEG = '་';
const TSHEG_NB = '༌';
const SHADS = new Set(['།', '༎', '༏', '༐', '༑', '༒', '༔']);

export type TokenKind = 'syl' | 'tsheg' | 'shad' | 'space' | 'other';

export interface Token {
  t: string;
  /** UTF-16 offset where the token starts / ends in the source string. */
  s: number;
  e: number;
  kind: TokenKind;
}

const isTibetan = (ch: string): boolean => ch >= 'ༀ' && ch <= '࿿';
const isBase = (ch: string): boolean => ch >= 'ཀ' && ch <= 'ཬ';
const isSubjoined = (ch: string): boolean => ch >= 'ྐ' && ch <= 'ྼ';
const isVowelSign = (ch: string): boolean => (ch >= 'ཱ' && ch <= 'ཾ') || ch === 'ྀ' || ch === 'ཱྀ';

/** Tsheg, shad, their variants and any whitespace: characters that are never part of a syllable. */
export function isDelimiterChar(ch: string | undefined): boolean {
  return ch !== undefined && (ch === TSHEG || ch === TSHEG_NB || SHADS.has(ch) || /\s/.test(ch));
}

/** Part of a syllable (anything that is not a delimiter, and not the end of the string). */
export function isSyllableChar(ch: string | undefined): boolean {
  return ch !== undefined && !isDelimiterChar(ch);
}

/** Tile the text into tokens: syllables, tsheg, shad, whitespace and "other" characters. */
export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const start = i;
    if (/\s/.test(ch)) {
      while (i < text.length && /\s/.test(text[i])) i++;
      out.push({ t: text.slice(start, i), s: start, e: i, kind: 'space' });
    } else if (ch === TSHEG || ch === TSHEG_NB) {
      i++;
      out.push({ t: ch, s: start, e: i, kind: 'tsheg' });
    } else if (SHADS.has(ch)) {
      i++;
      out.push({ t: ch, s: start, e: i, kind: 'shad' });
    } else if (isTibetan(ch)) {
      while (i < text.length && isTibetan(text[i]) && !isDelimiterChar(text[i])) i++;
      out.push({ t: text.slice(start, i), s: start, e: i, kind: 'syl' });
    } else {
      i++;
      out.push({ t: ch, s: start, e: i, kind: 'other' });
    }
  }
  return out;
}

/** The class a syllable's ending falls in: a suffix letter, or 'V' (vowel sign or root letter, "open"). */
export type FinalClass = 'ག' | 'ང' | 'ད' | 'ན' | 'བ' | 'མ' | 'འ' | 'ར' | 'ལ' | 'ས' | 'V';

const SUFFIX_LETTERS = 'གངདནབམརལས';

/**
 * Final letter class of one syllable (no tsheg). A syllable that ends in a vowel sign, a subjoined letter
 * or its only consonant (the root) is open ('V'); otherwise the last letter is its suffix.
 */
export function finalClass(syllable: string): FinalClass | null {
  const chars = [...syllable];
  const last = chars[chars.length - 1];
  if (last === undefined) return null;
  if (isVowelSign(last) || isSubjoined(last)) return 'V';
  if (!isBase(last)) return null;
  if (chars.filter(isBase).length === 1) return 'V'; // the only consonant is the root: "a" is the open vowel
  if (last === 'འ') return 'འ'; // a suffix འ (དགའ, མཐའ): dropped when a joined particle is added (དགའི, མཐར)
  if (!SUFFIX_LETTERS.includes(last)) return 'V';
  return last as FinalClass;
}

/** Open syllables and འ-final syllables take the same (joined / vowel-form) particles. */
export const isOpen = (c: FinalClass): boolean => c === 'V' || c === 'འ';
