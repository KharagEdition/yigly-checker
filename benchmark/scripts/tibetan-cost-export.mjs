#!/usr/bin/env node
// Tibetan cost study: turns the saved answers of a four-way run into whole pipelines, each written as one
// "model" of a normal benchmark run, so the usual three-score flow (score.mjs -> judge-prep.mjs -> judges ->
// judge-ingest.mjs -> report.mjs) judges them. Also writes the cost of every pipeline per 1M counted words.
//
//   node benchmark/scripts/tibetan-cost-export.mjs --from <four-way run> --out <new run> [--only <regex>]
//
// --only keeps the pipelines whose id matches the regular expression (e.g. '^deepseek-v4.1-flash-1017(@v\d+)?/app$').
//
// Pipelines, for every model (and host or prompt variant, see tibetan-four-way.mjs --tag):
//   app          the app today: AI on the user's text, the model veto, the rules, then the AI picks among
//                the remaining options (second call, only when there are options)
//   rules-first  the rules' safe fixes first, then the AI on that text, then the veto and the rules again
//   gate-app     the rules alone when they find nothing (no change, no possible issue): no AI call. Otherwise app.
//   gate-rules-first   the same gate, otherwise rules-first
// and once: rules-only (no AI at all).
//
// No network. Needs the four-way answers (stages ai, pick, rules-ai) in results/<from>/four-way/.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { BENCH, REPO, RESULTS } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const FROM = val('--from', null);
const OUT = val('--out', null);
const ONLY = val('--only', null) ? new RegExp(val('--only')) : null;
if (!FROM || !OUT) {
  console.error('usage: tibetan-cost-export.mjs --from <four-way run> --out <new run>');
  process.exit(1);
}

// Prices per 1M tokens (in, out, cached input), measured on 2026-12-09 with price-probe.mjs (--cache) on the
// host the run used. Where 8 back-to-back probe calls saw no hit, the cached price is solved from this run's
// bills (1,460+ calls; the cache warms under steady traffic).
const PRICES = {
  'deepseek/deepseek-v4.1-flash-1017': { in: 0.098, out: 0.294, cached: 0.0029 }, // DeepInfra fp8 (51% discount)
  'deepseek/deepseek-v4.1-flash-1017.cohere': { in: 0.045, out: 0.27, cached: 0.0025 }, // Cohere fp8
  'deepseek/deepseek-v4.1-flash-1017.sail': { in: 0.02, out: 0.2, cached: 0.001 }, // Sail Research fp4
  'deepseek/deepseek-v4.1-flash': { in: 0.14, out: 0.42, cached: 0.0042 }, // DeepInfra fp8
  'deepseek/deepseek-v4-flash': { in: 0.09, out: 0.18, cached: 0.018 }, // DeepInfra fp8; cached solved from this run's bills
  'tencent/hy3': { in: 0.132, out: 0.528, cached: 0.033 }, // Tencent fp8; cached solved from this run's bills
  'tencent/hy4-flash': { in: 0.07, out: 0.281, cached: 0.003 }, // Tencent fp8; cached solved from this run's bills (14% of calls hit)
  'qwen/qwen3.7-flash': { in: 0.03, out: 0.13, cached: 0.006 }, // Alibaba; cached solved from this run's bills
  'inclusionai/ling-3.0-flash.ant': { in: 0.021, out: 0.063, cached: 0.0042 }, // Ant Digital fp8 (65% discount)
};
const priceOf = (group) => PRICES[group.key] ?? PRICES[group.model] ?? null;

// ---------- the app's rule engine, compiled from backend/src (as tibetan-four-way.mjs) ----------
function loadEngine() {
  const out = mkdtempSync(join(tmpdir(), 'tibetan-engine-'));
  execSync(`npx tsc src/utils/tibetan/engine.ts src/utils/tibetan/model-veto.ts src/utils/tibetan/ai-choice.ts --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`, { cwd: join(REPO, 'backend'), stdio: 'inherit' });
  const req = createRequire(import.meta.url);
  return { ...req(join(out, 'utils', 'tibetan', 'engine.js')), ...req(join(out, 'utils', 'tibetan', 'model-veto.js')), ...req(join(out, 'utils', 'tibetan', 'ai-choice.js')) };
}
const engine = loadEngine();
const rules = (t) => engine.runTibetanRules(t);
const afterModel = (sent, answer) => engine.runTibetanRules(engine.vetoModelEdits(sent, answer).text);
const withPicks = (input, first, choices) => {
  const after = afterModel(input, first);
  const spots = engine.choiceSpots(after.text, after.flags);
  const picked = engine.applyChoices(after.text, spots, choices ?? []);
  if (!picked.applied.length) return after.text;
  return rules(picked.text).text;
};

