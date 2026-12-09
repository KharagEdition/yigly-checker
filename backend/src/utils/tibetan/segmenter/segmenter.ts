/**
 * Tibetan word segmenter: the search.
 *
 * 1. The text is cut into pieces by character class: Tibetan syllables (letters + the tshegs after them),
 *    punctuation, numbers, spaces, other scripts. Every character lands in exactly one piece.
 * 2. Syllables joined by tshegs form a chunk. Inside a chunk a Viterbi search picks the cheapest way to
 *    group the syllables into words. A word's cost comes from the dictionary (−log of how often the word
 *    was seen); a syllable that is no word pays a fixed "unknown" cost, so one bad syllable costs one
 *    unknown token and the words around it are still found.
 * 3. A fused particle (འི ས ར འམ འང འོ) is tried on the last syllable of every candidate word.
 * 4. Two to four syllables that are in no list can still be guessed as one word, when each syllable is
 *    often seen in that position of a word (first / middle / last). This finds new compounds and words
 *    with endings such as པ, མཁན, ཅན. A syllable that was never seen takes no part in guessing.
 *
 * The output text is never changed. Only the lookup key is normalised (NFC; tshegs are not part of a key).
 * Time is linear in the length of the text: each syllable starts at most 12 dictionary lookups.
 */
import { isAsciiDigit, isOtherPunctuation, isSpace, isTibetanBlock, isTibetanDigit, isTibetanLetter, isTsheg, lookupForm } from './chars';
import type { ExtraWords, Model, SegmentOptions, Token, TokenKind } from './types';

/** Particles that stand alone as their own syllable. Decided by form only, not by context. */
const PARTICLES = new Set(
  'གི ཀྱི གྱི ཡི འི གིས ཀྱིས གྱིས ཡིས ས སུ ར རུ དུ ཏུ ན ལ ནས ལས དང ཀྱང ཡང འང ནི ཏེ སྟེ གམ ངམ འམ ཅིང ཞིང ཤིང ཅེས ཞེས ཅིག ཞིག ཤིག པས བས གིན གྱིན ཀྱིན'.split(' '),
);

interface Syl {
  /** Offsets of the syllable in the input: letters are [s, le), trailing tshegs are [le, e). */
  s: number;
  le: number;
  e: number;
  /** Lookup form of the letters. */
  core: string;
  /** Length (in UTF-16 units of `core`) of a possible fused particle at the end, or 0. */
  aff: number;
  /** The stem before that particle can carry it as written (see isOpenStem). */
  open: boolean;
}

/** Length of the fused particle a syllable may end in (འི འོ འམ འང = 2, ར ས = 1), or 0. */
function affixLength(core: string): number {
  const n = core.length;
  if (n < 2) return 0;
  const last = core.charCodeAt(n - 1);
  if (last === 0x0f62 || last === 0x0f66) return 1; // ར ས
  if (n >= 3 && core.charCodeAt(n - 2) === 0x0f60) {
    // འ + ི / ོ / མ / ང
    if (last === 0x0f72 || last === 0x0f7c || last === 0x0f58 || last === 0x0f44) return 2;
  }
  return 0;
}

/**
 * Can this stem carry a fused particle as it stands? It must end in a vowel sign or a subjoined letter,
 * or be one bare letter (ང + ས). A stem that ends in a suffix letter cannot (ཟས + ས is not a spelling);
 * for those only the form with its འ put back is tried (མཐ + འི → མཐའ).
 */
function isOpenStem(stem: string): boolean {
  if (stem.length === 1) return true;
  const c = stem.charCodeAt(stem.length - 1);
  return (c >= 0x0f71 && c <= 0x0f84) || (c >= 0x0f8d && c <= 0x0fbc);
}

const MAX_WORD_SYLLABLES = 12;
const DICT = 1;
const GUESS = 2;

/** A chunk longer than this is searched in pieces (a cut can split at most one word). Keeps memory flat. */
const MAX_CHUNK = 4096;

/** Buffers for the search, reused by every call (the search is synchronous). */
const best = new Float64Array(MAX_CHUNK + 1);
const backLen = new Int32Array(MAX_CHUNK + 1);
const backAff = new Uint8Array(MAX_CHUNK + 1);
const backHow = new Uint8Array(MAX_CHUNK + 1);
const eB = new Float64Array(MAX_CHUNK);
const eM = new Float64Array(MAX_CHUNK);
const eE = new Float64Array(MAX_CHUNK);
const eEa = new Float64Array(MAX_CHUNK);

/** Row of a syllable in `emit`: built-in first, then the added words' new syllables. */
function rowOf(syllables: Map<string, number>, extra: ExtraWords | undefined, syl: string): number | undefined {
  const r = syllables.get(syl);
  return r === undefined && extra !== undefined ? extra.syllables.get(syl) : r;
}

