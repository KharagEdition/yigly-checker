/**
 * One Tibetan syllable (tsheg bar): is it a possible syllable, what could it have been meant to be, and
 * how does a run of letters split into syllables.
 *
 * The validator is the rule set of eroux/tibetan-spellchecker (CC0, ../data/syllable-data.ts), the same one
 * the iOS and Android keyboards use: a ROOT from the lists plus an ENDING its class allows. It knows nothing
 * about meaning: གཏགས is "possible" although no such word exists. So it can prove a syllable WRONG, never right.
 */
import { ROOTS_A, ROOTS_ALONE, ROOTS_C, ROOTS_NB } from '../data/syllable-data';

const VOWELS = ['ི', 'ུ', 'ེ', 'ོ'];
/** Suffix, suffix + second suffix, and the particles that are written joined to an open syllable. */
const SUFFIXES = ['ག', 'གས', 'ང', 'ངས', 'ད', 'ན', 'བ', 'བས', 'མ', 'མས', 'འི', 'འོ', 'འིའོ', 'འང', 'འམ', 'ར', 'ལ', 'ས'];
/** WHY: the da-drag (ད after ན ར ལ) is archaic but correct in classical text (གྱུརད, ཀུནད); accept, never suggest. */
const DA_DRAG = ['ནད', 'རད', 'ལད'];
/** After a complete syllable (wa-zur word, diminutive) only a joined particle may follow. */
const JOINED = new Set(['', 'འི', 'འོ', 'འིའོ', 'ར', 'ས', 'འང', 'འམ']);

/** WHY: the diminutive / Chinese-loan ending འུ (ཏུའུ, ལིའུ) with a joined particle is spelled by rule, not by list. */
const U_ENDINGS = ['འུ', 'འུའི', 'འུར', 'འུས'];

const ENDINGS_A: ReadonlySet<string> = (() => {
  const all = [...SUFFIXES, ...DA_DRAG, ...U_ENDINGS];
  const set = new Set<string>(['', ...all]);
  for (const v of VOWELS) {
    set.add(v);
    for (const s of all) set.add(v + s);
  }
  return set;
})();
/** A prefix + plain root must be followed by something: a vowel, a suffix, or the suffix འ (དགའ, མཐའ). */
const ENDINGS_NB: ReadonlySet<string> = (() => {
  const set = new Set(ENDINGS_A);
  set.delete('');
  set.add('འ');
  return set;
})();

/** WHY: the two Sanskrit words in the list of complete syllables are declined like any word (པདྨེ, ཀརྨས, པདྨོ). */
const SANSKRIT_ROOTS = new Set(['པདྨ', 'ཀརྨ']);

/** The longest standard syllable: 4 root letters + vowel + འིའོ. Longer runs are never one syllable. */
const MAX_SYLLABLE = 10;
const MAX_ROOT = 5;

const code = (ch: string): number => ch.charCodeAt(0);
const isBaseLetter = (ch: string | undefined): boolean => ch !== undefined && ch >= 'ཀ' && ch <= 'ཬ';
const isSubjoined = (ch: string | undefined): boolean => ch !== undefined && ch >= 'ྐ' && ch <= 'ྼ';

/** A syllable standard Tibetan spelling allows (it may still not be a word). */
export function isStandardSyllable(syllable: string): boolean {
  const n = syllable.length;
  if (n === 0 || n > MAX_SYLLABLE) return false;
  for (let cut = Math.min(n, MAX_ROOT); cut >= 1; cut--) {
    const root = syllable.slice(0, cut);
    const ending = syllable.slice(cut);
    if (ROOTS_A.has(root) && ENDINGS_A.has(ending)) return true;
    if (ROOTS_NB.has(root) && ENDINGS_NB.has(ending)) return true;
    if (ROOTS_C.has(root) && (JOINED.has(ending) || (SANSKRIT_ROOTS.has(root) && ENDINGS_A.has(ending)))) return true;
    if (ending === '' && ROOTS_ALONE.has(root)) return true;
  }
  return false;
}

