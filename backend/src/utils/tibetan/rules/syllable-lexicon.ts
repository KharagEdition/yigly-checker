/**
 * Which Tibetan syllables are really written, and how often: a lookup over ../data/syllable-lexicon.ts
 * (generated from the Monlam Grand Dictionary word list, tsikchen, tc, the verb list and the Nanhai corpus;
 * see that folder's syllable-lexicon.NOTICE.md).
 *
 * The syllable validator (syllable-structure.ts) can only prove a syllable impossible. This list adds the
 * other half: a possible syllable that no dictionary word and no published text uses (གཏགས, སློབ → སློམ) is
 * very likely a typo. It never proves a syllable right in a sentence: a typo can give another real syllable.
 */
import { SYLLABLE_DATA } from '../data/syllable-lexicon';
import { finalClass, isOpen } from '../syllables';

let table: Map<string, number> | null = null;

const isHex = (c: number): boolean => (c >= 48 && c <= 57) || (c >= 97 && c <= 102);

function load(): Map<string, number> {
  if (table) return table;
  const m = new Map<string, number>();
  const d = SYLLABLE_DATA;
  let prev = '';
  let i = 0;
  while (i < d.length) {
    const keep = parseInt(d[i++], 16);
    let j = i;
    while (j < d.length && !isHex(d.charCodeAt(j))) j++;
    const s = prev.slice(0, keep) + d.slice(i, j);
    m.set(s, parseInt(d[j], 16));
    prev = s;
    i = j + 1;
  }
  table = m;
  return m;
}

/** Frequency class of a syllable as written: 0 listed but rare … 15 very common; -1 never attested. */
export function syllableClass(s: string): number {
  return load().get(s) ?? (SPOKEN.has(s) ? 1 : -1);
}

/**
 * Spoken-Tibetan spellings that published modern writing uses but the word lists do not have. Add one only with
 * a reviewed sentence that writes it.
 * སྐྱལ: "deliver, send" (written བསྐྱལ in the dictionaries), reviewer-accepted in grammar-bo-372.
 */
const SPOKEN: ReadonlySet<string> = new Set(['སྐྱལ']);

/** Particles written joined to the syllable before them. */
const JOINED = ['འིའོ', 'འི', 'འོ', 'འམ', 'འང', 'ར', 'ས'];

/**
 * Class of the syllable, or of its stem when a joined particle is on it (ཚོའི → ཚོ, མཐའི → མཐའ, སློབ་གྲྭར → གྲྭ).
 * ས and ར count as joined only after an open stem (ང + ས, never ཟས as ཟ + ས).
 */
export function attestedClass(s: string): number {
  const own = syllableClass(s);
  if (own >= 0) return own;
  for (const tail of JOINED) {
    if (s.length <= tail.length || !s.endsWith(tail)) continue;
    const stem = s.slice(0, s.length - tail.length);
    if (tail === 'ར' || tail === 'ས') {
      const c = finalClass(stem);
      if (c === null || !isOpen(c)) continue;
    }
    const c = Math.max(syllableClass(stem), tail.startsWith('འ') ? syllableClass(stem + 'འ') : -1);
    if (c >= 0) return c;
  }
  return -1;
}

export const isAttestedSyllable = (s: string): boolean => attestedClass(s) >= 0;

const BASE = 'ཀཁགངཅཆཇཉཏཐདནཔཕབམཙཚཛཝཞཟའཡརལཤསཧཨ';
const SUBJOINED = 'ྐྒྔྕྗྙྟྡྣྤྦྨྩྫྭྱྲླྷ';
const VOWELS = 'ིེོུ';
const LETTERS = BASE + SUBJOINED + VOWELS;

/** A head letter's subjoined form (ཀ → ྐ), or '' when it has none in SUBJOINED. */
const toSub = (c: string): string => {
  const sub = String.fromCharCode(c.charCodeAt(0) + 0x50);
  return SUBJOINED.includes(sub) ? sub : '';
};
const toHead = (c: string): string => String.fromCharCode(c.charCodeAt(0) - 0x50);
const SUPERS = 'རལས';

