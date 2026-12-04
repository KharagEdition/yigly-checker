/**
 * Reads the dictionary text (data.ts, written by tools/tibetan-segmenter/build-dictionary.ts) into a Model.
 *
 * Format:
 *   line 1  JSON header: { format, step, unknown, guess, affix, unseen }
 *   line 2  words, sorted and front-coded: <shared-prefix length><rest of the word><cost>
 *   line 3  syllables with their three position costs, coded the same way
 * Lengths and costs are one character of ALPHABET each; the word part is Tibetan, so no separator is needed.
 */
import { lookupForm } from './chars';
import type { Model } from './types';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz+-';
const VALUE = new Int8Array(128).fill(-1);
for (let i = 0; i < ALPHABET.length; i++) VALUE[ALPHABET.charCodeAt(i)] = i;

interface Header {
  format: number;
  step: number;
  unknown: number;
  guess: number[];
  affix: Record<string, number>;
  unseen: [number, number, number];
}

/** Calls `each(word, costs…)` for every entry of a front-coded line. `nCosts` cost characters follow each word. */
function readFrontCoded(line: string, nCosts: number, each: (word: string, line: string, costAt: number) => void): void {
  let prev = '';
  let i = 0;
  const n = line.length;
  while (i < n) {
    const shared = VALUE[line.charCodeAt(i++)];
    let j = i;
    while (j < n && line.charCodeAt(j) > 127) j++;
    const word = prev.slice(0, shared) + line.slice(i, j);
    each(word, line, j);
    prev = word;
    i = j + nCosts;
  }
}

function setMaxLen(maxLen: Map<string, number>, word: string): void {
  const t = word.indexOf('་');
  if (t < 0) return;
  let k = 2;
  for (let i = word.indexOf('་', t + 1); i >= 0; i = word.indexOf('་', i + 1)) k++;
  const first = word.slice(0, t);
  if ((maxLen.get(first) ?? 0) < k) maxLen.set(first, k);
}

export function loadModel(data: string): Model {
  const nl1 = data.indexOf('\n');
  const nl2 = data.indexOf('\n', nl1 + 1);
  const h = JSON.parse(data.slice(0, nl1)) as Header;
  if (h.format !== 1) throw new Error(`tibetan segmenter: unknown dictionary format ${h.format}`);
  const cost = new Map<string, number>();
  const maxLen = new Map<string, number>();
  readFrontCoded(data.slice(nl1 + 1, nl2), 1, (word, line, at) => {
    cost.set(word, VALUE[line.charCodeAt(at)] * h.step);
    setMaxLen(maxLen, word);
  });
  const rows: number[] = [];
  const syllables = new Map<string, number>();
  readFrontCoded(data.slice(nl2 + 1), 3, (syl, line, at) => {
    syllables.set(syl, rows.length / 3);
    for (let k = 0; k < 3; k++) rows.push(VALUE[line.charCodeAt(at + k)] * h.step);
  });
  // every syllable of a dictionary word is a known syllable, with the "unseen" costs when it has no row
  for (const word of cost.keys()) addSyllables(word, syllables, rows, h.unseen);
  return {
    cost,
    maxLen,
    unknownCost: h.unknown,
    affixCost: new Map(Object.entries(h.affix)),
    syllables,
    emit: Float32Array.from(rows),
    unseenEmit: h.unseen,
    guessCost: [Infinity, Infinity, ...h.guess],
  };
}

function addSyllables(word: string, syllables: Map<string, number>, rows: number[], unseen: [number, number, number]): void {
  let s = 0;
  for (;;) {
    const e = word.indexOf('་', s);
    const syl = e < 0 ? word.slice(s) : word.slice(s, e);
    if (!syllables.has(syl)) {
      syllables.set(syl, rows.length / 3);
      rows.push(unseen[0], unseen[1], unseen[2]);
    }
    if (e < 0) break;
    s = e + 1;
  }
}

/** Lookup key of a word as a user writes it: tsheg variants → ་, outer tshegs and spaces dropped, NFC. */
export function wordKey(word: string): string {
  // plain loops, no regular expression: the time stays linear for any input
  const parts: string[] = [];
  let from = -1;
  for (let i = 0; i <= word.length; i++) {
    const c = i < word.length ? word.charCodeAt(i) : 0x0f0b;
    const cut = c === 0x0f0b || c === 0x0f0c || c <= 0x20 || c === 0xa0;
    if (cut) {
      if (from >= 0) parts.push(lookupForm(word.slice(from, i)));
      from = -1;
    } else if (from < 0) from = i;
  }
  return parts.join('་');
}

/**
 * A copy of `base` with extra words (a personal dictionary, names, new terms). `cost` is optional:
 * smaller = preferred more strongly; the default makes the word win over guessing but not over a
 * common dictionary word.
 */
export function withWords(base: Model, words: Iterable<string | readonly [string, number]>, defaultCost = 12): Model {
  const cost = new Map(base.cost);
  const maxLen = new Map(base.maxLen);
  const syllables = new Map(base.syllables);
  const rows = Array.from(base.emit);
  for (const entry of words) {
    const key = wordKey(typeof entry === 'string' ? entry : entry[0]);
    if (!key) continue;
    const c = typeof entry === 'string' ? defaultCost : entry[1];
    const old = cost.get(key);
    if (old === undefined || c < old) cost.set(key, c);
    setMaxLen(maxLen, key);
    addSyllables(key, syllables, rows, base.unseenEmit);
  }
  return { ...base, cost, maxLen, syllables, emit: Float32Array.from(rows) };
}
