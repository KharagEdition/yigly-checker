#!/usr/bin/env node
// Combines automatic scores and judgments into summary.json and report.md.
//
//   node benchmark/scripts/report.mjs --run <name> [--judge claude-session]

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { runDir } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const RUN = val('--run', null);
if (!RUN) {
  console.error('usage: report.mjs --run <name> [--judge name]');
  process.exit(1);
}
const dir = runDir(RUN);
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

// Weights per task (RUBRICS.md). G4/FPR is reported separately.
const WEIGHTS = {
  grammar: { G1: 25, G2: 20, G3: 15, G5: 15, G6: 10, G7: 10, G8: 5 },
  translation: { T1: 30, T2: 25, T3: 15, T4: 10, T5: 10, T6: 10 },
  tone: { N1: 30, N2: 25, N3: 15, N4: 15, N5: 10, N6: 5 },
  humanize: { H1: 25, H2: 20, H3: 20, H4: 10, H5: 15, H6: 5, H7: 5 },
};
const NAMES = {
  G1: 'exact fix', G2: 'error recall', G3: 'error precision', G4: 'clean control untouched', G5: 'meaning preserved', G6: 'language lock & orthography', G7: 'minimal edit', G8: 'explanation',
  T1: 'adequacy', T2: 'fluency', T3: 'chrF', T4: 'preservation', T5: 'language lock & script', T6: 'register & honorifics',
  N1: 'tone match', N2: 'meaning preserved', N3: 'preservation', N4: 'fluency', N5: 'language lock', N6: 'length fit',
  H1: 'naturalness', H2: 'pattern removal', H3: 'meaning & facts', H4: 'preservation', H5: 'voice match', H6: 'language lock', H7: 'length discipline',
};

// ---------- load scores ----------
const scoresDir = join(dir, 'scores');
const rows = [];
for (const md of existsSync(scoresDir) ? readdirSync(scoresDir) : []) for (const f of readdirSync(join(scoresDir, md))) rows.push(...readJsonl(join(scoresDir, md, f)));

// ---------- load judgments and map labels back to models ----------
const mapping = existsSync(join(dir, 'judge-queue', 'mapping.json')) ? JSON.parse(readFileSync(join(dir, 'judge-queue', 'mapping.json'), 'utf8')) : {};
const judgeName = val('--judge', 'claude-session');
const jdir = join(dir, 'judgments', judgeName);
const judged = new Map(); // `${model}|${case}` -> { scores, reasons }
if (existsSync(jdir)) {
  for (const f of readdirSync(jdir).filter((x) => x.endsWith('.jsonl'))) {
    for (const j of readJsonl(join(jdir, f))) {
      const model = mapping[j.case]?.[j.label];
      if (!model) continue;
      judged.set(`${model}|${j.case}`, j);
    }
  }
}
for (const r of rows) {
  const j = judged.get(`${r.model}|${r.case}`);
  if (j) {
    r.scores = { ...r.scores, ...j.scores };
    r.judged = true;
  }
}

// ---------- totals ----------
function total(r) {
  if (!r.ok) return 0;
  const w = { ...WEIGHTS[r.task] };
  if (r.task === 'grammar' && r.scores.G4 !== undefined) return null; // clean control: not in the weighted total
  if (r.task === 'grammar' && r.scores.G8 === undefined) {
    w.G5 += w.G8; // explanation not available: weight goes to meaning
    delete w.G8;
  }
  let sum = 0;
  let wsum = 0;
  let pending = false;
  for (const [k, wt] of Object.entries(w)) {
    if (r.scores[k] === undefined) {
      pending = true;
      continue;
    }
    sum += wt * r.scores[k];
    wsum += wt;
  }
  if (!wsum) return null;
  const t = sum / wsum; // criteria present, re-normalised
  r.pending = pending;
  return Math.min(t, r.total_cap ?? 100);
}
for (const r of rows) r.total = total(r);

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] : null);
const f1 = (v) => (v === null || v === undefined ? '–' : Number(v).toFixed(1));

const models = [...new Set(rows.map((r) => r.model))];
const datasets = [...new Set(rows.map((r) => r.dataset))];
const summary = { run: RUN, judge: judgeName, generated_at: new Date().toISOString(), models: {} };

