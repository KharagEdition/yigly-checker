#!/usr/bin/env node
// How consistent is the judge with itself? Compares the main judging (judge-work/raw)
// with an independent repeat (judge-work/raw-b) on the chunks that were judged twice.
//
//   node benchmark/scripts/judge-agreement.mjs --run <name>
//
// Writes results/<run>/judge-agreement.md and prints it.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { runDir } from './lib/paths.mjs';

const args = process.argv.slice(2);
const RUN = args.includes('--run') ? args[args.indexOf('--run') + 1] : null;
if (!RUN) {
  console.error('usage: judge-agreement.mjs --run <name>');
  process.exit(1);
}
const dir = runDir(RUN);
const chunks = JSON.parse(readFileSync(join(dir, 'judge-work', 'chunks.json'), 'utf8'));
const mapping = JSON.parse(readFileSync(join(dir, 'judge-queue', 'mapping.json'), 'utf8'));
const W = {
  grammar: [35, 25, 20, 20],
  tone: [35, 25, 20, 20],
  humanize: [30, 20, 25, 15, 10],
};

const parse = (file, task) => {
  const m = new Map();
  if (!existsSync(file)) return m;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const x = line.match(/^(\S+)\s+([A-Z])\s+((?:\d{1,3}\s+)+)\|/);
    if (!x) continue;
    const s = x[3].trim().split(/\s+/).map(Number);
    const w = W[task];
    m.set(`${x[1]}|${x[2]}`, { s, total: s.reduce((a, v, i) => a + v * w[i], 0) / w.reduce((a, b) => a + b, 0) });
  }
  return m;
};
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const pearson = (x, y) => {
  const mx = mean(x), my = mean(y);
  let n = 0, dx = 0, dy = 0;
  for (let i = 0; i < x.length; i++) { n += (x[i] - mx) * (y[i] - my); dx += (x[i] - mx) ** 2; dy += (y[i] - my) ** 2; }
  return dx && dy ? n / Math.sqrt(dx * dy) : NaN;
};
const ranks = (a) => { const o = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]); const r = Array(a.length); o.forEach(([, i], k) => (r[i] = k)); return r; };

const L = ['# Judge self-agreement', '', `Run ${RUN}. Each repeated chunk was scored twice by independent judges who never saw each other's scores (same guide, same blind labels).`, ''];
L.push('| Chunk | Answers | Pearson r | Mean abs. difference | Within 5 points | Within 10 points | Model-order agreement (Spearman) | Mean score 1st / 2nd |', '|---|---|---|---|---|---|---|---|');
let any = false;
for (const ch of chunks) {
  const a = parse(join(dir, 'judge-work', 'raw', `${ch.id}.txt`), ch.task);
  const b = parse(join(dir, 'judge-work', 'raw-b', `${ch.id}.txt`), ch.task);
  if (!b.size) continue;
  any = true;
  const keys = [...a.keys()].filter((k) => b.has(k));
  const x = keys.map((k) => a.get(k).total), y = keys.map((k) => b.get(k).total);
  const d = x.map((v, i) => Math.abs(v - y[i]));
  // Model-level: mean score per model in each judging.
  const byModel = new Map();
  keys.forEach((k, i) => { const [c, l] = k.split('|'); const m = mapping[c]?.[l]; if (!m) return; const e = byModel.get(m) ?? { x: [], y: [] }; e.x.push(x[i]); e.y.push(y[i]); byModel.set(m, e); });
  const mx = [...byModel.values()].map((e) => mean(e.x)), my = [...byModel.values()].map((e) => mean(e.y));
  const rx = ranks(mx), ry = ranks(my);
  const spearman = pearson(rx, ry);
  L.push(`| ${ch.id} | ${keys.length} | ${pearson(x, y).toFixed(3)} | ${mean(d).toFixed(1)} | ${(100 * d.filter((v) => v <= 5).length / d.length).toFixed(0)}% | ${(100 * d.filter((v) => v <= 10).length / d.length).toFixed(0)}% | ${spearman.toFixed(3)} | ${mean(x).toFixed(1)} / ${mean(y).toFixed(1)} |`);
}
if (!any) L.push('| (no repeat judgments found) | | | | | | | |');
L.push('', 'Reading it: Pearson r near 1 means the two judges order the answers alike; a small mean difference means they use the scale alike; the Spearman column asks the question that matters for the benchmark: do the two judgings put the models in the same order?', '');
writeFileSync(join(dir, 'judge-agreement.md'), L.join('\n'));
console.log(L.join('\n'));
