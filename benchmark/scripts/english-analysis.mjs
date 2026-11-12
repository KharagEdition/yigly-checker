#!/usr/bin/env node
// Cost, speed, token and cache analysis for an English run, joined with the quality scores.
//
//   node benchmark/scripts/english-analysis.mjs --run <name>
//
// The English counterpart of tibetan-analysis.mjs. Reads outputs/ and summary.json (report.mjs) and writes
// results/<run>/analysis.json plus the flat files behind the English report page (dashboard/*.json).
// Tokens per character are measured per model: input tokens are regressed on the input length of the same
// grammar cases, so the slope is the tokens per English character and the intercept is the fixed prompt.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { runDir, DATA } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';

const args = process.argv.slice(2);
const RUN = args.includes('--run') ? args[args.indexOf('--run') + 1] : null;
if (!RUN) {
  console.error('usage: english-analysis.mjs --run <name>');
  process.exit(1);
}
const dir = runDir(RUN);
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const prices = Object.fromEntries(JSON.parse(readFileSync(join(DATA, '..', 'models.json'), 'utf8')).models.map((m) => [m.id, m.price]));
const summary = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8'));
const TASKS = ['grammar', 'tone', 'humanize'];
const cases = Object.fromEntries(TASKS.flatMap((t) => readJsonl(join(DATA, t, 'en.jsonl'))).map((c) => [c.id, c]));
// The app's English chain (backend/src/config/models.ts) and the model it replaced.
const ROLES = {
  'inclusionai/ling-3.0-flash': 'primary',
  'deepseek/deepseek-v4-flash': 'fallback 1',
  'deepseek/deepseek-v4.1-flash': 'fallback 2',
  'gemini-2.5-flash-lite': 'previous default, last resort',
};

const sorted = (a) => [...a].sort((x, y) => x - y);
const q = (a, p) => (a.length ? sorted(a)[Math.min(a.length - 1, Math.floor(p * a.length))] : null);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sum = (a) => a.reduce((x, y) => x + y, 0);
/** Least squares y = a + b x. */
function fit(points) {
  if (points.length < 10) return null;
  const mx = mean(points.map((p) => p[0])), my = mean(points.map((p) => p[1]));
  const sxx = sum(points.map(([x]) => (x - mx) ** 2)), sxy = sum(points.map(([x, y]) => (x - mx) * (y - my)));
  const b = sxy / sxx;
  return { perChar: b, fixed: my - b * mx };
}
const r = (x, d = 2) => (x === null || x === undefined || Number.isNaN(x) ? null : Number(x.toFixed(d)));
const len = (s) => [...(s ?? '')].length;

