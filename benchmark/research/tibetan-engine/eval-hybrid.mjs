// What do the deterministic rules add on top of the model, and what can they do alone?
import fs from 'node:fs';
import { applyRuleFixes } from './engine.mjs';
import { norm, grammarDetection } from '../../scripts/lib/metrics.mjs';

const gold = Object.fromEntries(fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').trim().split('\n').map(JSON.parse).map((c) => [c.id, c]));
const rows = fs.readFileSync(process.argv[2] || 'results/run1.jsonl', 'utf8').trim().split('\n').map(JSON.parse).filter((r) => (r.format === (process.argv[3] || 'fixed_text')) && r.parsed && r.final != null);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

function score(pairs) { // pairs: [{c, text}]
  let exact = 0; const rec = [], prec = [];
  for (const { c, text } of pairs) {
    exact += norm(text) === norm(c.expected) ? 1 : 0;
    if (c.errors.length) { const d = grammarDetection(c.input, c.expected, c.errors, text); rec.push(d.recall); prec.push(d.precision); }
  }
  return { exact: Math.round(100 * exact / pairs.length), recall: Math.round(100 * avg(rec)), precision: Math.round(100 * avg(prec)) };
}

const ids = [...new Set(rows.map((r) => r.case))];
console.log('RULES ALONE (no model), on the', ids.length, 'test cases:');
console.log('  input unchanged  ', JSON.stringify(score(ids.map((id) => ({ c: gold[id], text: gold[id].input })))));
console.log('  rules on input   ', JSON.stringify(score(ids.map((id) => ({ c: gold[id], text: applyRuleFixes(gold[id].input).text })))));
console.log('\nMODEL, then rules as a safety net:');
console.log('model'.padEnd(34), 'model alone'.padEnd(36), 'model + rules');
const byModel = {};
for (const r of rows) (byModel[r.model] ??= []).push(r);
for (const [m, rs] of Object.entries(byModel)) {
  const a = score(rs.map((r) => ({ c: gold[r.case], text: r.final })));
  const b = score(rs.map((r) => ({ c: gold[r.case], text: applyRuleFixes(r.final).text })));
  console.log(m.padEnd(34), JSON.stringify(a).padEnd(36), JSON.stringify(b));
}
