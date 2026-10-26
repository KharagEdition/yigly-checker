// Live: reviewed cases through the running backend's public endpoint (real model + our engine).
// Usage: node live-check.mjs <reviewed bo.jsonl> [api=http://localhost:3001] [n=30]
import fs from 'node:fs';
import { grammarDetection, norm } from '../../scripts/lib/metrics.mjs';
import { seededShuffle } from '../../scripts/lib/data.mjs';

const [file, api = 'http://localhost:3001', n = '30'] = process.argv.slice(2);
const all = fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
const pool = all.filter((c) => [...c.input].length <= 300 && c.errors.length);
const cases = seededShuffle(pool, 11).slice(0, Number(n));
const rows = [];
for (const c of cases) {
  const t0 = Date.now();
  const res = await fetch(`${api}/v1/try/grammar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: c.input, language: 'auto' }) });
  const json = await res.json();
  if (!json.success) { rows.push({ id: c.id, error: json.error?.code }); console.log(c.id, 'ERROR', json.error?.code, json.error?.message); continue; }
  const d = json.data;
  // what the user ends up with after accepting every suggestion (back to front, like Accept all)
  let applied = c.input;
  for (const x of [...d.corrections].sort((a, b) => b.start - a.start)) applied = applied.slice(0, x.start) + x.replacement + applied.slice(x.end);
  const det = grammarDetection(c.input, c.expected, c.errors, applied);
  const exact = norm(applied) === norm(c.expected);
  rows.push({ id: c.id, exact, recall: det.recall, extra: det.extraEdits, ms: Date.now() - t0, consistent: applied === d.corrected });
  console.log(`\n=== ${c.id}  ${exact ? 'EXACT' : `fixed ${det.fixed}/${det.total}`}  ${Date.now() - t0} ms`);
  console.log('  input   ', c.input);
  console.log('  ground  ', c.expected);
  console.log('  user    ', applied);
  for (const x of d.corrections) console.log(`    [${x.type}] ${x.original} → ${x.replacement}   ${x.explanation}`);
  console.log('  gold    ', c.errors.map((e) => `${e.wrong}→${e.right}`).join(' | '));
}
const ok = rows.filter((r) => !r.error);
const avg = (k) => ok.reduce((s, r) => s + (r[k] ?? 0), 0) / Math.max(1, ok.length);
console.log(`\nSUMMARY  cases ${rows.length}  errors ${rows.length - ok.length}  exact ${ok.filter((r) => r.exact).length}/${ok.length}  errors fixed ${(100 * avg('recall')).toFixed(0)}%  extra edits/case ${avg('extra').toFixed(2)}  corrections reproduce 'corrected' ${ok.filter((r) => r.consistent).length}/${ok.length}  avg ${avg('ms').toFixed(0)} ms`);
