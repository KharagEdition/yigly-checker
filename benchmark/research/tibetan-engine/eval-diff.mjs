// Evaluate syllable diff + classifier against the reviewed data, using `expected` as the model's perfect answer.
import fs from 'node:fs';
import { analyze, setHonorificLexicon, learnHonorifics } from './diff.mjs';

const cs = fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
setHonorificLexicon(learnHonorifics(cs.flatMap((c) => c.errors.filter((e) => e.subtype === 'honorific_mismatch'))));

const isBoundary = (t, i) => i === 0 || i >= t.length || '་།༎ \n'.includes(t[i - 1]) || '་།༎ \n'.includes(t[i]);
let gold = 0, pred = 0, overlap = 0, frag = 0;
const confusion = {};
const withErrors = cs.filter((c) => c.errors.length);
for (const c of withErrors) {
  const corr = analyze(c.input, c.expected);
  gold += c.errors.length; pred += corr.length;
  const g = {}, p = {};
  c.errors.forEach((e) => (g[e.subtype] = (g[e.subtype] || 0) + 1));
  corr.forEach((x) => { p[x.subtype] = (p[x.subtype] || 0) + 1; if (!isBoundary(c.input, x.start) || !isBoundary(c.input, x.end)) frag++; });
  for (const k of new Set([...Object.keys(g), ...Object.keys(p)])) {
    const m = Math.min(g[k] || 0, p[k] || 0);
    overlap += m;
    confusion[k] ??= { gold: 0, pred: 0, ok: 0 };
    confusion[k].gold += g[k] || 0; confusion[k].pred += p[k] || 0; confusion[k].ok += m;
  }
}
console.log({ cases: withErrors.length, goldErrors: gold, predicted: pred, precision: ((100 * overlap) / pred).toFixed(1) + '%', recall: ((100 * overlap) / gold).toFixed(1) + '%', fragmentSpans: frag, fragPct: ((100 * frag) / pred).toFixed(1) + '%' });
console.log('subtype'.padEnd(24), 'gold', 'pred', 'agree');
for (const [k, v] of Object.entries(confusion).sort((a, b) => b[1].gold - a[1].gold)) console.log(k.padEnd(24), String(v.gold).padStart(4), String(v.pred).padStart(4), String(v.ok).padStart(5));
