#!/usr/bin/env node
// What users actually get for Tibetan grammar: each model's answer, then the app's rule safety net
// (backend/src/utils/tibetan/rule-fixes.ts) applied on top, as grammar.service does.
//
//   node benchmark/scripts/tibetan-rules-view.mjs --run <name>
//
// Writes results/<run>/tibetan-rules-view.md and .json: per model, exact fix, errors fixed and
// precision, for the model alone and with the rules, plus cost per 1,000 requests.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { runDir, DATA } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';
import { norm, grammarDetection } from './lib/metrics.mjs';
import { loadTibetanEngine } from './lib/tibetan-engine.mjs';

const args = process.argv.slice(2);
const RUN = args.includes('--run') ? args[args.indexOf('--run') + 1] : null;
if (!RUN) {
  console.error('usage: tibetan-rules-view.mjs --run <name>');
  process.exit(1);
}
const dir = runDir(RUN);
const engine = loadTibetanEngine();
const cases = Object.fromEntries(readJsonl(join(DATA, 'grammar', 'bo.jsonl')).map((c) => [c.id, c]));
const models = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).models.map((m) => m.id);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

function score(rows, transform) {
  let exact = 0, failed = 0;
  const recall = [], precision = [];
  for (const r of rows) {
    const c = cases[r.case];
    if (!r.ok || !r.parsed) { failed++; continue; } // a failed answer stays a failure: 0 everywhere
    const text = transform(r.parsed.text ?? '');
    if (norm(text) === norm(c.expected)) exact++;
    if (c.errors.length) {
      const d = grammarDetection(c.input, c.expected, c.errors, text);
      recall.push(d.recall);
      precision.push(d.precision);
    }
  }
  const n = rows.length;
  const withErrors = rows.filter((r) => cases[r.case].errors.length).length;
  return {
    exact: (100 * exact) / n,
    // failed answers count as 0 found and 0 precision
    recall: (100 * recall.reduce((a, b) => a + b, 0)) / Math.max(1, withErrors),
    precision: (100 * precision.reduce((a, b) => a + b, 0)) / Math.max(1, withErrors),
    failed,
  };
}

const out = [];
for (const m of models) {
  const f = join(dir, 'outputs', m.replace(/\//g, '__'), 'grammar-bo.jsonl');
  if (!existsSync(f)) continue;
  const rows = readJsonl(f);
  const alone = score(rows, (t) => t);
  const withRules = score(rows, (t) => engine.applyTibetanRuleFixes(t).text);
  out.push({ model: m, n: rows.length, alone, withRules, usdPer1k: 1000 * avg(rows.map((r) => r.cost_usd ?? 0)) });
}
out.sort((a, b) => b.withRules.recall + b.withRules.exact - (a.withRules.recall + a.withRules.exact));

const f1 = (x) => x.toFixed(1);
const L = [
  `# Tibetan grammar: model alone and with the app's rule safety net (${RUN})`,
  '',
  'Exact = the whole answer equals the reviewed key. Found = share of the planted errors fixed. Precision = share of the',
  'model\'s edits that were needed. Failed answers count as 0. "With rules" applies backend/src/utils/tibetan/rule-fixes.ts',
  'to the answer, which is what grammar.service does for Tibetan (TIBETAN_RULES_ENABLED).',
  '',
  '| # | Model | Exact alone | Exact + rules | Found alone | Found + rules | Precision alone | Precision + rules | Failed | $ / 1,000 |',
  '|---|---|---|---|---|---|---|---|---|---|',
  ...out.map((o, i) => `| ${i + 1} | ${o.model} | ${f1(o.alone.exact)} | **${f1(o.withRules.exact)}** | ${f1(o.alone.recall)} | **${f1(o.withRules.recall)}** | ${f1(o.alone.precision)} | ${f1(o.withRules.precision)} | ${o.alone.failed} | ${o.usdPer1k.toFixed(2)} |`),
  '',
];
writeFileSync(join(dir, 'tibetan-rules-view.md'), L.join('\n'));
writeFileSync(join(dir, 'tibetan-rules-view.json'), JSON.stringify(out, null, 1));
console.log(L.join('\n'));