// ---------- cases: the reviewed Tibetan grammar set ----------
const cases = readJsonl(join(BENCH, 'data', 'grammar', 'bo.jsonl'));
/** Tibetan syllables: pieces between tsheg, shad and spaces that hold a Tibetan letter. */
const syllables = (t) => t.split(/[\s་༌།༎]+/).filter((p) => /[ཀ-ྼ]/.test(p)).length;
const countedWords = (t) => 3 * syllables(t);

// ---------- the saved answers, grouped by model + tag ----------
const fwDir = join(RESULTS, FROM, 'four-way');
const KNOWN = new Set(JSON.parse(readFileSync(join(BENCH, 'models.json'), 'utf8')).models.map((x) => x.id));
const groups = new Map();
for (const f of readdirSync(fwDir).filter((x) => x.endsWith('.jsonl'))) {
  const m = f.match(/^(.+)\.(ai|pick|rules-ai|hint)\.jsonl$/);
  if (!m) continue;
  // <model>.<stage> or <model>.<tag>.<stage>; model ids hold dots too (v4.1), so check the model list.
  const base = m[1].replace(/__/g, '/');
  const cut = base.lastIndexOf('.');
  const tagged = !KNOWN.has(base) && cut > 0 && KNOWN.has(base.slice(0, cut));
  const model = tagged ? base.slice(0, cut) : base;
  const tag = tagged ? base.slice(cut + 1) : null;
  const key = tag ? `${model}.${tag}` : model;
  const stage = m[2];
  const g = groups.get(key) ?? { key, model, tag, stages: {} };
  // Last line per case wins (a resumed run appends; failed rows are kept for the failure count).
  g.stages[stage] = Object.fromEntries(readJsonl(join(fwDir, f)).map((r) => [r.case, r]));
  groups.set(key, g);
}
const shortName = (g) => `${g.model.split('/').pop()}${g.tag ? `@${g.tag}` : ''}`;

// ---------- build the pipelines ----------
const pipelines = new Map(); // id -> { id, note, group, rows: [] }
const add = (id, note, group, row) => {
  if (ONLY && !ONLY.test(id)) return;
  const p = pipelines.get(id) ?? { id, note, group: group?.key ?? null, rows: [] };
  p.rows.push(row);
  pipelines.set(id, p);
};
const sumUsage = (calls) => ({
  in_tokens: calls.reduce((s, r) => s + (r.in_tokens ?? 0), 0),
  cached_tokens: calls.reduce((s, r) => s + (r.cached_tokens ?? 0), 0),
  out_tokens: calls.reduce((s, r) => s + (r.out_tokens ?? 0), 0),
  reasoning_tokens: calls.reduce((s, r) => s + (r.reasoning_tokens ?? 0), 0),
  cost_usd: calls.reduce((s, r) => s + (r.cost_usd ?? 0), 0),
  ms: calls.reduce((s, r) => s + (r.ms ?? 0), 0),
  calls: calls.filter((r) => r.in_tokens).length,
});
const row = (id, c, text, calls, extra = {}) => {
  const u = sumUsage(calls);
  return {
    model: id, case: c.id, task: 'grammar', dataset: 'grammar-bo', ok: text != null,
    output: text == null ? null : JSON.stringify({ fixed_text: text }),
    parsed: text == null ? null : { text },
    parse_error: null, error: text == null ? 'a model call failed' : null, status: null,
    ms: u.ms, attempts: 1, in_tokens: u.in_tokens, out_tokens: u.out_tokens, reasoning_tokens: u.reasoning_tokens,
    answer_tokens: u.out_tokens - u.reasoning_tokens, cached_tokens: u.cached_tokens, cost_usd: u.cost_usd,
    cost_source: 'provider', calls: u.calls, counted_words: countedWords(c.input), ...extra,
  };
};