for (const m of models) {
  const mr = rows.filter((r) => r.model === m);
  const entry = { overall: {}, datasets: {}, by_bucket: {}, speed: {}, cost: {} };
  const scoredRows = mr.filter((r) => r.total !== null);
  entry.overall = {
    quality: mean(scoredRows.map((r) => r.total)),
    judged_cases: mr.filter((r) => r.judged).length,
    pending_cases: mr.filter((r) => r.ok && !r.judged).length,
    failed: mr.filter((r) => !r.ok).length,
    total_cases: mr.length,
  };
  for (const ds of datasets) {
    const dr = mr.filter((r) => r.dataset === ds);
    if (!dr.length) continue;
    const crit = {};
    for (const k of Object.keys(NAMES)) {
      const v = dr.map((r) => r.scores[k]).filter((x) => x !== undefined);
      if (v.length) crit[k] = { mean: mean(v), n: v.length };
    }
    const clean = dr.filter((r) => r.scores.G4 !== undefined);
    entry.datasets[ds] = {
      quality: mean(dr.filter((r) => r.total !== null).map((r) => r.total)),
      criteria: crit,
      ...(clean.length ? { false_positive_rate: 1 - mean(clean.map((r) => r.scores.G4)) / 100 } : {}),
      failed: dr.filter((r) => !r.ok).length,
      n: dr.length,
      flags: Object.fromEntries([...new Set(dr.flatMap((r) => r.flags))].map((fl) => [fl, dr.filter((r) => r.flags.includes(fl)).length])),
    };
  }
  for (const b of ['short', 'medium', 'long']) {
    const br = mr.filter((r) => r.bucket === b && r.total !== null);
    if (br.length) entry.by_bucket[b] = { quality: mean(br.map((r) => r.total)), n: br.length, median_ms: median(mr.filter((r) => r.bucket === b).map((r) => r.ms)) };
  }
  const ok = mr.filter((r) => r.ok);
  entry.speed = { median_ms: median(ok.map((r) => r.ms)), p90_ms: pct(ok.map((r) => r.ms), 0.9), first_try_rate: ok.length ? ok.filter((r) => r.attempts === 1).length / ok.length : null };
  const costs = mr.map((r) => r.cost_usd).filter((c) => typeof c === 'number');
  entry.cost = { total_usd: costs.reduce((s, v) => s + v, 0), per_1k_requests_usd: costs.length ? (1000 * costs.reduce((s, v) => s + v, 0)) / costs.length : null, n: costs.length };
  summary.models[m] = entry;
}
writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2));

// ---------- report.md ----------
const L = [];
L.push(`# Benchmark report — ${RUN}`, '');
L.push(`Generated ${summary.generated_at.slice(0, 16).replace('T', ' ')} · judge: ${judgeName} · prompts: ${Object.entries(manifest.prompt_hashes ?? {}).map(([k, v]) => `${k}@${v}`).join(', ')} · git ${manifest.git_commit ?? '?'}`, '');
L.push('Quality = weighted rubric total (0–100, RUBRICS.md). "pending" = outputs whose judged criteria are not scored yet; their quality uses automatic criteria only and will change after judging. Scores on unreviewed Tibetan cases are provisional until native review.', '');

const ranked = models.map((m) => ({ m, ...summary.models[m] })).sort((a, b) => (b.overall.quality ?? -1) - (a.overall.quality ?? -1));
L.push('## Overall', '', '| # | Model | Quality | Short | Medium | Long | Judged / pending | Failed | Median s | p90 s | $ / 1k req |', '|---|---|---|---|---|---|---|---|---|---|---|');
ranked.forEach((e, i) => {
  const note = manifest.models.find((x) => x.id === e.m)?.note;
  L.push(`| ${i + 1} | ${e.m}${/PRODUCTION/i.test(note ?? '') ? ' **(production)**' : ''} | **${f1(e.overall.quality)}** | ${f1(e.by_bucket.short?.quality)} | ${f1(e.by_bucket.medium?.quality)} | ${f1(e.by_bucket.long?.quality)} | ${e.overall.judged_cases} / ${e.overall.pending_cases} | ${e.overall.failed} | ${f1(e.speed.median_ms / 1000)} | ${f1(e.speed.p90_ms / 1000)} | ${e.cost.per_1k_requests_usd === null ? '–' : e.cost.per_1k_requests_usd.toFixed(2)} |`);
});
L.push('');
for (const ds of datasets) {
  const task = rows.find((r) => r.dataset === ds)?.task;
  const crits = Object.keys(WEIGHTS[task]).concat(task === 'grammar' ? ['G4'] : []);
  L.push(`## ${ds}`, '', `| Model | Quality | ${crits.map((k) => `${k} ${NAMES[k]}`).join(' | ')} | Failed |`, `|---|---|${crits.map(() => '---').join('|')}|---|`);
  const dsRanked = models.map((m) => ({ m, d: summary.models[m].datasets[ds] })).filter((x) => x.d).sort((a, b) => (b.d.quality ?? -1) - (a.d.quality ?? -1));
  for (const { m, d } of dsRanked) {
    const cells = crits.map((k) => (k === 'G4' ? (d.false_positive_rate === undefined ? '–' : `FPR ${(100 * d.false_positive_rate).toFixed(0)}%`) : d.criteria[k] ? f1(d.criteria[k].mean) : 'pending'));
    L.push(`| ${m} | **${f1(d.quality)}** | ${cells.join(' | ')} | ${d.failed} |`);
  }
  const flagged = dsRanked.filter(({ d }) => Object.keys(d.flags).length);
  if (flagged.length) L.push('', 'Flags: ' + flagged.map(({ m, d }) => `${m}: ${Object.entries(d.flags).map(([k, v]) => `${k}×${v}`).join(', ')}`).join('; '));
  L.push('');
}
L.push('## Weakest criterion per model', '');
for (const e of ranked) {
  const all = Object.values(e.datasets).flatMap((d) => Object.entries(d.criteria).map(([k, v]) => [k, v.mean]));
  if (!all.length) continue;
  const [k, v] = all.sort((a, b) => a[1] - b[1])[0];
  L.push(`- **${e.m}**: ${k} ${NAMES[k]} (${f1(v)})`);
}
writeFileSync(join(dir, 'report.md'), L.join('\n') + '\n');
console.log(L.slice(0, 6 + ranked.length).join('\n'));
console.log(`\nwrote ${join(dir, 'report.md')} and summary.json`);
