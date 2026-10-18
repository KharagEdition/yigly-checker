#!/usr/bin/env node
// Model shootout: sends the same benchmark cases to many models and compares
// speed, translation quality (chrF) and Tibetan grammar fixing.
//
//   node benchmark/scripts/model-shootout.mjs [--per-task N] [--models id,id]
//
// Keys are read from backend/.env (OpenRouter_API_KEY, GEMINI_API_KEY).
// Results: benchmark/results/<date>-model-shootout/{raw.jsonl,summary.json,report.md}

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = join(ROOT, '..');

// ---------- config ----------
const args = process.argv.slice(2);
const argVal = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const PER_TASK = Number(argVal('--per-task', '12'));
const TIMEOUT_MS = 90_000;

/** OpenRouter models under test (id, maker, why it's here). */
const OPENROUTER_MODELS = [
  ['qwen/qwen3.8-flash', 'Alibaba', 'fast Qwen'],
  ['qwen/qwen3.7-flash', 'Alibaba', 'cheapest Qwen'],
  ['qwen/qwen3.7-plus', 'Alibaba', 'stronger Qwen'],
  ['deepseek/deepseek-v4.1-flash', 'DeepSeek', 'cheap, fast'],
  ['deepseek/deepseek-v4-pro', 'DeepSeek', 'stronger DeepSeek'],
  ['moonshotai/kimi-k2.6', 'Moonshot', 'Kimi'],
  ['z-ai/glm-5.3-flash', 'Zhipu', 'cheap GLM'],
  ['z-ai/glm-5.2', 'Zhipu', 'stronger GLM'],
  ['minimax/minimax-m3', 'MiniMax', 'MiniMax'],
  ['bytedance-seed/seed-2.0-mini', 'ByteDance', 'cheap Seed'],
  ['bytedance-seed/seed-2-1-turbo', 'ByteDance', 'stronger Seed'],
  ['tencent/hy-mt2-30b-a3b', 'Tencent', 'translation model, lists Tibetan', 'hy-mt'],
  ['tencent/hy-mt2-7b', 'Tencent', 'small translation model', 'hy-mt'],
  ['tencent/hy3', 'Tencent', 'Hunyuan general'],
  ['stepfun/step-3.5-flash', 'StepFun', 'cheap, fast'],
  ['xiaomi/mimo-v2.6-flash', 'Xiaomi', 'cheap, fast'],
  ['anthropic/claude-haiku-5.5', 'Anthropic', 'cheap Claude'],
  ['openai/gpt-5.6-luna', 'OpenAI', 'cheap GPT'],
  ['openai/gpt-oss-120b', 'OpenAI', 'open-weight, fast hosts'],
  ['google/gemma-4-26b-a4b-it', 'Google', 'open-weight Gemma'],
  ['mistralai/mistral-small-2603', 'Mistral', 'cheap Mistral'],
];
/** Baselines called on Google's API directly (Gemini via OpenRouter is blocked for this key). */
const GEMINI_DIRECT = [
  ['gemini-2.5-flash-lite', 'Google', 'CURRENT PRODUCTION MODEL'],
  ['gemini-3.5-flash-lite', 'Google', 'newer Gemini lite'],
];

const onlyModels = argVal('--models', '');
const pick = (list) => (onlyModels ? list.filter(([id]) => onlyModels.split(',').includes(id)) : list);

