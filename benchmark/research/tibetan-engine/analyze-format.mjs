// Summarise format-test results: accuracy, tokens, cost, and word-level indexing quality.
// Usage: node analyze-format.mjs [results/run1.jsonl]
import fs from 'node:fs';
import { norm, grammarDetection } from '../../scripts/lib/metrics.mjs';
import { analyze, setHonorificLexicon, learnHonorifics } from './diff.mjs';

const file = process.argv[2] || 'results/run1.jsonl';
const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
const gold = Object.fromEntries(fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').trim().split('\n').map(JSON.parse).map((c) => [c.id, c]));
// lexicon learned ONLY from cases that are not in the test sample (out-of-sample)
const inSample = new Set(rows.map((r) => r.case));
setHonorificLexicon(learnHonorifics(Object.values(gold).filter((c) => !inSample.has(c.id)).flatMap((c) => c.errors.filter((e) => e.subtype === 'honorific_mismatch'))));

const groups = {};
for (const r of rows) (groups[`${r.model}|${r.format}`] ??= []).push(r);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const out = [];
for (const [k, rs] of Object.entries(groups)) {
  const [model, format] = k.split('|');
  const okRows = rs.filter((r) => r.ok);
  const parsed = rs.filter((r) => r.parsed && r.final != null);
  let exact = 0, rec = [], prec = [], ip = 0, ir = 0, gN = 0, pN = 0, ov = 0;
  for (const r of parsed) {
    const c = gold[r.case];
    exact += norm(r.final) === norm(c.expected) ? 1 : 0;
    if (c.errors.length) { const d = grammarDetection(c.input, c.expected, c.errors, r.final); rec.push(d.recall); prec.push(d.precision); }
    // word-level indexing of what the model actually did, judged against the reviewed error list
    const corr = analyze(c.input, r.final);
    const g = {}, p = {};
    c.errors.forEach((e) => (g[e.subtype] = (g[e.subtype] || 0) + 1));
    corr.forEach((x) => (p[x.subtype] = (p[x.subtype] || 0) + 1));
    gN += c.errors.length; pN += corr.length;
    for (const s of new Set([...Object.keys(g), ...Object.keys(p)])) ov += Math.min(g[s] || 0, p[s] || 0);
  }
  const byBucket = {};
  for (const b of ['short', 'medium', 'long']) { const x = rs.filter((r) => r.bucket === b && r.ok); byBucket[b] = x.length ? +avg(x.map((r) => r.out_tokens ?? 0)).toFixed(0) : null; }
  out.push({ model, format, n: rs.length, httpOk: okRows.length, parsedPct: Math.round((100 * parsed.length) / rs.length), exactPct: Math.round((100 * exact) / rs.length), recall: Math.round(100 * avg(rec)), precision: Math.round(100 * avg(prec)), unapplied: rs.reduce((s, r) => s + (r.unapplied || 0), 0), inTok: Math.round(avg(okRows.map((r) => r.in_tokens ?? 0))), outTok: Math.round(avg(okRows.map((r) => r.out_tokens ?? 0))), outByLen: byBucket, usdPer1k: +(1000 * avg(okRows.map((r) => r.cost_usd ?? 0))).toFixed(2), totalUsd: +rs.reduce((s, r) => s + (r.cost_usd ?? 0), 0).toFixed(3), idxPrec: pN ? Math.round((100 * ov) / pN) : null, idxRec: gN ? Math.round((100 * ov) / gN) : null });
}
out.sort((a, b) => a.model.localeCompare(b.model) || a.format.localeCompare(b.format));
const cols = ['model', 'format', 'n', 'parsedPct', 'exactPct', 'recall', 'precision', 'unapplied', 'inTok', 'outTok', 'usdPer1k', 'idxPrec', 'idxRec'];
console.log(cols.join('\t'));
for (const o of out) console.log(cols.map((c) => o[c]).join('\t'));
console.log('\nout tokens by text length (short/medium/long):');
for (const o of out) console.log(o.model.padEnd(34), o.format.padEnd(11), JSON.stringify(o.outByLen));
fs.writeFileSync(file.replace('.jsonl', '.summary.json'), JSON.stringify(out, null, 1));
