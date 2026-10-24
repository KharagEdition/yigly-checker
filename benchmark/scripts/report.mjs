#!/usr/bin/env node
// Combines automatic scores and judgments into summary.json and report.md.
//
// Three scores per answer (RUBRICS.md §0):
//   auto      the computer's checks (exact fix, facts kept, patterns removed, length, script ...)
//   judge     Claude's reading of the answer against JUDGE_GUIDE.md
//   combined  70% judge + 30% auto
// Format failures score 0 on all three. A wrong-language answer caps all three at 20.
//
//   node benchmark/scripts/report.mjs --run <name> [--judge claude-session]

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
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

const W_JUDGE = 0.7;
const W_AUTO = 0.3;

// Weights inside each score. Criteria absent for a case are left out and the rest re-normalised.
const AUTO_W = {
  grammar: { G1: 25, G2: 20, G3: 15, G6: 10, G7: 10, G4: 85 }, // G4 only exists on clean controls, G1-G3/G7 only on cases with errors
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
const TASK_TITLE = { grammar: 'Grammar', translation: 'Translation', tone: 'Tone', humanize: 'Humanize' };
const NAMES = {
  G1: 'Exact fix', G2: 'Errors found', G3: 'No wrong edits', G4: 'Clean text untouched', G6: 'Language & orthography', G7: 'Minimal edit',
  T3: 'chrF', T4: 'Facts kept', T5: 'Language & script', N3: 'Facts kept', N5: 'Language lock', N6: 'Length fit',
  H2: 'AI phrases removed', H4: 'Facts kept', H6: 'Language lock', H7: 'Length',
  JG1: 'Errors fixed', JG2: 'No harm', JG3: 'Meaning & voice kept', JG4: 'Final text quality',
  JT1: 'Tone match', JT2: 'Meaning & facts', JT3: 'Fluency', JT4: 'Fit for purpose',
  JH1: 'Naturalness', JH2: 'AI patterns removed', JH3: 'Meaning & facts', JH4: 'Voice match', JH5: 'Restraint',
  T1: 'Adequacy', T2: 'Fluency', T6: 'Register',
};

// ---------- load scores ----------
const scoresDir = join(dir, 'scores');
const rows = [];
for (const md of existsSync(scoresDir) ? readdirSync(scoresDir) : []) for (const f of readdirSync(join(scoresDir, md))) rows.push(...readJsonl(join(scoresDir, md, f)));

// ---------- load judgments and map labels back to models ----------
const mapping = existsSync(join(dir, 'judge-queue', 'mapping.json')) ? JSON.parse(readFileSync(join(dir, 'judge-queue', 'mapping.json'), 'utf8')) : {};
const judgeName = val('--judge', 'claude-session');
const jdir = join(dir, 'judgments', judgeName);
const judged = new Map(); // `${model}|${case}` -> { scores, reason }
if (existsSync(jdir)) {
  for (const f of readdirSync(jdir).filter((x) => x.endsWith('.jsonl'))) {
    for (const j of readJsonl(join(jdir, f))) {
      const model = mapping[j.case]?.[j.label];
      if (model) judged.set(`${model}|${j.case}`, j);
    }
  }
}

// ---------- per-answer scores ----------
function weighted(w, scores) {
  let sum = 0;
  let wsum = 0;
  for (const [k, wt] of Object.entries(w)) {
    if (scores[k] === undefined || scores[k] === null) continue;
    sum += wt * scores[k];
    wsum += wt;
  }
  return wsum ? sum / wsum : null;
}
for (const r of rows) {
  const j = judged.get(`${r.model}|${r.case}`);
  r.judge_scores = j?.scores ?? {};
  const cap = r.total_cap ?? 100;
  if (!r.ok) {
    // Format failure: the user would see an error.
    r.auto = 0;
    r.judge = 0;
    r.combined = 0;
    r.judged = true;
    continue;
  }
  const a = weighted(AUTO_W[r.task] ?? {}, r.scores);
  r.auto = a === null ? null : Math.min(a, cap);
  const jt = j ? weighted(JUDGE_W[r.task] ?? {}, j.scores) : null;
  r.judge = jt === null ? null : Math.min(jt, cap);
  r.judged = jt !== null;
  r.combined = r.judged && r.auto !== null ? Math.min(W_JUDGE * jt + W_AUTO * r.auto, cap) : null;
}

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] : null);
const f1 = (v) => (v === null || v === undefined || Number.isNaN(v) ? '–' : Number(v).toFixed(1));
const f2 = (v) => (v === null || v === undefined || !isFinite(v) ? '–' : Number(v).toFixed(2));
const nn = (a) => a.filter((v) => v !== null && v !== undefined);