/** Cost of a word: the built-in one, or an added word's when that is lower (same rule as `withWords`). */
function costOf(cost: Map<string, number>, extra: ExtraWords | undefined, key: string): number | undefined {
  const c = cost.get(key);
  if (extra === undefined) return c;
  const e = extra.cost.get(key);
  return e !== undefined && (c === undefined || e < c) ? e : c;
}

function segmentChunk(model: Model, text: string, syls: Syl[], split: boolean, out: Token[]): void {
  const n = syls.length;
  const { cost, maxLen, affixCost, unknownCost, syllables, emit, unseenEmit, guessCost, extra } = model;
  const maxGuess = guessCost.length - 1;
  best[0] = 0;
  for (let i = 1; i <= n; i++) best[i] = Infinity;
  if (maxGuess >= 2 && n >= 2) {
    // position costs of every syllable, for guessed words
    for (let i = 0; i < n; i++) {
      const sy = syls[i];
      const row = rowOf(syllables, extra, sy.core);
      if (row === undefined) {
        eB[i] = unseenEmit[0];
        eM[i] = unseenEmit[1];
        eE[i] = unseenEmit[2];
      } else {
        eB[i] = emit[row * 3];
        eM[i] = emit[row * 3 + 1];
        eE[i] = emit[row * 3 + 2];
      }
      eEa[i] = Infinity;
      if (sy.aff > 0) {
        const cut = sy.core.length - sy.aff;
        const stem = sy.core.slice(0, cut);
        let r2 = sy.open ? rowOf(syllables, extra, stem) : undefined;
        if (r2 === undefined) r2 = rowOf(syllables, extra, stem + 'འ');
        if (r2 !== undefined) eEa[i] = emit[r2 * 3 + 2] + (affixCost.get(sy.core.slice(cut)) as number);
      }
    }
  }

  for (let i = 0; i < n; i++) {
    const base = best[i];
    const first = syls[i];
    // a syllable that is no word
    if (base + unknownCost < best[i + 1]) {
      best[i + 1] = base + unknownCost;
      backLen[i + 1] = 1;
      backAff[i + 1] = 0;
      backHow[i + 1] = 0;
    }
    let dictMax = maxLen.get(first.core) ?? 1;
    // added words are looked up only where one of them starts: at this syllable, or (a one-syllable
    // word with a fused particle, ཡིག་ལིའི) at its stem
    let x: ExtraWords | undefined;
    if (extra !== undefined) {
      const extraLen = extra.maxLen.get(first.core);
      if (extraLen !== undefined) {
        x = extra;
        if (extraLen > dictMax) dictMax = extraLen;
      } else if (first.aff > 0) {
        const stem = first.core.slice(0, first.core.length - first.aff);
        if (extra.maxLen.has(stem) || extra.maxLen.has(stem + 'འ')) x = extra;
      }
    }
    const kMax = Math.min(n - i, Math.max(dictMax, maxGuess), MAX_WORD_SYLLABLES);
    let head = ''; // key of the first k-1 syllables, with a tsheg at the end
    let inner = 0; // guessed word: cost of syllable 1 as "first" + syllables 2..k-1 as "middle"
    for (let k = 1; k <= kMax; k++) {
      const li = i + k - 1;
      const last = syls[li];
      const j = i + k;
      const inDict = k <= dictMax;
      let c: number | undefined;
      let blocked = false;
      if (inDict) {
        c = costOf(cost, x, head + last.core);
        if (c !== undefined) {
          if (c === Infinity) blocked = true;
          else if (base + c < best[j]) {
            best[j] = base + c;
            backLen[j] = k;
            backAff[j] = 0;
            backHow[j] = DICT;
          }
        }
      }
      let cs: number | undefined;
      if (last.aff > 0 && inDict) {
        const cut = last.core.length - last.aff;
        const stem = last.core.slice(0, cut);
        if (last.open) cs = costOf(cost, x, head + stem);
        const cs2 = costOf(cost, x, head + stem + 'འ');
        if (cs2 !== undefined && (cs === undefined || cs2 < cs)) cs = cs2;
        if (cs !== undefined) {
          if (cs === Infinity) blocked = true;
          else {
            const v = base + cs + (affixCost.get(last.core.slice(cut)) as number);
            if (v < best[j]) {
              best[j] = v;
              backLen[j] = k;
              backAff[j] = last.aff;
              backHow[j] = DICT;
            }
          }
        }
      }
      if (k === 1) inner = eB[i];
      else if (k <= maxGuess) {
        if (c === undefined && cs === undefined && !blocked) {
          const g = base + guessCost[k] + inner;
          if (g + eE[li] < best[j]) {
            best[j] = g + eE[li];
            backLen[j] = k;
            backAff[j] = 0;
            backHow[j] = GUESS;
          }
          if (g + eEa[li] < best[j]) {
            best[j] = g + eEa[li];
            backLen[j] = k;
            backAff[j] = last.aff;
            backHow[j] = GUESS;
          }
        }
        inner += eM[li];
      }
      head = head + last.core + '་';
    }
  }

  // walk back
  const startOut = out.length;
  for (let j = n; j > 0; ) {
    const k = backLen[j];
    const a = syls[j - k];
    const b = syls[j - 1];
    const how = backHow[j];
    const known = how === DICT;
    let kind: TokenKind = known ? (k === 1 && PARTICLES.has(b.core) ? 'particle' : 'word') : 'unknown';
    if (how === GUESS) {
      // a guessed word made only of syllables we know is a word, just not a dictionary one
      kind = 'word';
      for (let x = j - k; x < j; x++) {
        const sy = syls[x];
        if (rowOf(syllables, extra, sy.core) !== undefined) continue;
        if (x === j - 1 && backAff[j] > 0) continue; // its stem was found when the affix was scored
        kind = 'unknown';
      }
    }
    const aff = backAff[j];
    if (aff > 0) {
      const affStart = Math.max(b.le - aff, b.s + 1);
      if (split) {
        out.push({ text: text.slice(affStart, b.e), start: affStart, end: b.e, kind: 'particle', known: true });
        out.push({ text: text.slice(a.s, affStart), start: a.s, end: affStart, kind, known });
      } else {
        out.push({
          text: text.slice(a.s, b.e),
          start: a.s,
          end: b.e,
          kind,
          known,
          affix: { text: text.slice(affStart, b.le), start: affStart, end: b.le },
        });
      }
    } else {
      out.push({ text: text.slice(a.s, b.e), start: a.s, end: b.e, kind, known });
    }
    j -= k;
  }
  // reverse the part we added
  for (let x = startOut, y = out.length - 1; x < y; x++, y--) {
    const tmp = out[x];
    out[x] = out[y];
    out[y] = tmp;
  }
}

