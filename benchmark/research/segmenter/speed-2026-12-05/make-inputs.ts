/**
 * Writes the benchmark inputs from the Nanhai TEST split into a work folder OUTSIDE the repository
 * (the corpus text must never be committed).
 *
 *   sentences.txt      every test sentence, one per line (for the identical-output check)
 *   texts-<L>.txt      1,000 snippets of about L characters, L = 50, 200, 1000, 5000, 20000
 *
 * Snippets are cut from the test sentences joined by spaces, at random places (fixed seed), and start and
 * end at syllable boundaries, so a snippet is never longer than L.
 *
 * Run from `backend/`:
 *   node -r ts-node/register/transpile-only ../benchmark/research/segmenter/speed-2026-12-05/make-inputs.ts --nanhai $N --work <dir>
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadSplit } from '../../../../tools/tibetan-segmenter/corpus';

const argv = process.argv.slice(2);
const opt = (n: string): string => {
  const i = argv.indexOf('--' + n);
  if (i < 0) throw new Error(`--${n} is required`);
  return argv[i + 1];
};
const dir = opt('nanhai');
const work = opt('work');
fs.mkdirSync(work, { recursive: true });

const sents = loadSplit(dir, 'test').map((s) => s.text);
if (sents.some((s) => /[\r\n]/.test(s))) throw new Error('a sentence has a line break');
fs.writeFileSync(path.join(work, 'sentences.txt'), sents.join('\n') + '\n');

const all = sents.join(' ');
const isLetter = (c: number): boolean => (c >= 0x0f40 && c <= 0x0fbc) || c === 0x0f00;
const isTsheg = (c: number): boolean => c === 0x0f0b || c === 0x0f0c;

// mulberry32, fixed seed: the same snippets on every run
let seed = 20261205;
const rand = (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const summary: Record<string, unknown> = { testSentences: sents.length, testChars: all.length };
for (const L of [50, 200, 1000, 5000, 20000]) {
  const out: string[] = [];
  let sum = 0;
  while (out.length < 1000) {
    let s = Math.floor(rand() * (all.length - L - 1));
    // start at the first letter of a syllable
    while (s < all.length && !(isLetter(all.charCodeAt(s)) && (s === 0 || !isLetter(all.charCodeAt(s - 1))))) s++;
    let e = Math.min(s + L, all.length);
    // end after a tsheg / shad / space, never between a syllable's letters or inside a run of tshegs
    while (e > s && (isLetter(all.charCodeAt(e - 1)) || (e < all.length && isTsheg(all.charCodeAt(e))))) e--;
    const t = all.slice(s, e).trimEnd();
    if (t.length < L * 0.8) continue;
    out.push(t);
    sum += t.length;
  }
  fs.writeFileSync(path.join(work, `texts-${L}.txt`), out.join('\n') + '\n');
  summary[`meanChars${L}`] = +(sum / out.length).toFixed(1);
}
console.log(JSON.stringify(summary));
