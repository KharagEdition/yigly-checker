// Show diff output for cases whose gold subtypes include the given one and that the classifier gets wrong.
import fs from 'node:fs';
import { analyze } from './diff.mjs';

const want = process.argv[2] || 'genitive_allomorph';
const n = Number(process.argv[3] || 6);
const cs = fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
let shown = 0;
for (const c of cs) {
  if (!c.errors.some((e) => e.subtype === want)) continue;
  const corr = analyze(c.input, c.expected);
  const p = corr.filter((x) => x.subtype === want).length, g = c.errors.filter((e) => e.subtype === want).length;
  if (p >= g) continue;
  console.log('---', c.id);
  console.log('IN :', c.input);
  console.log('EXP:', c.expected);
  console.log('GOLD:', c.errors.map((e) => `${e.subtype}:${e.wrong}→${e.right}`).join(' | '));
  console.log('DIFF:', corr.map((x) => `[${x.subtype}] "${x.original}"→"${x.replacement}"`).join(' | '));
  if (++shown >= n) break;
}
