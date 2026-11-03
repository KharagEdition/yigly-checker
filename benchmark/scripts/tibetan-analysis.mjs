#!/usr/bin/env node
// Cost, speed, token and tokenizer analysis for a Tibetan run, joined with the quality scores.
//
//   node benchmark/scripts/tibetan-analysis.mjs --run <name>
//
// Reads outputs/, summary.json (report.mjs) and tibetan-rules-view.json, and writes results/<run>/analysis.json,
// the data behind the Tibetan report page. Tokenizer efficiency is measured, not assumed: for each model, input
// tokens are regressed on the Tibetan input length of the same cases, so the slope is the tokens the model spends
// per Tibetan character and the intercept is the fixed prompt (instructions) it pays on every request.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { runDir, DATA } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';

const args = process.argv.slice(2);
const RUN = args.includes('--run') ? args[args.indexOf('--run') + 1] : null;
if (!RUN) {
  console.error('usage: tibetan-analysis.mjs --run <name>');
  process.exit(1);
}
const dir = runDir(RUN);
const cfg = JSON.parse(readFileSync(join(DATA, '..', 'models.json'), 'utf8')).models;
const summary = existsSync(join(dir, 'summary.json')) ? JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')) : null;
const rules = existsSync(join(dir, 'tibetan-rules-view.json')) ? JSON.parse(readFileSync(join(dir, 'tibetan-rules-view.json'), 'utf8')) : [];
const cases = Object.fromEntries([...readJsonl(join(DATA, 'grammar', 'bo.jsonl')), ...readJsonl(join(DATA, 'translation', 'bo-en.jsonl'))].map((c) => [c.id, c]));
const DATASETS = { 'grammar-bo': 'grammar', 'translation-bo-en': 'translation' };
const TRUNCATED_AT = 4000; // maxOutputTokens is 4096, as in the app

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
  const ssr = sum(points.map(([x, y]) => (y - (my - b * mx) - b * x) ** 2)), sst = sum(points.map(([, y]) => (y - my) ** 2));
  return { perChar: b, fixed: my - b * mx, r2: sst ? 1 - ssr / sst : 1 };
}
const r = (x, d = 2) => (x === null || x === undefined || Number.isNaN(x) ? null : Number(x.toFixed(d)));

