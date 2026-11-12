// Cases where the model's answer was exactly right but the rules changed it.
import fs from 'node:fs';
import { applyRuleFixes, detectParticleErrors } from './engine.mjs';
import { norm } from '../../scripts/lib/metrics.mjs';
const gold = Object.fromEntries(fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').trim().split('\n').map(JSON.parse).map((c) => [c.id, c]));
const rows = fs.readFileSync('results/run1.jsonl', 'utf8').trim().split('\n').map(JSON.parse).filter((r) => r.format === 'fixed_text' && r.parsed && r.final != null);
const tally = {};
let shown = 0;
for (const r of rows) {
  const c = gold[r.case];
  if (norm(r.final) !== norm(c.expected)) continue;
  const after = applyRuleFixes(r.final);
  if (norm(after.text) === norm(c.expected)) continue;
  const issues = detectParticleErrors(r.final);
  for (const i of issues) { const k = i.subtype + ':' + i.found + '→' + i.suggest; tally[k] = (tally[k] || 0) + 1; }
  if (!issues.length) tally['SHAD-RULE'] = (tally['SHAD-RULE'] || 0) + 1;
}
console.log(Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => v + '  ' + k).join('\n'));
