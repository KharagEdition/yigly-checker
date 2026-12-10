#!/usr/bin/env node
// Measures what an OpenRouter model really charges per million input and output tokens,
// on its pinned host, with no prompt caching.
//
//   node benchmark/scripts/price-probe.mjs <model-id> [<model-id> ...]
//   node benchmark/scripts/price-probe.mjs --all          (every OpenRouter model in models.json)
//   node benchmark/scripts/price-probe.mjs --host cohere/fp8 <model-id>   (one other host instead of the pinned one)
//   node benchmark/scripts/price-probe.mjs --cache [--calls 8] <model-id>...   (prompt cache, see below)
//
// Two calls per round, each with a unique prefix so no cache can apply:
//   A: about 550 tokens in, a tiny reply       B: a few tokens in, a long reply
// OpenRouter reports the amount billed (usage.cost), so cost = in x price_in + out x price_out
// gives two equations; solving them gives both prices. Prints one line per model:
//   id | listed in | listed out | measured in | measured out | host
// Compare with models.json; a difference means the price there is wrong (wrong host tier, a
// fallback host, or a changed price). Vendor models (Gemini, OpenAI, Claude) are not probed:
// their cost is computed from models.json because those APIs report tokens, not a bill.
//
// --cache: the app's real Tibetan grammar prompt (system prompt + Tibetan checklist, about 1,450 tokens), sent
// --calls times one after another, each time with a different Tibetan text from data/grammar/bo.jsonl, exactly
// as the app sends a stream of checks. The first call warms the cache; the later ones show the hit rate. For
// each call with cached tokens, the cached price is solved from the bill:
//   cost = (in - cached) x price_in + cached x price_cached + out x price_out
// with price_in and price_out from the uncached probe above (run first, same host). Prints one line per model:
//   id | host | calls | calls with a hit | cached share of input | cached price per 1M | discount vs price_in

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BENCH } from './lib/paths.mjs';
import { readEnv, keyFor } from './lib/env.mjs';
import { callOpenRouter } from './lib/providers.mjs';
import { loadPrompts, buildMessages } from './lib/prompts.mjs';
import { readJsonl } from './lib/jsonl.mjs';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const HOST = opt('--host', null);
const CACHE = flag('--cache');
const CALLS = Number(opt('--calls', 8));
const args = argv.filter((a, i) => !a.startsWith('--') && !['--host', '--calls'].includes(argv[i - 1]));
if (!args.length && !flag('--all')) {
  console.error('usage: price-probe.mjs [--host <tag>] [--cache [--calls N]] <model-id>... | --all');
  process.exit(1);
}
const cfg = JSON.parse(readFileSync(join(BENCH, 'models.json'), 'utf8'));
const ids = flag('--all') ? cfg.models.filter((m) => m.provider === 'openrouter').map((m) => m.id) : args;
/** The model's routing, or one named host with no fallback (--host). */
const routingOf = (m) => (HOST ? { order: [HOST], allow_fallbacks: false } : m.openrouterProvider ?? null);
const key = keyFor(readEnv(), 'openrouter');

const para = 'The committee reviewed the quarterly figures, compared them with last year, noted the changes in staffing and travel costs, and asked each department to send a short written summary before the next meeting. ';
const nonce = () => Math.random().toString(36).slice(2) + Date.now();
const probe = (m, kind) =>
  callOpenRouter({
    key,
    model: m.id,
    system: '',
    user: kind === 'A' ? `[${nonce()}] ${para.repeat(14)}\n\nReply with just the word OK.` : `[${nonce()}] Write about 500 words describing how a river carves a valley over thousands of years.`,
    temperature: 0.1,
    maxOutputTokens: kind === 'A' ? 8 : 700,
    signal: AbortSignal.timeout(120000),
    routing: routingOf(m),
    reasoningEffort: m.reasoningEffort ?? null,
  });

/** Uncached prices on this host: { pin, pout, hosts } per million, or { error }. */
async function measure(m) {
  const A = [];
  const B = [];
  for (let i = 0; i < 2; i++) {
    A.push(await probe(m, 'A'));
    B.push(await probe(m, 'B'));
  }
  const bad = [...A, ...B].find((r) => !r.ok || r.cost_usd == null);
  if (bad) return { error: bad.error ?? 'no cost reported' };
  const avg = (rs, k) => rs.reduce((s, r) => s + (r[k] ?? 0), 0) / rs.length;
  const a = { i: avg(A, 'in_tokens'), o: avg(A, 'out_tokens'), c: avg(A, 'cost_usd') };
  const b = { i: avg(B, 'in_tokens'), o: avg(B, 'out_tokens'), c: avg(B, 'cost_usd') };
  const det = a.i * b.o - b.i * a.o;
  return {
    pin: ((a.c * b.o - b.c * a.o) / det) * 1e6,
    pout: ((b.c * a.i - a.c * b.i) / det) * 1e6,
    a, b, A, B,
    hosts: [...new Set([...A, ...B].map((r) => r.provider_route))].join('+'),
  };
}