for (const c of cases) {
  const r0 = rules(c.input);
  const rulesFoundNothing = r0.text === c.input && r0.flags.length === 0;
  add('rules-only', 'the rule engine alone, no AI call', null, row('rules-only', c, r0.text, [], { skipped_ai: true }));
  for (const g of groups.values()) {
    const name = shortName(g);
    const ai = g.stages.ai?.[c.id];
    const pick = g.stages.pick?.[c.id];
    const rai = g.stages['rules-ai']?.[c.id];
    let appText = null;
    if (ai?.ok && pick?.ok) appText = withPicks(c.input, ai.text, pick.choices);
    const appCalls = [ai, pick].filter(Boolean);
    const rfText = rai?.ok ? afterModel(r0.text, rai.text).text : null;
    if (g.stages.ai && g.stages.pick) {
      add(`${name}/app`, `${g.key}: AI, veto, rules, AI picks (the app today)`, g, row(`${name}/app`, c, appText, appCalls));
      add(`${name}/gate-app`, `${g.key}: rules alone when they find nothing, else the app path`, g,
        rulesFoundNothing ? row(`${name}/gate-app`, c, r0.text, [], { skipped_ai: true }) : row(`${name}/gate-app`, c, appText, appCalls));
    }
    if (g.stages['rules-ai']) {
      add(`${name}/rules-first`, `${g.key}: rules, AI on the fixed text, veto, rules`, g, row(`${name}/rules-first`, c, rfText, [rai].filter(Boolean)));
      add(`${name}/gate-rules-first`, `${g.key}: rules alone when they find nothing, else rules-first`, g,
        rulesFoundNothing ? row(`${name}/gate-rules-first`, c, r0.text, [], { skipped_ai: true }) : row(`${name}/gate-rules-first`, c, rfText, [rai].filter(Boolean)));
    }
  }
}

// ---------- write the run ----------
const dir = join(RESULTS, OUT);
mkdirSync(join(dir, 'outputs'), { recursive: true });
let gitCommit = '?';
try { gitCommit = execSync('git rev-parse --short HEAD', { cwd: REPO }).toString().trim(); } catch { /* not a checkout */ }
for (const p of pipelines.values()) {
  const d = join(dir, 'outputs', p.id.replace(/\//g, '__'));
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'grammar-bo.jsonl'), p.rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}
const prev = existsSync(join(dir, 'manifest.json')) ? JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) : null;
writeFileSync(join(dir, 'manifest.json'), JSON.stringify({
  run: OUT,
  started_at: prev?.started_at ?? new Date().toISOString(),
  updated_at: new Date().toISOString(),
  git_commit: gitCommit,
  source: `four-way answers in results/${FROM}/four-way, combined by tibetan-cost-export.mjs`,
  prompt_hashes: {},
  models: [...pipelines.values()].map((p) => ({ id: p.id, provider: 'pipeline', note: p.note, tasks: ['grammar'] })),
  datasets: [{ file: 'data/grammar/bo.jsonl', key: 'grammar-bo', case_ids: cases.map((c) => c.id) }],
}, null, 1));

