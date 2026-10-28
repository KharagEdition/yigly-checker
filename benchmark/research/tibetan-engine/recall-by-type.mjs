// Which kinds of mistake are still missed after model + rules? (share of gold errors whose fix is present)
import fs from 'node:fs';
import { applyRuleFixes } from './engine.mjs';

const gold = Object.fromEntries(fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').trim().split('\n').map(JSON.parse).map((c) => [c.id, c]));
const rows = fs.readFileSync(process.argv[2] || 'results/run1.jsonl', 'utf8').trim().split('\n').map(JSON.parse).filter((r) => (r.format === (process.argv[3] || 'fixed_text')) && r.parsed && r.final != null);

// an error is fixed when the output contains `right` with the same few characters of left context
function fixedErrors(c, output) {
  const res = [];
  let work = c.input, shift = 0, prevEnd = 0;
  for (const e of c.errors) {
    const at = e.wrong === '' ? -1 : work.indexOf(e.wrong);
    if (e.wrong !== '' && at < 0) continue;
    const atInput = at - shift;
    const before = c.input.slice(Math.max(prevEnd, atInput - 6), atInput);
    res.push({ subtype: e.subtype, fixed: output.includes(before + e.right) && !(output.includes(before + e.wrong) && !output.includes(before + e.right)) });
    work = work.slice(0, at) + e.right + work.slice(at + e.wrong.length);
    shift += e.right.length - e.wrong.length;
    prevEnd = atInput + e.wrong.length;
  }
  return res;
}

const models = [...new Set(rows.map((r) => r.model))];
const subtypes = {};
const table = {};
for (const m of models) {
  for (const mode of ['model', 'model+rules']) {
    for (const r of rows.filter((x) => x.model === m)) {
      const c = gold[r.case];
      const out = mode === 'model' ? r.final : applyRuleFixes(r.final).text;
      for (const f of fixedErrors(c, out)) {
        const k = `${m}|${mode}`;
        table[k] ??= {};
        table[k][f.subtype] ??= { n: 0, ok: 0 };
        table[k][f.subtype].n++;
        if (f.fixed) table[k][f.subtype].ok++;
        subtypes[f.subtype] = 1;
      }
    }
  }
}
const cols = Object.keys(subtypes);
console.log('model|mode'.padEnd(46), cols.map((c) => c.replace('_allomorph', '').slice(0, 9).padStart(9)).join(' '));
for (const [k, v] of Object.entries(table)) console.log(k.padEnd(46), cols.map((c) => (v[c] ? String(Math.round((100 * v[c].ok) / v[c].n)).padStart(8) + '%' : '        -')).join(' '));
const any = Object.values(table)[0];
console.log('n per type'.padEnd(46), cols.map((c) => String(any[c]?.n ?? 0).padStart(9)).join(' '));