if (CACHE) {
  const { prompts } = loadPrompts();
  const texts = readJsonl(join(BENCH, 'data', 'grammar', 'bo.jsonl')).filter((c) => c.input.length > 60).map((c) => c.input);
  console.log('id | host | calls | calls with a hit | cached share of input | price in | price out | cached price per 1M | discount vs price in | billed $ per call (cold -> warm average)');
  for (const id of ids) {
    const m = cfg.models.find((x) => x.id === id);
    if (!m || m.provider !== 'openrouter') { console.log(`${id} | skipped (not an OpenRouter model in models.json)`); continue; }
    const p = await measure(m);
    if (p.error) { console.log(`${id} | FAILED uncached probe: ${p.error}`); continue; }
    const rows = [];
    // Start at a random case so two runs do not send the same texts.
    const start = Math.floor(Math.random() * (texts.length - CALLS));
    for (let i = 0; i < CALLS; i++) {
      const { system, user } = buildMessages(prompts, { task: 'grammar', language: 'bo', input: texts[start + i] });
      rows.push(await callOpenRouter({ key, model: m.id, system, user, temperature: 0.1, maxOutputTokens: 1500, signal: AbortSignal.timeout(120000), routing: routingOf(m), reasoningEffort: m.reasoningEffort ?? null }));
    }
    const ok = rows.filter((r) => r.ok && r.cost_usd != null);
    const hits = ok.filter((r) => r.cached_tokens > 0);
    const inTok = ok.reduce((s, r) => s + r.in_tokens, 0);
    const cachedTok = ok.reduce((s, r) => s + r.cached_tokens, 0);
    // Cached price from every hit together (least squares over one unknown).
    let num = 0, den = 0;
    for (const r of hits) {
      num += (r.cost_usd - ((r.in_tokens - r.cached_tokens) * p.pin + r.out_tokens * p.pout) / 1e6) * r.cached_tokens;
      den += r.cached_tokens * r.cached_tokens;
    }
    const pc = den ? (num / den) * 1e6 : null;
    const warm = ok.slice(1);
    const avgCost = (rs) => rs.reduce((s, r) => s + r.cost_usd, 0) / Math.max(1, rs.length);
    const hosts = [...new Set(rows.map((r) => r.provider_route))].join('+');
    console.log([id, hosts, `${ok.length}/${rows.length}`, hits.length, `${((100 * cachedTok) / Math.max(1, inTok)).toFixed(0)}%`, p.pin.toFixed(4), p.pout.toFixed(4), pc == null ? 'no hits' : pc.toFixed(4), pc == null ? '-' : `${(100 * (1 - pc / p.pin)).toFixed(0)}%`, `${(ok[0]?.cost_usd ?? 0).toFixed(6)} -> ${avgCost(warm).toFixed(6)}`].join(' | '));
    console.log('   per call (in, cached, out, $): ' + rows.map((r) => (r.ok ? `${r.in_tokens}/${r.cached_tokens}/${r.out_tokens}/${(r.cost_usd ?? 0).toFixed(6)}` : `fail:${String(r.error).slice(0, 40)}`)).join('  '));
  }
  process.exit(0);
}

console.log('id | listed in | listed out | measured in | measured out | in tokens | out tokens | cached | reasoning | host');
for (const id of ids) {
  const m = cfg.models.find((x) => x.id === id);
  if (!m || m.provider !== 'openrouter') {
    console.log(`${id} | skipped (not an OpenRouter model in models.json)`);
    continue;
  }
  const A = [];
  const B = [];
  for (let i = 0; i < 2; i++) {
    A.push(await probe(m, 'A'));
    B.push(await probe(m, 'B'));
  }
  const bad = [...A, ...B].find((r) => !r.ok || r.cost_usd == null);
  if (bad) {
    console.log(`${id} | FAILED: ${bad.error ?? 'no cost reported'}`);
    continue;
  }
  const avg = (rs, k) => rs.reduce((s, r) => s + (r[k] ?? 0), 0) / rs.length;
  const a = { i: avg(A, 'in_tokens'), o: avg(A, 'out_tokens'), c: avg(A, 'cost_usd') };
  const b = { i: avg(B, 'in_tokens'), o: avg(B, 'out_tokens'), c: avg(B, 'cost_usd') };
  const det = a.i * b.o - b.i * a.o;
  const pin = ((a.c * b.o - b.c * a.o) / det) * 1e6;
  const pout = ((b.c * a.i - a.c * b.i) / det) * 1e6;
  const hosts = [...new Set([...A, ...B].map((r) => r.provider_route))].join('+');
  console.log([id, m.price.in, m.price.out, pin.toFixed(3), pout.toFixed(3), Math.round(a.i), Math.round(b.o), Math.round(avg(A, 'cached_tokens')), Math.round(avg(B, 'reasoning_tokens')), hosts].join(' | '));
}