/** The three scores over a set of rows. Judge and combined only count answers that are judged. */
function triple(rs) {
  return {
    auto: mean(nn(rs.map((r) => r.auto))),
    judge: mean(nn(rs.filter((r) => r.judged).map((r) => r.judge))),
    combined: mean(nn(rs.filter((r) => r.judged).map((r) => r.combined))),
    n: rs.length,
    judged: rs.filter((r) => r.judged).length,
  };
}

const models = [...new Set(rows.map((r) => r.model))];
const tasks = [...new Set(rows.map((r) => r.task))];
const datasets = [...new Set(rows.map((r) => r.dataset))];
const BUCKETS = ['short', 'medium', 'long'];
const summary = { run: RUN, judge: judgeName, generated_at: new Date().toISOString(), weights: { judge: W_JUDGE, auto: W_AUTO }, tasks, models: {} };

/** Mean over tasks of one field: every task counts the same, however many cases it has. */
const overTasks = (byTask, field) => {
  const v = nn(tasks.map((t) => byTask[t]?.[field]));
  return v.length === tasks.length ? mean(v) : null;
};

for (const m of models) {
  const mr = rows.filter((r) => r.model === m);
  const e = { overall: {}, tasks: {}, by_bucket: {}, datasets: {}, speed: {}, cost: {} };
  for (const t of tasks) {
    const tr = mr.filter((r) => r.task === t);
    if (!tr.length) continue;
    const jc = {};
    const ac = {};
    for (const k of Object.keys(JUDGE_W[t] ?? {})) { const v = nn(tr.map((r) => r.judge_scores[k])); if (v.length) jc[k] = mean(v); }
    for (const k of Object.keys(AUTO_W[t] ?? {})) { const v = nn(tr.filter((r) => r.ok).map((r) => r.scores[k])); if (v.length) ac[k] = mean(v); }
    const clean = tr.filter((r) => r.scores.G4 !== undefined);
    const tok = tr.filter((r) => r.ok);
    const tcosts = tr.map((r) => r.cost_usd).filter((c) => typeof c === 'number');
    e.tasks[t] = {
      ...triple(tr),
      failed: tr.filter((r) => !r.ok).length,
      median_ms: median(tok.map((r) => r.ms)),
      p90_ms: pct(tok.map((r) => r.ms), 0.9),
      cost_per_1k_usd: tcosts.length ? (1000 * tcosts.reduce((s, v) => s + v, 0)) / tcosts.length : null,
      criteria_judge: jc,
      criteria_auto: ac,
      ...(clean.length ? { false_positive_rate: 1 - mean(clean.map((r) => r.scores.G4)) / 100 } : {}),
      by_bucket: Object.fromEntries(BUCKETS.map((b) => [b, triple(tr.filter((r) => r.bucket === b))]).filter(([, v]) => v.n)),
      flags: Object.fromEntries([...new Set(tr.flatMap((r) => r.flags))].map((fl) => [fl, tr.filter((r) => r.flags.includes(fl)).length])),
    };
  }
  const T = e.tasks;
  e.overall = {
    combined: overTasks(T, 'combined'),
    judge: overTasks(T, 'judge'),
    auto: overTasks(T, 'auto'),
    judged_cases: mr.filter((r) => r.judged).length,
    pending_cases: mr.filter((r) => !r.judged).length,
    failed: mr.filter((r) => !r.ok).length,
    total_cases: mr.length,
  };
  for (const b of BUCKETS) {
    const bt = Object.fromEntries(tasks.map((t) => [t, T[t]?.by_bucket[b]]));
    if (nn(Object.values(bt)).length) e.by_bucket[b] = { combined: overTasks(bt, 'combined'), judge: overTasks(bt, 'judge'), auto: overTasks(bt, 'auto') };
  }
  for (const ds of datasets) {
    const dr = mr.filter((r) => r.dataset === ds);
    if (dr.length) e.datasets[ds] = { ...triple(dr), failed: dr.filter((r) => !r.ok).length, task: dr[0].task };
  }
  const ok = mr.filter((r) => r.ok);
  e.speed = { median_ms: median(ok.map((r) => r.ms)), p90_ms: pct(ok.map((r) => r.ms), 0.9), first_try_rate: ok.length ? ok.filter((r) => r.attempts === 1).length / ok.length : null };
  const costs = mr.map((r) => r.cost_usd).filter((c) => typeof c === 'number');
  e.cost = { total_usd: costs.reduce((s, v) => s + v, 0), per_1k_requests_usd: costs.length ? (1000 * costs.reduce((s, v) => s + v, 0)) / costs.length : null, n: costs.length };
  // Measured usage, to compare with what the host lists (public-stats.json).
  const num = (k) => ok.map((r) => r[k]).filter((v) => typeof v === 'number');
  const inT = num('in_tokens').reduce((s, v) => s + v, 0);
  const outT = num('out_tokens').reduce((s, v) => s + v, 0);
  const provCost = mr.filter((r) => r.cost_source === 'provider');
  const price = manifest.models.find((x) => x.id === m)?.price;
  e.usage = {
    avg_in_tokens: num('in_tokens').length ? inT / num('in_tokens').length : null,
    avg_out_tokens: num('out_tokens').length ? outT / num('out_tokens').length : null,
    avg_answer_tokens: num('answer_tokens').length ? mean(num('answer_tokens')) : null,
    avg_reasoning_tokens: num('reasoning_tokens').length ? mean(num('reasoning_tokens')) : null,
    reasoning_share: outT ? num('reasoning_tokens').reduce((s, v) => s + v, 0) / outT : null,
    median_out_tokens_per_s: median(num('out_tokens_per_s')),
    billed_vs_list: provCost.length ? provCost.reduce((s, r) => s + r.cost_usd, 0) / Math.max(1e-12, provCost.reduce((s, r) => s + (r.list_price_usd ?? 0), 0)) : null,
    cost_source: provCost.length === mr.filter((r) => r.cost_usd != null).length ? 'provider' : provCost.length ? 'mixed' : 'list_price',
    hosts: Object.fromEntries([...new Set(ok.map((r) => r.provider_route))].map((h) => [h, ok.filter((r) => r.provider_route === h).length])),
  };
  summary.models[m] = e;
}
writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2));

