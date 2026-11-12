#!/usr/bin/env node
// Runs every selected test case against every selected model with a worker
// pool, writing one JSON line per (model, case) as it finishes. Resumable.
// See FLOW.md.
//
//   node benchmark/scripts/run.mjs --run <name> [--workers 32] [--models a,b]
//        [--datasets grammar-bo,translation-en-bo] [--limit N] [--length short|medium|long]
//        [--ids id1,id2] [--reviewed-only] [--retry-failed] [--dry-run]

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { BENCH, runDir } from './lib/paths.mjs';
import { readEnv, keyFor } from './lib/env.mjs';
import { loadDatasets } from './lib/data.mjs';
import { loadPrompts, buildMessages, hyMtMessages } from './lib/prompts.mjs';
import { parseOutput } from './lib/parse.mjs';
import { CALLERS, assertRouting, transient } from './lib/providers.mjs';
import { readJsonl, appendJsonl } from './lib/jsonl.mjs';
import { publicStats } from './lib/public-stats.mjs';

// ---------- args ----------
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const RUN = val('--run', null);
if (!RUN) {
  console.error('usage: run.mjs --run <name> [--workers N] [--models ids] [--datasets keys] [--limit N] [--length b] [--ids ids] [--reviewed-only] [--dry-run]');
  process.exit(1);
}
const WORKERS = Number(val('--workers', 32));
const DRY = flag('--dry-run');
const SEED = Number(val('--seed', 42));
const MAX_ATTEMPTS = 5;

// ---------- config ----------
const cfg = JSON.parse(readFileSync(join(BENCH, 'models.json'), 'utf8'));
const only = val('--models', null)?.split(',');
const models = cfg.models.filter((m) => !only || only.includes(m.id)).map((m) => ({ ...cfg.defaults, ...m }));
if (!models.length) {
  console.error('no models selected');
  process.exit(1);
}
models.forEach(assertRouting);

const env = readEnv();
const keys = {};
for (const m of models) keys[m.provider] ??= DRY ? 'dry' : keyFor(env, m.provider);

const datasets = loadDatasets({
  datasets: val('--datasets', null)?.split(','),
  limit: val('--limit', null) ? Number(val('--limit')) : null,
  length: val('--length', null),
  ids: val('--ids', null) ? new Set(val('--ids').split(',')) : null,
  reviewedOnly: flag('--reviewed-only'),
  seed: SEED,
});
const { prompts, hashes } = loadPrompts();