// ---------- keys ----------
/** Reads backend/.env like dotenv does: when a name appears twice, the LAST value wins. */
function readEnv() {
  const env = {};
  const seen = new Set();
  for (const line of readFileSync(join(REPO, 'backend', '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m) continue;
    if (seen.has(m[1])) console.warn(`warning: ${m[1]} appears more than once in backend/.env; using the last one (as the backend does)`);
    seen.add(m[1]);
    env[m[1]] = m[2].replace(/\s+#.*$/, '').trim().replace(/^["']|["']$/g, '');
  }
  return env;
}
const ENV = readEnv();
const OR_KEY = ENV.OpenRouter_API_KEY || ENV.OPENROUTER_API_KEY;
const GEMINI_KEY = ENV.GEMINI_API_KEY;

// ---------- cases ----------
const load = (f) => readFileSync(join(ROOT, 'data', f), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));

/** A difficulty-balanced sample: ~40% easy, 40% medium, 20% hard. */
function sample(cases, n) {
  const by = (d) => cases.filter((c) => c.difficulty === d);
  const take = (arr, k) => arr.filter((_, i) => i % Math.max(1, Math.floor(arr.length / k)) === 0).slice(0, k);
  const hard = Math.round(n * 0.2);
  const easy = Math.round((n - hard) / 2);
  return [...take(by('easy'), easy), ...take(by('medium'), n - hard - easy), ...take(by('hard'), hard)];
}

const TASKS = [
  {
    key: 'en-bo',
    label: 'Translate EN→BO',
    cases: sample(load('translation/en-bo.jsonl'), PER_TASK),
    system: 'You are a professional translator. Translate the user\'s text from English into Tibetan (བོད་ཡིག). Use correct Tibetan script with tsheg (་) and shad (།). Output only the translation, nothing else.',
    expected: (c) => c.reference,
    targetScript: 'bo',
  },
  {
    key: 'bo-en',
    label: 'Translate BO→EN',
    cases: sample(load('translation/bo-en.jsonl'), PER_TASK),
    system: 'You are a professional translator. Translate the user\'s text from Tibetan into natural English. Output only the translation, nothing else.',
    expected: (c) => c.reference,
    targetScript: 'en',
  },
  {
    key: 'bo-grammar',
    label: 'Fix Tibetan grammar',
    cases: sample(load('grammar/bo.jsonl').filter((c) => c.errors.length > 0), PER_TASK),
    system: 'You are an expert Tibetan proofreader. Correct the spelling, grammar, particle, honorific and punctuation (tsheg/shad) errors in the user\'s Tibetan text. Change nothing else. Output only the corrected text, nothing else.',
    expected: (c) => c.expected,
    targetScript: 'bo',
  },
];

// ---------- metrics ----------
/** chrF (Popović 2015): character n-gram F-score, n = 1..6, beta = 2, whitespace ignored. */
function chrF(hyp, ref, maxN = 6, beta = 2) {
  const h = [...hyp.replace(/\s+/g, '')];
  const r = [...ref.replace(/\s+/g, '')];
  let p = 0;
  let rc = 0;
  let counted = 0;
  for (let n = 1; n <= maxN; n++) {
    const grams = (a) => {
      const m = new Map();
      for (let i = 0; i + n <= a.length; i++) {
        const g = a.slice(i, i + n).join('');
        m.set(g, (m.get(g) || 0) + 1);
      }
      return m;
    };
    const hg = grams(h);
    const rg = grams(r);
    const ht = [...hg.values()].reduce((s, v) => s + v, 0);
    const rt = [...rg.values()].reduce((s, v) => s + v, 0);
    if (ht === 0 || rt === 0) continue;
    let match = 0;
    for (const [g, v] of hg) match += Math.min(v, rg.get(g) || 0);
    p += match / ht;
    rc += match / rt;
    counted++;
  }
  if (!counted) return 0;
  p /= counted;
  rc /= counted;
  if (p + rc === 0) return 0;
  return (100 * (1 + beta ** 2) * p * rc) / (beta ** 2 * p + rc);
}

const TIB = /[ༀ-࿿]/g;
const LAT = /[A-Za-z]/g;
/** Share of letters in the expected script (Tibetan marks such as tsheg/shad count as Tibetan). */
function scriptShare(text, script) {
  const chars = text.replace(/[\s0-9!-/:-@[-`{-~’“”‘…–—]/g, '');
  if (!chars) return 0;
  const n = (chars.match(script === 'bo' ? TIB : LAT) || []).length;
  return n / chars.length;
}

const clean = (s) => (s || '').trim().replace(/^["“]|["”]$/g, '').trim();

// ---------- calls ----------
async function withTimeout(promiseFn) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await promiseFn(ctrl.signal);
  } finally {
    clearTimeout(t);
  }
}

/** Tencent's MT models take a single user turn in their own template (see their model card). */
function hyMtPrompt(taskKey, user) {
  const target = taskKey === 'en-bo' ? 'Tibetan' : 'English';
  return `Translate the following segment into ${target}, without additional explanation.

${user}`;
}

async function callOpenRouter(model, system, user, disableReasoning = true, style = 'chat', taskKey = '') {
  return withTimeout(async (signal) => {
    const body = {
      model,
      messages:
        style === 'hy-mt'
          ? [{ role: 'user', content: hyMtPrompt(taskKey, user) }]
          : [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
      temperature: 0,
      max_tokens: 1500,
      usage: { include: true },
      ...(disableReasoning ? { reasoning: { enabled: false } } : {}),
    };
    const t0 = performance.now();
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal,
      headers: { Authorization: `Bearer ${OR_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'Yigly Checker benchmark' },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    const ms = performance.now() - t0;
    if (!r.ok || j.error) {
      const msg = j.error?.message || `HTTP ${r.status}`;
      // Some models can't turn reasoning off: retry once with defaults.
      if (disableReasoning && /reason/i.test(msg)) return callOpenRouter(model, system, user, false, style, taskKey);
      return { ok: false, ms, error: msg };
    }
    return {
      ok: true,
      ms,
      text: clean(j.choices?.[0]?.message?.content),
      outTokens: j.usage?.completion_tokens ?? null,
      cost: j.usage?.cost ?? null,
      provider: j.provider ?? null,
    };
  });
}

async function callGemini(model, system, user) {
  return withTimeout(async (signal) => {
    const t0 = performance.now();
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_KEY}`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 1500 },
      }),
    });
    const j = await r.json().catch(() => ({}));
    const ms = performance.now() - t0;
    if (!r.ok || j.error) return { ok: false, ms, error: j.error?.message || `HTTP ${r.status}` };
    return {
      ok: true,
      ms,
      text: clean(j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('')),
      outTokens: j.usageMetadata?.candidatesTokenCount ?? null,
      cost: null,
      provider: 'google-direct',
    };
  });
}

// ---------- run ----------
const models = [
  ...pick(GEMINI_DIRECT).map(([id, maker, why]) => ({ id, maker, why, via: 'gemini' })),
  ...pick(OPENROUTER_MODELS).map(([id, maker, why, style = 'chat']) => ({ id, maker, why, via: 'openrouter', style })),
];

const date = new Date().toISOString().slice(0, 10);
const outDir = join(ROOT, 'results', `${date}-model-shootout`);
mkdirSync(outDir, { recursive: true });

const totalCalls = models.length * TASKS.reduce((n, t) => n + t.cases.length, 0);
console.log(`${models.length} models × ${TASKS.map((t) => `${t.cases.length} ${t.key}`).join(' + ')} = ${totalCalls} calls\n`);

const raw = [];
async function runModel(m) {
  // One model's calls run one at a time so its latency isn't skewed by self-contention.
  for (const task of TASKS) {
    // Translation-only models are not scored on grammar.
    if (m.style === 'hy-mt' && task.key === 'bo-grammar') continue;
    for (const c of task.cases) {
      let res;
      // Retry temporary failures (rate limits, provider hiccups); only the final attempt is timed.
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          res =
            m.via === 'gemini'
              ? await callGemini(m.id, task.system, c.input)
              : await callOpenRouter(m.id, task.system, c.input, true, m.style, task.key);
        } catch (e) {
          res = { ok: false, ms: TIMEOUT_MS, error: e.name === 'AbortError' ? 'timeout' : e.message };
        }
        if (res.ok || !/rate limit|provider returned error|overloaded|429|5\d\d|timeout/i.test(res.error)) break;
        await new Promise((r) => setTimeout(r, 4000 * 2 ** attempt));
      }
      const exp = task.expected(c);
      const row = { model: m.id, task: task.key, case: c.id, ...res };
      if (res.ok) {
        row.chrf = +chrF(res.text, exp).toFixed(1);
        row.script = +scriptShare(res.text, task.targetScript).toFixed(2);
        if (task.key === 'bo-grammar') row.exact = res.text === exp;
      }
      raw.push(row);
    }
  }
  process.stdout.write(`done: ${m.id}\n`);
}
await Promise.all(models.map(runModel));
writeFileSync(join(outDir, 'raw.jsonl'), raw.map((r) => JSON.stringify(r)).join('\n') + '\n');

// ---------- summarize ----------
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

const summary = models.map((m) => {
  const rows = raw.filter((r) => r.model === m.id);
  const ok = rows.filter((r) => r.ok);
  const per = {};
  for (const t of TASKS) {
    const tr = ok.filter((r) => r.task === t.key);
    per[t.key] = {
      ok: tr.length,
      of: m.style === 'hy-mt' && t.key === 'bo-grammar' ? 0 : t.cases.length,
      chrf: mean(tr.map((r) => r.chrf)),
      script: mean(tr.map((r) => r.script)),
      medianMs: median(tr.map((r) => r.ms)),
      ...(t.key === 'bo-grammar' ? { exact: tr.filter((r) => r.exact).length } : {}),
    };
  }
  const costs = ok.map((r) => r.cost).filter((c) => typeof c === 'number');
  return {
    model: m.id,
    maker: m.maker,
    why: m.why,
    via: m.via,
    success: `${ok.length}/${rows.length}`,
    errors: [...new Set(rows.filter((r) => !r.ok).map((r) => r.error))].slice(0, 3),
    medianMs: median(ok.map((r) => r.ms)),
    tokPerSec: median(ok.filter((r) => r.outTokens).map((r) => (r.outTokens / r.ms) * 1000)),
    costUsd: costs.length ? costs.reduce((s, v) => s + v, 0) : null,
    ...Object.fromEntries(Object.entries(per).map(([k, v]) => [k, v])),
  };
});
writeFileSync(join(outDir, 'summary.json'), JSON.stringify({ date, perTask: PER_TASK, tasks: TASKS.map((t) => ({ key: t.key, cases: t.cases.map((c) => c.id) })), summary }, null, 2));

// ---------- report ----------
const f = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '–' : Number(v).toFixed(d));
const base = summary.find((s) => s.model === 'gemini-2.5-flash-lite');
const lines = [];
lines.push(`# Model shootout — ${date}`, '');
lines.push(`Same ${PER_TASK} cases per task for every model, same prompt, temperature 0. Speed = median seconds per request (one request at a time per model). chrF = character overlap with the benchmark reference (0–100, higher is better; references are **unreviewed**, so compare models relative to each other). "BO script" = share of Tibetan characters in the output. Grammar exact = output identical to the corrected sentence.`, '');
lines.push('| # | Model | Maker | OK | Median s | vs Gemini 2.5 FL | EN→BO chrF | BO script | BO→EN chrF | BO grammar exact | BO grammar chrF | Cost $ |');
lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
const ranked = [...summary].sort((a, b) => (b['en-bo'].chrf ?? -1) + (b['bo-en'].chrf ?? -1) - ((a['en-bo'].chrf ?? -1) + (a['bo-en'].chrf ?? -1)));
ranked.forEach((s, i) => {
  const speed = base && s.medianMs && base.medianMs ? `${(base.medianMs / s.medianMs).toFixed(2)}×` : '–';
  lines.push(
    `| ${i + 1} | ${s.model}${s.model === 'gemini-2.5-flash-lite' ? ' **(production)**' : ''} | ${s.maker} | ${s.success} | ${f(s.medianMs / 1000, 2)} | ${speed} | ${f(s['en-bo'].chrf)} | ${f(s['en-bo'].script, 2)} | ${f(s['bo-en'].chrf)} | ${s['bo-grammar'].of ? `${s['bo-grammar'].exact}/${s['bo-grammar'].of}` : 'n/a'} | ${f(s['bo-grammar'].chrf)} | ${f(s.costUsd, 4)} |`,
  );
});
lines.push('', '"vs Gemini 2.5 FL" > 1× means faster than the current production model.', '');
const failing = summary.filter((s) => s.errors.length);
if (failing.length) {
  lines.push('## Errors', '');
  for (const s of failing) lines.push(`- **${s.model}** (${s.success} OK): ${s.errors.join(' | ')}`);
}
writeFileSync(join(outDir, 'report.md'), lines.join('\n') + '\n');
console.log(`\nWrote ${join(outDir, 'report.md')}`);
console.log(lines.slice(3).join('\n'));