// ---------- report.md ----------
const L = [];
const pendingTotal = Object.values(summary.models).reduce((s, e) => s + e.overall.pending_cases, 0);
L.push(`# Benchmark report — ${RUN}`, '');
L.push(`Generated ${summary.generated_at.slice(0, 16).replace('T', ' ')} · judge: ${judgeName} · prompts: ${Object.entries(manifest.prompt_hashes ?? {}).map(([k, v]) => `${k}@${v}`).join(', ')} · git ${manifest.git_commit ?? '?'}`, '');
L.push('Three scores per answer, all 0–100: **Auto** (the computer\'s checks), **Judge** (Claude reading the answer against JUDGE_GUIDE.md) and **Combined** = 70% Judge + 30% Auto. Failed or unparsable answers score 0 on all three; a wrong-language answer is capped at 20. Rankings use Combined. Overall = the three tasks averaged equally. Scores on unreviewed Tibetan cases are provisional until native review.', '');
if (pendingTotal) L.push(`> **Judging incomplete:** ${pendingTotal.toLocaleString()} answers are not judged yet. Judge and Combined average only the judged answers; Auto covers all.`, '');

const rankKey = (e) => e.overall.combined ?? -1;
const ranked = models.map((m) => ({ m, ...summary.models[m] })).sort((a, b) => rankKey(b) - rankKey(a) || (b.overall.auto ?? 0) - (a.overall.auto ?? 0));
const isProd = (id) => /PRODUCTION/i.test(manifest.models.find((x) => x.id === id)?.note ?? '');
const tag = (id) => `${id}${isProd(id) ? ' **(production)**' : ''}`;

L.push('## Overall (all tasks)', '');
L.push(`| # | Model | Combined | Judge | Auto | ${tasks.map((t) => TASK_TITLE[t]).join(' | ')} | Short | Medium | Long | Failed | Median s | p90 s | $ / 1k req |`, `|---|---|---|---|---|${tasks.map(() => '---').join('|')}|---|---|---|---|---|---|---|`);
ranked.forEach((e, i) => {
  L.push(`| ${i + 1} | ${tag(e.m)} | **${f1(e.overall.combined)}** | ${f1(e.overall.judge)} | ${f1(e.overall.auto)} | ${tasks.map((t) => f1(e.tasks[t]?.combined)).join(' | ')} | ${f1(e.by_bucket.short?.combined)} | ${f1(e.by_bucket.medium?.combined)} | ${f1(e.by_bucket.long?.combined)} | ${e.overall.failed} | ${f1(e.speed.median_ms / 1000)} | ${f1(e.speed.p90_ms / 1000)} | ${f2(e.cost.per_1k_requests_usd)} |`);
});
L.push('');