/**
 * Every string one key press away: a letter left out, added, swapped for another, or two letters swapped.
 * Also a superscript ར ལ ས added or left out (ཀ ↔ རྐ): one slip for the writer, though two code points change.
 */
export function oneEditAway(s: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i <= s.length; i++) {
    if (i < s.length) out.add(s.slice(0, i) + s.slice(i + 1));
    if (i + 1 < s.length) out.add(s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2));
    for (const c of LETTERS) {
      out.add(s.slice(0, i) + c + s.slice(i));
      if (i < s.length) out.add(s.slice(0, i) + c + s.slice(i + 1));
    }
    if (i < s.length && BASE.includes(s[i])) {
      const sub = toSub(s[i]);
      if (sub) for (const sup of SUPERS) out.add(s.slice(0, i) + sup + sub + s.slice(i + 1));
      if (SUPERS.includes(s[i]) && i + 1 < s.length && SUBJOINED.includes(s[i + 1])) {
        out.add(s.slice(0, i) + toHead(s[i + 1]) + s.slice(i + 2));
      }
    }
  }
  out.delete(s);
  out.delete('');
  return out;
}

/** Is one a superscript slip of the other (ཀ ↔ རྐ / ལྐ / སྐ)? */
function superscriptSlip(a: string, b: string): boolean {
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  if (long.length !== short.length + 1) return false;
  let k = 0;
  while (k < short.length && long[k] === short[k]) k++;
  return (
    k < short.length &&
    SUPERS.includes(long[k]) &&
    toSub(short[k]) === long[k + 1] &&
    long.slice(k + 2) === short.slice(k + 1)
  );
}

/** Letters that are confused by sound or shape: a swap inside one group is a likely slip. */
const LIKE = ['གཀཁ', 'དཏཐ', 'བཔཕ', 'ཇཅཆ', 'ཛཙཚ', 'ཞཤ', 'ཟས', 'ངཉན', 'ྒྐ', 'ྡྟ', 'ྦྤ', 'ྱྲ', 'ིེ', 'ོུ', 'མབ'];
const likeGroup = (c: string): number => LIKE.findIndex((g) => g.includes(c));

/** A superscript added or left out (ཀ ↔ རྐ) scores like a sound / shape slip (measured: 2 ranks better than 1). */
const SUPER_SLIP = 2;

/** How likely `typed` is a slip for `meant` (one edit apart): 2 for a sound / shape slip, else 0. */
export function slipBonus(typed: string, meant: string): number {
  if (typed.length === meant.length) {
    let k = 0;
    while (k < typed.length && typed[k] === meant[k]) k++;
    if (typed.slice(k + 1) === meant.slice(k + 1)) {
      const g = likeGroup(typed[k]);
      return g >= 0 && g === likeGroup(meant[k]) ? 2 : 0;
    }
    return 1; // two letters swapped
  }
  if (superscriptSlip(typed, meant)) return SUPER_SLIP;
  // a prefix letter or a second suffix ས / ད left out or added, a subjoined letter left out or added
  const [long, short] = typed.length > meant.length ? [typed, meant] : [meant, typed];
  let k = 0;
  while (k < short.length && long[k] === short[k]) k++;
  const extra = long[k];
  if (k === 0 && 'གདབམའ'.includes(extra)) return 2;
  if (k === long.length - 1 && 'སད'.includes(extra)) return 2;
  if (SUBJOINED.includes(extra) || VOWELS.includes(extra)) return 1;
  return 0;
}

/** Do the two syllables stand together inside a dictionary word or a common corpus word? Set by setPairLookup. */
let pairLookup: ((a: string, b: string) => boolean) | null = null;
export function setPairLookup(f: ((a: string, b: string) => boolean) | null): void {
  pairLookup = f;
}
export const isKnownPair = (a: string, b: string): boolean => pairLookup !== null && pairLookup(a, b);