/**
 * ORTH-12. Letters and marks found only in Sanskrit, mantras and transliteration: aspirated stacks (དྷ བྷ གྷ),
 * retroflex letters (ཊ ཋ ཌ ཎ ཥ), ཀྵ, the long-vowel a-chung, anusvara / visarga / halanta, reversed vowels,
 * ༀ, the tsa-phru ༹ (ཕ༹ ཝ༹ for f / v in loanwords), fixed-form letters.
 * WHY: these syllables follow Sanskrit spelling, so the Tibetan syllable rules do not apply to them.
 */
// eslint-disable-next-line no-misleading-character-class -- Tibetan vowel signs and subjoined letters are listed one code point at a time on purpose
const SANSKRIT = /[\u0F00\u0F39\u0F43\u0F4A-\u0F4E\u0F52\u0F57\u0F5C\u0F65\u0F69-\u0F6C\u0F71\u0F73\u0F75-\u0F79\u0F7B\u0F7D-\u0F84\u0F86-\u0F8F\u0F93\u0F9A-\u0F9E\u0FA2\u0FA7\u0FAC\u0FB0\u0FB5\u0FB7\u0FB9-\u0FBC]/;
export const isSanskritSyllable = (syllable: string): boolean => SANSKRIT.test(syllable);

/** Only Tibetan letters, subjoined letters and the four vowel signs: the alphabet native words are written in. */
// eslint-disable-next-line no-misleading-character-class -- Tibetan vowel signs and subjoined letters are listed one code point at a time on purpose
const NATIVE_ONLY = /^[\u0F40-\u0F68\u0F90-\u0FB8\u0F72\u0F74\u0F7A\u0F7C]+$/;
export const isNativeAlphabet = (syllable: string): boolean => NATIVE_ONLY.test(syllable);

/** Every stack (letter + subjoined letters) that occurs in a native root: སྐྱ, གྲ, རྩྭ … */
const NATIVE_STACKS: ReadonlySet<string> = (() => {
  const set = new Set<string>();
  for (const roots of [ROOTS_A, ROOTS_NB, ROOTS_C, ROOTS_ALONE]) {
    for (const root of roots) for (const m of root.matchAll(/[ཀ-ཬ][ྐ-ྼ]+/g)) set.add(m[0]);
  }
  return set;
})();

/**
 * A stack no native word has (ཧྥ, ཛྲ, སྥ): the writer is spelling a foreign sound (ཧྥ་རན་སི "France", བཛྲ).
 * WHY: loanwords and names in Tibetan script must not be reported as misspellings.
 */
export function hasForeignStack(syllable: string): boolean {
  for (const m of syllable.matchAll(/[ཀ-ཬ][ྐ-ྼ]+/g)) if (!NATIVE_STACKS.has(m[0])) return true;
  return false;
}

/**
 * A syllable the validator may call wrong: written with the native alphabet only, not Sanskrit, no foreign
 * stack, not standard. (Digits, symbols and mixed tokens are someone else's business.)
 */
export function isImpossibleSyllable(syllable: string): boolean {
  return isNativeAlphabet(syllable) && !isSanskritSyllable(syllable) && !hasForeignStack(syllable) && !isStandardSyllable(syllable);
}

export interface Split {
  parts: string[];
}

/**
 * Every way to cut a run of letters into the FEWEST standard syllables (ཁངཔ → ཁང + པ; never ཁ + ང + པ, which
 * uses more). Returns up to `limit` cuts; an empty list when the run cannot be cut at all. Linear in the
 * length: each position looks back at most MAX_SYLLABLE letters.
 */