const C = { Letter: 0, Tsheg: 1, Space: 2, Number: 3, Punct: 4, Other: 5 } as const;

function classOf(c: number): number {
  if (isTibetanLetter(c)) return C.Letter;
  if (isTsheg(c)) return C.Tsheg;
  if (isSpace(c)) return C.Space;
  if (isTibetanDigit(c) || isAsciiDigit(c)) return C.Number;
  if (isTibetanBlock(c) || isOtherPunctuation(c)) return C.Punct;
  return C.Other;
}

const KIND: TokenKind[] = ['word', 'punctuation', 'space', 'number', 'punctuation', 'other'];

/** Segment `text` with `model`. Never throws; the tokens always tile the input exactly. */
export function segmentWith(model: Model, text: string, options?: SegmentOptions): Token[] {
  const out: Token[] = [];
  const split = options?.splitAffixes === true;
  const N = text.length;
  const syls: Syl[] = [];
  let i = 0;
  const flush = (): void => {
    if (syls.length === 0) return;
    segmentChunk(model, text, syls, split, out);
    syls.length = 0;
  };
  while (i < N) {
    const c = text.charCodeAt(i);
    const cls = classOf(c);
    if (cls === C.Letter) {
      let j = i + 1;
      while (j < N && isTibetanLetter(text.charCodeAt(j))) j++;
      const le = j;
      while (j < N && isTsheg(text.charCodeAt(j))) j++;
      const core = lookupForm(text.slice(i, le));
      const aff = affixLength(core);
      syls.push({ s: i, le, e: j, core, aff, open: aff > 0 && isOpenStem(core.slice(0, core.length - aff)) });
      if (j === le || syls.length === MAX_CHUNK) flush(); // no tsheg after it: the chunk ends here
      i = j;
      continue;
    }
    flush();
    let j = i + 1;
    if (cls === C.Number) {
      // a run of digits; a . or , between two ASCII digits stays inside (1,000.5)
      while (j < N) {
        const d = text.charCodeAt(j);
        if (isTibetanDigit(d) || isAsciiDigit(d)) j++;
        else if ((d === 0x2e || d === 0x2c) && j + 1 < N && isAsciiDigit(text.charCodeAt(j + 1)) && isAsciiDigit(text.charCodeAt(j - 1))) j += 2;
        else break;
      }
    } else {
      while (j < N && classOf(text.charCodeAt(j)) === cls) j++;
    }
    out.push({ text: text.slice(i, j), start: i, end: j, kind: KIND[cls], known: false });
    i = j;
  }
  flush();
  return out;
}