const models = [];
for (const m of manifest.models) {
  const slug = m.id.replace(/\//g, '__');
  const s = summary.models[m.id];
  if (!s) continue;
  const all = [];
  const tasks = {};
  for (const task of TASKS) {
    const f = join(dir, 'outputs', slug, `${task}-en.jsonl`);
    if (!existsSync(f)) continue;
    const rows = readJsonl(f);
    all.push(...rows);
    const timed = rows.filter((x) => x.ok).map((x) => x.ms);
    const cost = sum(rows.map((x) => x.cost_usd ?? 0));
    const tokIn = fit(rows.filter((x) => x.in_tokens).map((x) => [len(cases[x.case]?.input), x.in_tokens]));
    const st = s.tasks[task];
    tasks[task] = {
      n: rows.length,
      api_failed: rows.filter((x) => !x.ok).length,
      unusable: rows.filter((x) => x.ok && !x.parsed).length,
      median_s: r(q(timed, 0.5) / 1000),
      p90_s: r(q(timed, 0.9) / 1000),
      cost_usd: r(cost, 4),
      cost_per_1k_req: r((1000 * cost) / rows.length, 4),
      in_tok_per_char: r(tokIn?.perChar, 3),
      prompt_tokens: r(tokIn?.fixed, 0),
      combined: r(st?.combined, 1),
      judge: r(st?.judge, 1),
      auto: r(st?.auto, 1),
      false_positive_rate: st?.false_positive_rate ?? null,
      by_bucket: st?.by_bucket ? Object.fromEntries(Object.entries(st.by_bucket).map(([k, v]) => [k, { combined: r(v.combined, 1), n: v.n }])) : null,
      criteria_judge: st?.criteria_judge ? Object.fromEntries(Object.entries(st.criteria_judge).map(([k, v]) => [k, r(v, 1)])) : null,
      criteria_auto: st?.criteria_auto ? Object.fromEntries(Object.entries(st.criteria_auto).map(([k, v]) => [k, r(v, 1)])) : null,
    };
  }
  const ok = all.filter((x) => x.ok);
  const timed = ok.map((x) => x.ms);
  const cost = sum(all.map((x) => x.cost_usd ?? 0));
  const inChars = sum(all.map((x) => len(cases[x.case]?.input)));
  const g = tasks.grammar;
  // Hidden thinking: billed output beyond the visible answer (answer characters at the measured rate).
  const visible = sum(ok.map((x) => len(x.output) * (g?.in_tok_per_char ?? 0.25)));
  const billedOut = sum(ok.map((x) => x.out_tokens ?? 0));
  // Score by length over the three tasks, weighted by cases.
  const bucket = (b) => {
    const parts = Object.values(tasks).map((t) => t.by_bucket?.[b]).filter(Boolean);
    const n = sum(parts.map((p) => p.n));
    return n ? r(sum(parts.map((p) => p.combined * p.n)) / n, 1) : null;
  };
  models.push({
    id: m.id,
    provider: m.provider,
    maker: m.maker,
    role: ROLES[m.id] ?? null,
    price_in: prices[m.id]?.in ?? null,
    price_out: prices[m.id]?.out ?? null,
    billed_by: m.provider === 'openrouter' ? 'provider (per request)' : 'list price',
    combined: r(s.overall.combined, 1),
    judge: r(s.overall.judge, 1),
    auto: r(s.overall.auto, 1),
    short: bucket('short'),
    medium: bucket('medium'),
    long: bucket('long'),
    n: all.length,
    failed: all.length - ok.filter((x) => x.parsed).length,
    median_s: r(q(timed, 0.5) / 1000),
    p90_s: r(q(timed, 0.9) / 1000),
    fastest_s: r(q(timed, 0) / 1000),
    out_tok_per_s: r(q(ok.filter((x) => x.out_tokens_per_s).map((x) => x.out_tokens_per_s), 0.5), 1),
    avg_in_tokens: r(mean(all.map((x) => x.in_tokens ?? 0)), 0),
    avg_out_tokens: r(mean(all.map((x) => x.out_tokens ?? 0)), 0),
    cached_share: r(sum(all.map((x) => x.cached_tokens ?? 0)) / Math.max(1, sum(all.map((x) => x.in_tokens ?? 0))), 3),
    hidden_share: billedOut ? r(Math.max(0, 1 - visible / billedOut), 3) : null,
    cost_usd: r(cost, 4),
    cost_per_1k_req: r((1000 * cost) / all.length, 4),
    cost_per_1m_chars: r((1e6 * cost) / inChars, 3),
    tasks,
  });
}

const providers = {};
for (const m of models) {
  const p = (providers[m.provider] ??= { models: 0, requests: 0, cost_usd: 0, in_tokens: 0, out_tokens: 0 });
  p.models++;
  p.requests += m.n;
  p.cost_usd += m.cost_usd;
  p.in_tokens += m.avg_in_tokens * m.n;
  p.out_tokens += m.avg_out_tokens * m.n;
}
for (const p of Object.values(providers)) p.cost_usd = r(p.cost_usd, 2);

writeFileSync(join(dir, 'analysis.json'), JSON.stringify({ run: RUN, generated_at: new Date().toISOString(), providers, models }, null, 1));
console.log(`wrote ${join(dir, 'analysis.json')}: ${models.length} models; providers ${Object.entries(providers).map(([k, v]) => `${k} $${v.cost_usd}`).join(', ')}`);

// ---- flat files for the report page (one row per model, per provider, per criterion) ----
const ddir = join(dir, 'dashboard');
mkdirSync(ddir, { recursive: true });
const short = (id) => id.replace(/^[^/]+\//, '');
const rows = models.map((m) => {
  const t = (k) => m.tasks[k] ?? {};
  return {
    model: short(m.id), id: m.id, maker: m.maker, provider: m.provider, role: m.role,
    production: m.id === 'inclusionai/ling-3.0-flash', previous: m.id === 'gemini-2.5-flash-lite',
    price_in: m.price_in, price_out: m.price_out,
    combined: m.combined, judge: m.judge, auto: m.auto,
    grammar: t('grammar').combined ?? null, tone: t('tone').combined ?? null, humanize: t('humanize').combined ?? null,
    grammar_judge: t('grammar').judge ?? null, tone_judge: t('tone').judge ?? null, humanize_judge: t('humanize').judge ?? null,
    grammar_auto: t('grammar').auto ?? null, tone_auto: t('tone').auto ?? null, humanize_auto: t('humanize').auto ?? null,
    short: m.short, medium: m.medium, long: m.long,
    false_positive_pct: t('grammar').false_positive_rate === null || t('grammar').false_positive_rate === undefined ? null : r(100 * t('grammar').false_positive_rate, 1),
    median_s: m.median_s, p90_s: m.p90_s, fastest_s: m.fastest_s, out_tok_per_s: m.out_tok_per_s,
    cost_1k: m.cost_per_1k_req, cost_1m_chars: m.cost_per_1m_chars, cost_usd: m.cost_usd,
    cost_1k_grammar: t('grammar').cost_per_1k_req ?? null, cost_1k_tone: t('tone').cost_per_1k_req ?? null, cost_1k_humanize: t('humanize').cost_per_1k_req ?? null,
    in_tok_per_char: t('grammar').in_tok_per_char ?? null,
    prompt_grammar: t('grammar').prompt_tokens ?? null, prompt_tone: t('tone').prompt_tokens ?? null, prompt_humanize: t('humanize').prompt_tokens ?? null,
    avg_in: m.avg_in_tokens, avg_out: m.avg_out_tokens, cached_share: m.cached_share, hidden_share: m.hidden_share,
    n: m.n, failed: m.failed,
    grammar_failed: (t('grammar').api_failed ?? 0) + (t('grammar').unusable ?? 0),
    tone_failed: (t('tone').api_failed ?? 0) + (t('tone').unusable ?? 0),
    humanize_failed: (t('humanize').api_failed ?? 0) + (t('humanize').unusable ?? 0),
    billed_by: m.billed_by,
  };
});
writeFileSync(join(ddir, 'models.json'), JSON.stringify(rows));
writeFileSync(join(ddir, 'providers.json'), JSON.stringify(Object.entries(providers).map(([provider, p]) => ({ provider, models: p.models, requests: p.requests, in_tokens_m: r(p.in_tokens / 1e6, 2), out_tokens_m: r(p.out_tokens / 1e6, 2), cost_usd: p.cost_usd, billed_by: provider === 'openrouter' ? 'provider, per request' : 'list price x tokens' }))));
const crit = [];
for (const m of models) for (const [task, t] of Object.entries(m.tasks)) for (const [kind, set] of [['judge', t.criteria_judge], ['auto', t.criteria_auto]]) for (const [k, v] of Object.entries(set ?? {})) crit.push({ model: short(m.id), task, kind, criterion: k, score: v });
writeFileSync(join(ddir, 'criteria.json'), JSON.stringify(crit));
console.log(`wrote ${ddir}: models.json, providers.json, criteria.json`);