// ---------- cost per 1M counted words ----------
// Billed = what OpenRouter charged in this run (cache warm most of the time: calls ran back to back).
// "No cache" and "prompt cached" recompute every call from its tokens at the measured prices, with the
// cached tokens billed at the full input price, or every call's prompt-sized prefix billed at the cached price.
const words = cases.reduce((s, c) => s + countedWords(c.input), 0);
const promptTokens = (g) => {
  // The fixed part of a grammar call: the smallest input seen on this model minus its text, estimated as the
  // intercept of input tokens against syllables (least squares over the ai stage).
  const pts = Object.values(g.stages.ai ?? {}).filter((r) => r.ok && r.in_tokens).map((r) => {
    const c = cases.find((x) => x.id === r.case);
    return [syllables(c.input), r.in_tokens, r.out_tokens - (r.reasoning_tokens ?? 0)];
  });
  const n = pts.length;
  if (!n) return null;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  const mo = pts.reduce((s, p) => s + p[2], 0) / n;
  const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const slopeIn = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx;
  const slopeOut = pts.reduce((s, p) => s + (p[0] - mx) * (p[2] - mo), 0) / sxx;
  return { prompt: my - slopeIn * mx, inPerSyllable: slopeIn, outPerSyllable: slopeOut, outFixed: mo - slopeOut * mx };
};
const cost = { run: OUT, from: FROM, counted_words: words, cases: cases.length, avg_syllables: words / 3 / cases.length, prices: PRICES, pipelines: {}, models: {} };
for (const g of groups.values()) cost.models[g.key] = { ...promptTokens(g), price: priceOf(g) };
for (const p of pipelines.values()) {
  const g = p.group ? groups.get(p.group) : null;
  const price = g ? priceOf(g) : null;
  const pt = g ? cost.models[g.key] : null;
  let billed = 0, noCache = 0, cached = 0, calls = 0, skipped = 0, failed = 0, inTok = 0, cachedTok = 0;
  for (const r of p.rows) {
    billed += r.cost_usd ?? 0;
    calls += r.calls ?? 0;
    if (r.skipped_ai) skipped++;
    if (!r.ok) failed++;
    inTok += r.in_tokens ?? 0;
    cachedTok += r.cached_tokens ?? 0;
    if (price) {
      const out = r.out_tokens ?? 0;
      noCache += ((r.in_tokens ?? 0) * price.in + out * price.out) / 1e6;
      const prefix = Math.min(r.in_tokens ?? 0, Math.max(0, (pt?.prompt ?? 0)) * (r.calls ?? 0));
      cached += (((r.in_tokens ?? 0) - prefix) * price.in + prefix * price.cached + out * price.out) / 1e6;
    }
  }
  const per1M = (usd) => +((usd / words) * 1e6).toFixed(3);
  cost.pipelines[p.id] = {
    note: p.note, cases: p.rows.length, failed, ai_calls: calls, skipped_ai: skipped,
    billed_usd: +billed.toFixed(5), cache_share_of_input: inTok ? +(cachedTok / inTok).toFixed(3) : null,
    per_1M_words_billed: per1M(billed),
    per_1M_words_no_cache: price ? per1M(noCache) : null,
    per_1M_words_prompt_cached: price ? per1M(cached) : null,
    per_1k_checks_billed: +((billed / p.rows.length) * 1000).toFixed(4),
  };
}
writeFileSync(join(dir, 'cost.json'), JSON.stringify(cost, null, 1));
const md = [`# Cost of each Tibetan pipeline (${OUT})`, '',
  `${cases.length} reviewed cases, ${words.toLocaleString('en')} counted words (one syllable = 3 words; ${(words / 3 / cases.length).toFixed(1)} syllables per case on average).`,
  'Billed = what OpenRouter charged in this run. "No cache" and "prompt cached" recompute every call from its tokens at the prices measured on 2026-12-09.', '',
  '| Pipeline | AI calls | Skipped AI | Failed | Cache share of input | $ per 1,000 checks (billed) | $ per 1M words billed | no cache | prompt cached |',
  '|---|---|---|---|---|---|---|---|---|',
  ...Object.entries(cost.pipelines).map(([id, x]) => `| ${id} | ${x.ai_calls} | ${x.skipped_ai} | ${x.failed} | ${x.cache_share_of_input == null ? '–' : `${Math.round(100 * x.cache_share_of_input)}%`} | ${x.per_1k_checks_billed} | ${x.per_1M_words_billed} | ${x.per_1M_words_no_cache ?? '–'} | ${x.per_1M_words_prompt_cached ?? '–'} |`),
  '', '## Tokens per call (from the "ai" stage)', '',
  '| Model | Fixed prompt tokens | Input tokens per syllable | Output tokens per syllable | Fixed output tokens |', '|---|---|---|---|---|',
  ...Object.entries(cost.models).map(([k, m]) => `| ${k} | ${m.prompt?.toFixed(0) ?? '–'} | ${m.inPerSyllable?.toFixed(2) ?? '–'} | ${m.outPerSyllable?.toFixed(2) ?? '–'} | ${m.outFixed?.toFixed(0) ?? '–'} |`)];
writeFileSync(join(dir, 'cost.md'), md.join('\n') + '\n');
console.log(md.join('\n'));
console.log(`\nwrote ${pipelines.size} pipelines to results/${OUT}/outputs; next: node benchmark/scripts/score.mjs --run ${OUT}`);