// ---------- plan ----------
const dir = runDir(RUN);
const outFile = (m, ds) => join(dir, 'outputs', m.id.replace(/\//g, '__'), `${ds.key}.jsonl`);

// --retry-failed: drop rows whose API call failed (rate limits, timeouts, host errors) so they run again.
// Answers that came back but broke the format are kept: those are the model's own result.
const RETRY_FAILED = flag('--retry-failed');
const perModel = [];
for (const m of models) {
  const mj = [];
  for (const ds of datasets) {
    if (m.tasks && !m.tasks.includes(ds.task)) continue;
    let rows = readJsonl(outFile(m, ds));
    if (RETRY_FAILED && !DRY && rows.some((r) => !r.ok)) {
      rows = rows.filter((r) => r.ok);
      writeFileSync(outFile(m, ds), rows.map((r) => JSON.stringify(r) + '\n').join(''));
    }
    const done = new Set(rows.map((r) => r.case));
    for (const c of ds.cases) if (!done.has(c.id)) mj.push({ m, ds, c });
  }
  perModel.push(mj);
}
// Interleave models (round-robin) so every model is in flight at once, not a few at a time.
const jobs = [];
for (let i = 0; perModel.some((mj) => i < mj.length); i++) for (const mj of perModel) if (i < mj.length) jobs.push(mj[i]);
const totalPlanned = models.reduce((n, m) => n + datasets.filter((ds) => !m.tasks || m.tasks.includes(ds.task)).reduce((k, ds) => k + ds.cases.length, 0), 0);

// Rough cost estimate from price lists: prompt ≈ system+user chars/3.5, output ≈ input chars/2.5 (Tibetan is denser).
const estCost = jobs.reduce((s, { m, ds, c }) => {
  const msgs = buildMessages(prompts, c);
  const inTok = ((msgs.system?.length ?? 0) + msgs.user.length) / 3.5;
  const outTok = [...c.input].length / 2.5 + 40;
  return s + (inTok * (m.price?.in ?? 0) + outTok * (m.price?.out ?? 0)) / 1e6;
}, 0);

console.log(`run: ${RUN}`);
console.log(`models: ${models.length}  datasets: ${datasets.length}  cases: ${datasets.reduce((n, d) => n + d.cases.length, 0)}`);
console.log(`jobs: ${jobs.length} to do (${totalPlanned - jobs.length} already done)  workers: ${WORKERS}  est. cost ≈ $${estCost.toFixed(2)}`);
for (const ds of datasets) {
  const b = { short: 0, medium: 0, long: 0 };
  for (const c of ds.cases) b[c._bucket]++;
  console.log(`  ${ds.key.padEnd(18)} ${String(ds.cases.length).padStart(4)} cases  short ${b.short} / medium ${b.medium} / long ${b.long}`);
}
if (DRY) process.exit(0);

// ---------- manifest ----------
mkdirSync(dir, { recursive: true });
const manifestFile = join(dir, 'manifest.json');
const prev = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {};
let gitCommit = null;
try {
  gitCommit = execSync('git rev-parse --short HEAD', { cwd: BENCH }).toString().trim();
} catch {
  /* not a git checkout */
}
const manifest = {
  ...prev,
  run: RUN,
  started_at: prev.started_at ?? new Date().toISOString(),
  updated_at: new Date().toISOString(),
  git_commit: gitCommit,
  prompt_hashes: hashes,
  settings: { workers: WORKERS, seed: SEED, max_attempts: MAX_ATTEMPTS, defaults: cfg.defaults },
  // Later sessions of the same run (resume, --retry-failed, extra models) add to the model list, never replace it.
  models: [
    ...(prev.models ?? []).filter((p) => !models.some((m) => m.id === p.id)),
    ...models.map(({ id, provider, maker, note, maxConcurrent, tasks }) => ({ id, provider, maker, note, maxConcurrent, tasks: tasks ?? 'all' })),
  ],
  // Datasets merge the same way: a retry of one dataset (or --ids/--limit) must not drop the others' cases.
  datasets: [
    ...(prev.datasets ?? []).filter((p) => !datasets.some((d) => d.key === p.key)),
    ...datasets.map((d) => {
      const ids = [...new Set([...((prev.datasets ?? []).find((p) => p.key === d.key)?.case_ids ?? []), ...d.cases.map((c) => c.id)])];
      return { key: d.key, task: d.task, count: ids.length, case_ids: ids };
    }),
  ],
};
writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
// What the hosts publicly list right now (price, hosts, uptime), for the report's listed-vs-measured table.
const statsFile = join(dir, 'public-stats.json');
if (!existsSync(statsFile)) writeFileSync(statsFile, JSON.stringify(await publicStats(models), null, 2));

// ---------- one job ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runJob({ m, ds, c }) {
  const msgs = m.promptStyle === 'hy-mt' ? hyMtMessages(c) : buildMessages(prompts, c);
  let res;
  let attempts = 0;
  for (attempts = 1; attempts <= MAX_ATTEMPTS; attempts++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), m.timeoutMs);
    try {
      res = await CALLERS[m.provider]({ key: keys[m.provider], model: m.id, system: msgs.system, user: msgs.user, temperature: m.temperature, maxOutputTokens: m.maxOutputTokens, signal: ctrl.signal, routing: m.openrouterProvider ?? null, reasoningEffort: m.reasoningEffort ?? null, testCase: c, endpoint: m.endpoint ?? 'chat' });
    } catch (e) {
      res = { ok: false, ms: m.timeoutMs, status: 0, error: e.name === 'AbortError' ? 'timeout' : e.message };
    } finally {
      clearTimeout(timer);
    }
    if (res.ok || !transient(res) || attempts === MAX_ATTEMPTS) break;
    await sleep(2000 * 2 ** (attempts - 1) + Math.random() * 1000);
  }
  const parsed = res.ok ? parseOutput(ds.task, res.text) : null;
  const price = m.price ? ((res.in_tokens ?? 0) * price_in(m) + (res.out_tokens ?? 0) * price_out(m)) / 1e6 : null;
  const row = {
    model: m.id,
    case: c.id,
    task: ds.task,
    dataset: ds.key,
    bucket: c._bucket,
    ok: !!res.ok,
    output: res.ok ? res.text : null,
    parsed: parsed?.ok ? { ...parsed, ok: undefined } : null,
    parse_error: parsed && !parsed.ok ? parsed.error : null,
    error: res.ok ? null : res.error,
    status: res.status ?? null,
    ms: Math.round(res.ms),
    attempts,
    in_tokens: res.in_tokens ?? null,
    out_tokens: res.out_tokens ?? null,
    // out_tokens = total billed output = answer_tokens + reasoning_tokens.
    reasoning_tokens: res.reasoning_tokens ?? null,
    answer_tokens: res.out_tokens == null ? null : res.out_tokens - (res.reasoning_tokens ?? 0),
    cached_tokens: res.cached_tokens ?? null,
    out_tokens_per_s: res.ok && res.out_tokens && res.ms ? +(res.out_tokens / (res.ms / 1000)).toFixed(1) : null,
    cost_usd: res.cost_usd ?? price,
    cost_source: res.cost_usd != null ? 'provider' : price != null ? 'list_price' : null,
    list_price_usd: price,
    provider_route: res.provider_route ?? null,
    finished_at: new Date().toISOString(),
  };
  await appendJsonl(outFile(m, ds), row);
  return row;
}
const price_in = (m) => m.price?.in ?? 0;
const price_out = (m) => m.price?.out ?? 0;