export function splitIntoSyllables(run: string, limit = 4): Split[] {
  const n = run.length;
  if (n < 2 || n > 40) return []; // WHY: longer runs are not a missed tsheg; do not guess
  const INF = 99;
  // fewest[i]: the fewest syllables that spell run[i..]
  const fewest: number[] = new Array<number>(n + 1).fill(INF);
  fewest[n] = 0;
  const ok: boolean[][] = [];
  for (let i = n - 1; i >= 0; i--) {
    ok[i] = [];
    if (!isBaseLetter(run[i])) continue; // a syllable starts with a full letter
    for (let len = 1; len <= MAX_SYLLABLE && i + len <= n; len++) {
      const good = fewest[i + len] < INF && isStandardSyllable(run.slice(i, i + len));
      ok[i][len] = good;
      if (good && fewest[i + len] + 1 < fewest[i]) fewest[i] = fewest[i + len] + 1;
    }
  }
  if (fewest[0] >= INF || fewest[0] < 2) return [];
  const out: Split[] = [];
  const walk = (i: number, parts: string[]): void => {
    if (out.length >= limit) return;
    if (i === n) { out.push({ parts: [...parts] }); return; }
    for (let len = 1; len <= MAX_SYLLABLE && i + len <= n; len++) {
      if (!ok[i][len] || fewest[i + len] !== fewest[i] - 1) continue;
      parts.push(run.slice(i, i + len));
      walk(i + len, parts);
      parts.pop();
    }
  };
  walk(0, []);
  return out;
}

const PREFIXES = 'གདབམའ';
/** A letter that cannot end a syllable, and the suffix letter of the same sound that was meant (ཡཀ → ཡག). */
const SUFFIX_OF: Readonly<Record<string, string>> = { 'ཀ': 'ག', 'ཁ': 'ག', 'པ': 'བ', 'ཕ': 'བ', 'ཏ': 'ད', 'ཐ': 'ད' };
const SUFFIX_LETTERS = 'གངདནབམའརལས';
/** The subjoined form of a full letter (ཀ → ྐ): 0x50 further on in the Tibetan block. */
const subjoin = (ch: string): string => String.fromCharCode(code(ch) + 0x50);

/**
 * ORTH-08 / 16 / 18: the standard syllables one small slip away from an impossible one.
 *   - a wrong prefix letter (གཀོན → དཀོན, བཀོན);
 *   - a full letter typed where a subjoined one belongs (སཀད → སྐད, རགྱལ → རྒྱལ, ཚཝ → ཚྭ);
 *   - a subjoined letter typed after the vowel (ཀིྱ → ཀྱི is ORTH-02; here only as a suggestion);
 *   - a final letter that is not a suffix (ཡཀ → ཡག, དེཔ → དེབ);
 *   - a second suffix that cannot follow (ཡིནས → ཡིན);
 *   - two vowel signs (སྐོུ → སྐོ, སྐུ).
 * Never returns the syllable itself; every result is a standard syllable.
 */
export function nearSyllables(syllable: string): string[] {
  const out: string[] = [];
  const add = (s: string): void => {
    if (s !== syllable && !out.includes(s) && isStandardSyllable(s)) out.push(s);
  };
  const s = syllable;
  // full letter → subjoined, in the root stack (2nd to 4th letter)
  for (let i = 1; i < Math.min(s.length, 4); i++) {
    if (isBaseLetter(s[i]) && (isBaseLetter(s[i - 1]) || isSubjoined(s[i - 1]))) add(s.slice(0, i) + subjoin(s[i]) + s.slice(i + 1));
  }
  // final letter that is no suffix
  const last = s[s.length - 1];
  if (s.length > 1 && SUFFIX_OF[last]) add(s.slice(0, -1) + SUFFIX_OF[last]);
  // a second suffix that cannot follow: ས after ན ར ལ ད (ཡིནས), ད after ག ང བ མ
  if (s.length > 2 && (last === 'ས' || last === 'ད') && SUFFIX_LETTERS.includes(s[s.length - 2])) add(s.slice(0, -1));
  // two vowel signs on one letter: keep one
  for (let i = 0; i + 1 < s.length; i++) {
    if (VOWELS.includes(s[i]) && VOWELS.includes(s[i + 1])) { add(s.slice(0, i) + s.slice(i + 1)); add(s.slice(0, i + 1) + s.slice(i + 2)); }
  }
  // wrong prefix letter
  if (s.length > 1 && PREFIXES.includes(s[0]) && isBaseLetter(s[1])) for (const p of PREFIXES) add(p + s.slice(1));
  return out;
}
