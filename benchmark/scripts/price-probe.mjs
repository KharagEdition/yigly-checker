#!/usr/bin/env node
// Measures what an OpenRouter model really charges per million input and output tokens,
// on its pinned host, with no prompt caching.
//
//   node benchmark/scripts/price-probe.mjs <model-id> [<model-id> ...]
//   node benchmark/scripts/price-probe.mjs --all          (every OpenRouter model in models.json)
//
// Two calls per round, each with a unique prefix so no cache can apply:
//   A: about 550 tokens in, a tiny reply       B: a few tokens in, a long reply
// OpenRouter reports the amount billed (usage.cost), so cost = in x price_in + out x price_out
// gives two equations; solving them gives both prices. Prints one line per model:
//   id | listed in | listed out | measured in | measured out | host
// Compare with models.json; a difference means the price there is wrong (wrong host tier, a
// fallback host, or a changed price). Vendor models (Gemini, OpenAI, Claude) are not probed:
// their cost is computed from models.json because those APIs report tokens, not a bill.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BENCH } from './lib/paths.mjs';
import { readEnv, keyFor } from './lib/env.mjs';
import { callOpenRouter } from './lib/providers.mjs';

const args = process.argv.slice(2);
if (!args.length) {
  console.error('usage: price-probe.mjs <model-id>... | --all');
  process.exit(1);
}
const cfg = JSON.parse(readFileSync(join(BENCH, 'models.json'), 'utf8'));
const ids = args.includes('--all') ? cfg.models.filter((m) => m.provider === 'openrouter').map((m) => m.id) : args;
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
    routing: m.openrouterProvider ?? null,
    reasoningEffort: m.reasoningEffort ?? null,
  });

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
