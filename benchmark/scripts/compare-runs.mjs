#!/usr/bin/env node
// Ranks models from several runs on the SAME cases, so a later run (e.g. a new provider) can be placed
// among the models of an earlier full run without re-running them.
//
//   node benchmark/scripts/compare-runs.mjs --runs tib-2026-10-27,monlam-grammar-2026-11-06 \
//        --dataset grammar-bo [--cases-of melong-2.8] [--min 0.95] [--json out.json]
//
// --cases-of M   score every model only on the cases model M answered (default: all cases)
// --min F        list a model only if it has scores on at least this share of those cases (default 0.95)
//
// Uses the same formulas as report.mjs: automatic and judge scores are weighted criteria (absent
// criteria re-normalised), capped by total_cap; combined = 70% judge + 30% automatic; a failed call
// scores 0 on all three. Model names are normalised (`a__b` and `a/b` are the same model).

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { runDir } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const RUNS = (val('--runs', '') || '').split(',').filter(Boolean);
const DATASET = val('--dataset', 'grammar-bo');
const CASES_OF = val('--cases-of', null);
const MIN = Number(val('--min', '0.95'));
const JSON_OUT = val('--json', null);
if (!RUNS.length) {
  console.error('usage: compare-runs.mjs --runs a,b --dataset grammar-bo [--cases-of model] [--min 0.95] [--json out.json]');
  process.exit(1);
}

const AUTO_W = {
  grammar: { G1: 25, G2: 20, G3: 15, G6: 10, G7: 10, G4: 85 },
  translation: { T3: 15, T4: 10, T5: 10 },
  tone: { N3: 15, N5: 10, N6: 5 },
  humanize: { H2: 20, H4: 10, H6: 5, H7: 5 },
};
const JUDGE_W = {
  grammar: { JG1: 35, JG2: 25, JG3: 20, JG4: 20 },
  translation: { T1: 45, T2: 35, T6: 20 },
  tone: { JT1: 35, JT2: 25, JT3: 20, JT4: 20 },
  humanize: { JH1: 30, JH2: 20, JH3: 25, JH4: 15, JH5: 10 },
};
const weighted = (w, s) => {
  let a = 0;
  let b = 0;
  for (const k in w) if (s?.[k] !== undefined && s[k] !== null) (a += w[k] * s[k]), (b += w[k]);
  return b ? a / b : null;
};
const norm = (m) => m.replace(/__/g, '/');

// rows[model][case] = { auto, judge, combined, cost, ms, run }
const rows = {};
for (const run of RUNS) {
  const dir = runDir(run);
  const mapFile = join(dir, 'judge-queue', 'mapping.json');
  const mapping = existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, 'utf8')) : {};
  const judged = new Map();
  const jf = join(dir, 'judgments', 'claude-session', `${DATASET}.jsonl`);
  if (existsSync(jf)) for (const j of readJsonl(jf)) {
    const m = mapping[j.case]?.[j.label];
    if (m) judged.set(`${norm(m)}|${j.case}`, j.scores);
  }
  const sdir = join(dir, 'scores');
  for (const md of existsSync(sdir) ? readdirSync(sdir) : []) {
    const f = join(sdir, md, `${DATASET}.jsonl`);
    if (!existsSync(f)) continue;
    // Score rows do not carry the call's error text; the raw output rows do.
    const of = join(dir, 'outputs', md, `${DATASET}.jsonl`);
    const errors = new Map(existsSync(of) ? readJsonl(of).filter((o) => !o.ok).map((o) => [o.case, o.error]) : []);
    for (const r of readJsonl(f)) {
      if (!r.ok && r.error === undefined) r.error = errors.get(r.case);
      const m = norm(r.model);
      const cap = r.total_cap ?? 100;
      let e;
      if (!r.ok) {
        // A failed call only counts when the model's run is complete; a call blocked by a provider limit
        // is "not answered yet", not a wrong answer. Keep it out; --min then shows the coverage gap.
        if (/rate limit|allowance|usage units/i.test(r.error ?? '')) continue;
        e = { auto: 0, judge: 0, combined: 0 };
      } else {
        const js = judged.get(`${m}|${r.case}`);
        if (!js) continue;
        const auto = Math.min(weighted(AUTO_W[r.task], r.scores) ?? 0, cap);
        const judge = Math.min(weighted(JUDGE_W[r.task], js), cap);
        e = { auto, judge, combined: Math.min(0.7 * judge + 0.3 * auto, cap) };
      }
      (rows[m] ??= {})[r.case] = { ...e, cost: r.cost_usd ?? null, ms: r.ms ?? null, run, bucket: r.bucket };
    }
  }
}

const allCases = new Set(Object.values(rows).flatMap((c) => Object.keys(c)));
const cases = CASES_OF ? new Set(Object.keys(rows[norm(CASES_OF)] ?? {})) : allCases;
if (CASES_OF && !cases.size) {
  console.error(`no scored cases for ${CASES_OF}`);
  process.exit(1);
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
const out = [];
for (const [m, byCase] of Object.entries(rows)) {
  const rs = [...cases].map((c) => byCase[c]).filter(Boolean);
  if (rs.length < MIN * cases.size) continue;
  const costs = rs.map((r) => r.cost).filter((x) => x !== null);
  out.push({
    model: m,
    run: rs[0].run,
    n: rs.length,
    combined: mean(rs.map((r) => r.combined)),
    judge: mean(rs.map((r) => r.judge)),
    auto: mean(rs.map((r) => r.auto)),
    by_bucket: Object.fromEntries(['short', 'medium', 'long'].map((b) => [b, mean(rs.filter((r) => r.bucket === b).map((r) => r.combined))])),
    cost_per_1k: costs.length ? (1000 * costs.reduce((a, b) => a + b, 0)) / costs.length : null,
    median_s: median(rs.map((r) => r.ms).filter((x) => x !== null)) / 1000,
  });
}
out.sort((a, b) => b.combined - a.combined);
const f1 = (x) => (x === null || x === undefined ? '-' : x.toFixed(1));
const mix = {};
for (const c of cases) for (const byCase of Object.values(rows)) if (byCase[c]) { mix[byCase[c].bucket] = (mix[byCase[c].bucket] ?? 0) + 1; break; }
console.log(`${DATASET}: ${cases.size} cases${CASES_OF ? ` (those ${CASES_OF} answered)` : ''} — short ${mix.short ?? 0} / medium ${mix.medium ?? 0} / long ${mix.long ?? 0}, ${out.length} models\n`);
console.log('| # | Model | Run | Cases | Combined | Judge | Auto | Short | Medium | Long | $ / 1k | Median s |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
out.forEach((o, i) => console.log(`| ${i + 1} | ${o.model} | ${o.run} | ${o.n} | **${f1(o.combined)}** | ${f1(o.judge)} | ${f1(o.auto)} | ${f1(o.by_bucket.short)} | ${f1(o.by_bucket.medium)} | ${f1(o.by_bucket.long)} | ${o.cost_per_1k === null ? '-' : o.cost_per_1k.toFixed(3)} | ${f1(o.median_s)} |`));
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ dataset: DATASET, cases_of: CASES_OF, cases: cases.size, models: out }, null, 1));