const models = [];
for (const m of cfg) {
  const slug = m.id.replace(/\//g, '__');
  const tasks = {};
  for (const [ds, task] of Object.entries(DATASETS)) {
    const f = join(dir, 'outputs', slug, `${ds}.jsonl`);
    if (!existsSync(f)) continue;
    const rows = readJsonl(f);
    const good = rows.filter((x) => x.ok && x.parsed);
    const timed = rows.filter((x) => x.ok).map((x) => x.ms);
    const inChars = sum(rows.map((x) => [...(cases[x.case]?.input ?? '')].length));
    const cost = sum(rows.map((x) => x.cost_usd ?? 0));
    const tokIn = fit(rows.filter((x) => x.in_tokens).map((x) => [[...cases[x.case].input].length, x.in_tokens]));
    // output side: Tibetan text the model wrote (grammar answers are Tibetan; translation answers are English)
    const tokOut = fit(good.filter((x) => x.answer_tokens ?? x.out_tokens).map((x) => [[...(x.parsed.text ?? '')].length, x.answer_tokens ?? x.out_tokens]));
    // Output tokens beyond what the visible answer needs: thinking the provider bills but does not return.
    // Visible tokens are estimated from the answer text: Tibetan characters at this model's measured input rate,
    // other characters (JSON, English) at about 0.3 tokens each.
    const tib = (t) => [...t].filter((ch) => ch >= 'ༀ' && ch <= '࿿').length;
    const visible = sum(rows.filter((x) => x.ok).map((x) => { const t = x.output ?? ''; const b = tib(t); return b * (tokIn?.perChar ?? 1) + ([...t].length - b) * 0.3; }));
    const billedOut = sum(rows.filter((x) => x.ok).map((x) => x.out_tokens ?? 0));
    const q50 = summary?.models?.[m.id]?.tasks?.[task];
    tasks[task] = {
      n: rows.length,
      usable: good.length,
      api_failed: rows.filter((x) => !x.ok).length,
      unusable: rows.filter((x) => x.ok && !x.parsed).length,
      truncated: rows.filter((x) => x.ok && !x.parsed && (x.out_tokens ?? 0) >= TRUNCATED_AT).length,
      median_s: r(q(timed, 0.5) / 1000),
      p90_s: r(q(timed, 0.9) / 1000),
      fastest_s: r(q(timed, 0) / 1000),
      total_min: r(sum(timed) / 60000, 1),
      out_tok_per_s: r(q(rows.filter((x) => x.ok && x.out_tokens_per_s).map((x) => x.out_tokens_per_s), 0.5), 1),
      avg_in_tokens: r(mean(rows.map((x) => x.in_tokens ?? 0)), 0),
      avg_out_tokens: r(mean(rows.map((x) => x.out_tokens ?? 0)), 0),
      avg_reasoning_tokens: r(mean(rows.map((x) => x.reasoning_tokens ?? 0)), 0),
      cached_share: r(sum(rows.map((x) => x.cached_tokens ?? 0)) / Math.max(1, sum(rows.map((x) => x.in_tokens ?? 0))), 3),
      cost_usd: r(cost, 4),
      cost_per_1k_req: r((1000 * cost) / rows.length, 3),
      cost_per_1m_chars: r((1e6 * cost) / inChars, 2),
      input_chars: inChars,
      in_tok_per_char: r(tokIn?.perChar, 3),
      prompt_tokens: r(tokIn?.fixed, 0),
      out_tok_per_char: task === 'grammar' ? r(tokOut?.perChar, 3) : null,
      hidden_share: billedOut ? r(Math.max(0, 1 - visible / billedOut), 3) : null,
      combined: r(q50?.combined, 1),
      judge: r(q50?.judge, 1),
      auto: r(q50?.auto, 1),
      by_bucket: q50?.by_bucket ? Object.fromEntries(Object.entries(q50.by_bucket).map(([k, v]) => [k, r(v.combined, 1)])) : null,
      criteria_judge: q50?.criteria_judge ? Object.fromEntries(Object.entries(q50.criteria_judge).map(([k, v]) => [k, r(v, 1)])) : null,
      criteria_auto: q50?.criteria_auto ? Object.fromEntries(Object.entries(q50.criteria_auto).map(([k, v]) => [k, r(v, 1)])) : null,
    };
  }
  if (!Object.keys(tasks).length) continue;
  const rv = rules.find((x) => x.model === m.id);
  models.push({
    id: m.id,
    provider: m.provider,
    maker: m.maker,
    note: m.note ?? null,
    price_in: m.price?.in ?? null,
    price_out: m.price?.out ?? null,
    billed_by: m.provider === 'openrouter' ? 'provider (per request)' : 'list price',
    tasks,
    rules: rv ? { exact_alone: r(rv.alone.exact, 1), exact_rules: r(rv.withRules.exact, 1), found_alone: r(rv.alone.recall, 1), found_rules: r(rv.withRules.recall, 1), precision_alone: r(rv.alone.precision, 1), precision_rules: r(rv.withRules.precision, 1) } : null,
    cost_usd: r(sum(Object.values(tasks).map((t) => t.cost_usd)), 4),
  });
}

const providers = {};
for (const m of models) {
  const p = (providers[m.provider] ??= { models: 0, requests: 0, cost_usd: 0, in_tokens: 0, out_tokens: 0 });
  p.models++;
  for (const t of Object.values(m.tasks)) {
    p.requests += t.n;
    p.cost_usd += t.cost_usd;
    p.in_tokens += t.avg_in_tokens * t.n;
    p.out_tokens += t.avg_out_tokens * t.n;
  }
}
for (const p of Object.values(providers)) p.cost_usd = r(p.cost_usd, 2);

const out = { run: RUN, generated_at: new Date().toISOString(), truncated_at: TRUNCATED_AT, providers, models };
writeFileSync(join(dir, 'analysis.json'), JSON.stringify(out, null, 1));
console.log(`wrote ${join(dir, 'analysis.json')}: ${models.length} models; providers ${Object.entries(providers).map(([k, v]) => `${k} $${v.cost_usd}`).join(', ')}`);

// ---- flat files for the report page (one row per model, per provider, per criterion) ----
const ddir = join(dir, 'dashboard');
mkdirSync(ddir, { recursive: true });
const short = (id) => id.replace(/^[^/]+\//, '');
const rows = models.map((m) => {
  const g = m.tasks.grammar ?? {}, t = m.tasks.translation ?? {};
  return {
    model: short(m.id), id: m.id, maker: m.maker, provider: m.provider, production: m.id === 'gemini-2.5-flash-lite',
    price_in: m.price_in, price_out: m.price_out,
    g_combined: g.combined ?? null, g_judge: g.judge ?? null, g_auto: g.auto ?? null,
    g_short: g.by_bucket?.short ?? null, g_medium: g.by_bucket?.medium ?? null, g_long: g.by_bucket?.long ?? null,
    exact_alone: m.rules?.exact_alone ?? null, exact_rules: m.rules?.exact_rules ?? null,
    found_alone: m.rules?.found_alone ?? null, found_rules: m.rules?.found_rules ?? null,
    precision_alone: m.rules?.precision_alone ?? null, precision_rules: m.rules?.precision_rules ?? null,
    t_combined: t.combined ?? null, t_judge: t.judge ?? null, t_auto: t.auto ?? null,
    t_short: t.by_bucket?.short ?? null, t_medium: t.by_bucket?.medium ?? null, t_long: t.by_bucket?.long ?? null,
    g_median_s: g.median_s ?? null, g_p90_s: g.p90_s ?? null, t_median_s: t.median_s ?? null, t_p90_s: t.p90_s ?? null,
    out_tok_per_s: g.out_tok_per_s ?? t.out_tok_per_s ?? null,
    g_cost_1k: g.cost_per_1k_req ?? null, t_cost_1k: t.cost_per_1k_req ?? null, g_cost_1m_chars: g.cost_per_1m_chars ?? null,
    // cost of 1,000 texts that come back fully correct, with the app's rules applied (grammar)
    g_cost_1k_correct: g.cost_per_1k_req && m.rules?.exact_rules ? r(g.cost_per_1k_req / (m.rules.exact_rules / 100), 3) : null,
    cost_usd: m.cost_usd,
    in_tok_per_char: g.in_tok_per_char ?? t.in_tok_per_char ?? null, prompt_tokens: g.prompt_tokens ?? t.prompt_tokens ?? null,
    g_avg_in: g.avg_in_tokens ?? null, g_avg_out: g.avg_out_tokens ?? null, hidden_share: g.hidden_share ?? t.hidden_share ?? null,
    cached_share: g.cached_share ?? t.cached_share ?? null,
    g_n: g.n ?? 0, g_failed: (g.api_failed ?? 0) + (g.unusable ?? 0), g_truncated: g.truncated ?? 0,
    t_n: t.n ?? 0, t_failed: (t.api_failed ?? 0) + (t.unusable ?? 0),
    billed_by: m.billed_by,
  };
});
writeFileSync(join(ddir, 'models.json'), JSON.stringify(rows));
writeFileSync(join(ddir, 'providers.json'), JSON.stringify(Object.entries(providers).map(([provider, p]) => ({ provider, models: p.models, requests: p.requests, in_tokens_m: r(p.in_tokens / 1e6, 2), out_tokens_m: r(p.out_tokens / 1e6, 2), cost_usd: p.cost_usd, billed_by: provider === 'openrouter' ? 'provider, per request' : 'list price x tokens' }))));
const crit = [];
for (const m of models) for (const [task, t] of Object.entries(m.tasks)) for (const [kind, set] of [['judge', t.criteria_judge], ['auto', t.criteria_auto]]) for (const [k, v] of Object.entries(set ?? {})) crit.push({ model: short(m.id), task, kind, criterion: k, score: v });
writeFileSync(join(ddir, 'criteria.json'), JSON.stringify(crit));
console.log(`wrote ${ddir}: models.json, providers.json, criteria.json`);