for (const t of tasks) {
  const tr = models.map((m) => ({ m, d: summary.models[m].tasks[t] })).filter((x) => x.d).sort((a, b) => (b.d.combined ?? -1) - (a.d.combined ?? -1) || (b.d.auto ?? 0) - (a.d.auto ?? 0));
  const jk = Object.keys(JUDGE_W[t]);
  const ak = Object.keys(AUTO_W[t]).filter((k) => tr.some((x) => x.d.criteria_auto[k] !== undefined));
  L.push(`## ${TASK_TITLE[t]}`, '');
  L.push(`| # | Model | Combined | Judge | Auto | Short | Medium | Long | ${jk.map((k) => `${k} ${NAMES[k]}`).join(' | ')} | ${ak.map((k) => `${k} ${NAMES[k]}`).join(' | ')} | Failed |`, `|---|---|---|---|---|---|---|---|${jk.map(() => '---').join('|')}|${ak.map(() => '---').join('|')}|---|`);
  tr.forEach(({ m, d }, i) => {
    L.push(`| ${i + 1} | ${tag(m)} | **${f1(d.combined)}** | ${f1(d.judge)} | ${f1(d.auto)} | ${BUCKETS.map((b) => f1(d.by_bucket[b]?.combined)).join(' | ')} | ${jk.map((k) => (d.criteria_judge[k] === undefined ? 'pending' : f1(d.criteria_judge[k]))).join(' | ')} | ${ak.map((k) => (k === 'G4' ? (d.false_positive_rate === undefined ? '–' : `changed ${(100 * d.false_positive_rate).toFixed(0)}%`) : f1(d.criteria_auto[k]))).join(' | ')} | ${d.failed} |`);
  });
  const flagged = tr.filter(({ d }) => Object.keys(d.flags).length);
  if (flagged.length) L.push('', 'Flags: ' + flagged.map(({ m, d }) => `${m}: ${Object.entries(d.flags).map(([k, v]) => `${k}×${v}`).join(', ')}`).join('; '));
  L.push('');
}

// ---------- listed vs measured ----------
const pub = existsSync(join(dir, 'public-stats.json')) ? JSON.parse(readFileSync(join(dir, 'public-stats.json'), 'utf8')).models : {};
L.push('## Speed and cost: listed vs measured', '');
L.push('Listed = the price the host publishes (OpenRouter: cheapest / median across its hosts; vendors: models.json). Measured = what this run saw. Latency is the full response time (the app does not stream). "Billed ÷ list" > 1 means a request cost more than the list price predicts, e.g. hidden reasoning tokens or a pricier host.', '');
L.push('Tokens are averages per request. Output total = answer + reasoning; both are billed at the output rate.', '');
L.push('| Model | Listed $/1M in · out | Hosts (quant.) | Avg in | Output total | Answer | Reasoning | Median out tok/s | Median s | p90 s | Retried | $ / 1k req | Billed ÷ list | Served by |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const e of ranked) {
  const p = pub[e.m] ?? {};
  const listed = p.price_in_min !== undefined ? `${f2(p.price_in_min)}–${f2(p.price_in_median)} · ${f2(p.price_out_min)}–${f2(p.price_out_median)}` : p.price_in !== undefined ? `${f2(p.price_in)} · ${f2(p.price_out)}` : '–';
  const hosts = p.hosts ? `${p.hosts} (${p.quantizations.filter(Boolean).join(', ')})` : '1 (vendor)';
  const u = e.usage ?? {};
  const served = Object.entries(u.hosts ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([h, n]) => `${h} ${n}`).join(', ');
  L.push(`| ${e.m} | ${listed} | ${hosts} | ${f1(u.avg_in_tokens)} | ${f1(u.avg_out_tokens)} | ${f1(u.avg_answer_tokens)} | ${f1(u.avg_reasoning_tokens)} | ${f1(u.median_out_tokens_per_s)} | ${f1(e.speed.median_ms / 1000)} | ${f1(e.speed.p90_ms / 1000)} | ${e.speed.first_try_rate == null ? '–' : (100 * (1 - e.speed.first_try_rate)).toFixed(0) + '%'} | ${f2(e.cost.per_1k_requests_usd)} (${u.cost_source ?? '?'}) | ${f2(u.billed_vs_list)} | ${served} |`);
}
L.push('');
L.push('## Weakest criterion per model', '');
for (const e of ranked) {
  const all = Object.entries(e.tasks).flatMap(([t, d]) => Object.entries({ ...d.criteria_judge, ...d.criteria_auto }).map(([k, v]) => [`${TASK_TITLE[t]}: ${NAMES[k] ?? k}`, v]));
  if (!all.length) continue;
  const [k, v] = all.sort((a, b) => a[1] - b[1])[0];
  L.push(`- **${e.m}**: ${k} (${f1(v)})`);
}
writeFileSync(join(dir, 'report.md'), L.join('\n') + '\n');
console.log(L.slice(0, 8 + ranked.length).join('\n'));
console.log(`\nwrote ${join(dir, 'report.md')} and summary.json`);
// Charts page (charts.html) from the same summary.
execFileSync(process.execPath, [fileURLToPath(new URL('./charts.mjs', import.meta.url)), '--run', RUN], { stdio: 'inherit' });