// ---------- pool ----------
const queue = [...jobs];
const inflight = new Map(models.map((m) => [m.id, 0]));
const stats = { done: 0, ok: 0, failed: 0, cost: 0, t0: Date.now() };

async function worker() {
  while (true) {
    // Take the first job whose model is under its concurrency cap.
    const i = queue.findIndex((j) => inflight.get(j.m.id) < j.m.maxConcurrent);
    if (i < 0) {
      if (!queue.length) return;
      await sleep(150);
      continue;
    }
    const [job] = queue.splice(i, 1);
    inflight.set(job.m.id, inflight.get(job.m.id) + 1);
    try {
      const row = await runJob(job);
      stats.done++;
      row.ok && row.parsed ? stats.ok++ : stats.failed++;
      stats.cost += row.cost_usd ?? 0;
    } finally {
      inflight.set(job.m.id, inflight.get(job.m.id) - 1);
    }
    if (stats.done % 25 === 0 || stats.done === jobs.length) {
      const el = (Date.now() - stats.t0) / 1000;
      process.stdout.write(`  ${stats.done}/${jobs.length} done  ok ${stats.ok}  failed ${stats.failed}  $${stats.cost.toFixed(3)}  ${el.toFixed(0)}s  (${(stats.done / el).toFixed(1)}/s)\n`);
    }
  }
}
await Promise.all(Array.from({ length: Math.min(WORKERS, jobs.length) }, worker));

manifest.updated_at = new Date().toISOString();
manifest.totals = { jobs_planned: totalPlanned, jobs_this_session: jobs.length, ok: stats.ok, failed: stats.failed, cost_usd_this_session: +stats.cost.toFixed(4), wall_seconds: Math.round((Date.now() - stats.t0) / 1000) };
writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
console.log(`\nfinished: ${stats.ok} ok, ${stats.failed} failed/unparsable, $${stats.cost.toFixed(3)}; outputs in ${join(dir, 'outputs')}`);
console.log('next: node benchmark/scripts/score.mjs --run ' + RUN);
