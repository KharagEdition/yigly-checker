#!/usr/bin/env node
// Grammar-quality benchmark: compares versions of the English grammar prompt ("grammar" mode) and the
// grammar + clarity prompt ("clarity" mode). See docs/engineering/GRAMMAR-QUALITY.md and RUBRICS.md §1b.
//
//   node benchmark/scripts/grammar-quality.mjs validate
//   node benchmark/scripts/grammar-quality.mjs run --run <name> --arm <label> --prompt <spec> --data grammar|clarity
//        [--models a,b] [--ids id1,id2] [--workers 12]
//   node benchmark/scripts/grammar-quality.mjs auto --run <name>          (grammar data: scored by code)
//   node benchmark/scripts/grammar-quality.mjs queue --run <name> [--chunk 10]   (clarity data: blind judge)
//   node benchmark/scripts/grammar-quality.mjs report --run <name>
//   node benchmark/scripts/grammar-quality.mjs gqueue --run <name> --arms a,b,c --model <id> [--chunk 35]   (grammar data: judge where arms differ)
//   node benchmark/scripts/grammar-quality.mjs greport --run <name>
//
// --prompt <spec> picks the prompt version (an "arm"):
//   ref:<git ref>       the single GRAMMAR_SYSTEM_PROMPT + GRAMMAR_HUMAN_TEMPLATE at that commit (the old prompt)
//   file:<path.mjs>     a candidate module exporting `system` and `human` (final text: no {{ }} escaping; {text} is filled)
//   tree:grammar|clarity  the working tree's buildGrammarSystemPrompt('en', mode), compiled as the app runs it
//
// Grammar data (data/grammar/en.jsonl, 354 cases with a reference answer) is scored by code: exact fix,
// error recall and precision (F0.5, the standard grammar-correction score), clean texts left alone and
// minimal edit. Clarity data (data/grammar-clarity/en.jsonl) has no single right answer, so a blind
// judge scores it (RUBRICS.md §1b).

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { BENCH, DATA, REPO, runDir } from './lib/paths.mjs';
import { readEnv, keyFor } from './lib/env.mjs';
import { extractConst, fill } from './lib/prompts.mjs';
import { parseOutput } from './lib/parse.mjs';
import { CALLERS, assertRouting, transient } from './lib/providers.mjs';
import { readJsonl, appendJsonl } from './lib/jsonl.mjs';
import { seededShuffle, lengthBucket } from './lib/data.mjs';
import { grammarDetection, minimalEdit, norm, preservation, lengthRatio, languageLock } from './lib/metrics.mjs';

const [cmd, ...args] = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);

const PROMPT_FILE = 'backend/src/modules/grammar/grammar.prompt.ts';
const DATASETS = { grammar: join(DATA, 'grammar', 'en.jsonl'), clarity: join(DATA, 'grammar-clarity', 'en.jsonl') };
// The hosts the app pins for its English models (backend/src/config/models.ts). Ling: the app pins Novita,
// but on 2026-11-25 OpenRouter no longer lists Novita for this model (only antdigital/fp8 and deepinfra/fp4),
// so the benchmark uses those; see docs/engineering/GRAMMAR-QUALITY.md.
const APP_ROUTING = {
  'inclusionai/ling-3.0-flash': ['antdigital/fp8', 'deepinfra/fp4'],
  'deepseek/deepseek-v4-flash': ['deepinfra/fp8', 'siliconflow/fp8'],
  'deepseek/deepseek-v4.1-flash': ['deepinfra/fp8', 'novita/fp8', 'siliconflow/fp8'],
};
const DEFAULT_MODELS = ['inclusionai/ling-3.0-flash'];
const KINDS = ['wordy', 'tangled', 'passive', 'vague', 'errors', 'clear', 'facts', 'casual', 'technical', 'list', 'mixed-script'];

// Words that mark text as machine-written or inflated; counted only when the output adds them.
const CLICHES = ['delve', 'leverag', 'utiliz', 'facilitat', 'foster', 'robust', 'seamless', 'pivotal', 'crucial', 'underscor', 'showcas', 'landscape', 'realm', 'tapestry', 'testament', 'streamlin', 'elevate', 'harness', 'holistic', 'multifaceted', 'paramount', 'myriad', 'plethora', 'embark', 'endeavo', 'commence', 'furthermore', 'moreover', 'it is important to note', 'rest assured', 'please be advised', 'at your earliest convenience', 'do not hesitate', 'in conclusion', 'optimal', 'whilst', 'thereby'];
const clicheCount = (t) => CLICHES.reduce((n, w) => n + (t.toLowerCase().split(w).length - 1), 0);
const words = (s) => s.toLowerCase().split(/[^\p{L}\p{N}'’%$€£#@./:-]+/u).filter(Boolean);
function tokenDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** 0 = same words in the same order, 100 = nothing in common. */
const difference = (a, b) => Math.round((100 * tokenDistance(words(a), words(b))) / Math.max(1, words(a).length, words(b).length));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const loadCases = (data) => readJsonl(DATASETS[data]).map((c) => ({ ...c, _bucket: lengthBucket(c.input) }));

// ───────────────────────────── validate ─────────────────────────────
function validate() {
  let bad = 0;
  const cases = loadCases('clarity');
  const kinds = {};
  const seen = new Set();
  cases.forEach((c, i) => {
    const err = (m) => (bad++, console.log(`  line ${i + 1} (${c.id}): ${m}`));
    if (c.id !== `clarity-en-${String(i + 1).padStart(3, '0')}`) err('id is not sequential');
    if (c.task !== 'clarity' || c.language !== 'en') err('task/language');
    if (!KINDS.includes(c.kind)) err(`kind "${c.kind}"`);
    for (const f of ['input', 'criteria', 'review_status']) if (typeof c[f] !== 'string' || !c[f].trim()) err(`missing ${f}`);
    if (!Array.isArray(c.must_preserve)) err('must_preserve must be a list');
    for (const s of c.must_preserve ?? []) if (!c.input.includes(s)) err(`must_preserve "${s}" is not in the input`);
    for (const e of c.errors ?? []) if (!c.input.includes(e.wrong)) err(`error "${e.wrong}" is not in the input`);
    if (c.kind === 'clear' && c.errors?.length) err('a clear control has no errors');
    if (seen.has(c.input)) err('duplicate input');
    seen.add(c.input);
    kinds[c.kind] = (kinds[c.kind] ?? 0) + 1;
  });
  console.log(`${bad ? 'FAIL' : 'OK  '}  data/grammar-clarity/en.jsonl  ${cases.length} cases, kinds ${JSON.stringify(kinds)}`);
  process.exit(bad ? 1 : 0);
}

// ───────────────────────────── prompts ─────────────────────────────
async function loadPrompt(spec) {
  const [kind, rest] = [spec.slice(0, spec.indexOf(':')), spec.slice(spec.indexOf(':') + 1)];
  if (kind === 'ref') {
    const src = execFileSync('git', ['show', `${rest}:${PROMPT_FILE}`], { cwd: REPO, encoding: 'utf8' }).replace(/\r\n/g, '\n');
    const system = fill(extractConst(src, 'GRAMMAR_SYSTEM_PROMPT'), {});
    const human = extractConst(src, 'GRAMMAR_HUMAN_TEMPLATE');
    return { system, human, hash: createHash('sha256').update(system + human).digest('hex').slice(0, 12) };
  }
  if (kind === 'file') {
    const m = await import(pathToFileURL(resolve(REPO, rest)).href);
    return { system: m.system, human: m.human, raw: true, hash: createHash('sha256').update(m.system + m.human).digest('hex').slice(0, 12) };
  }
  if (kind === 'tree') {
    const out = mkdtempSync(join(tmpdir(), 'yigly-grammar-'));
    execSync(`npx tsc src/modules/grammar/grammar.prompt.ts --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`, { cwd: join(REPO, 'backend'), stdio: 'inherit' });
    const m = createRequire(import.meta.url)(join(out, 'modules', 'grammar', 'grammar.prompt.js'));
    const system = fill(m.buildGrammarSystemPrompt('en', rest), {});
    return { system, human: m.GRAMMAR_HUMAN_TEMPLATE, hash: createHash('sha256').update(system + m.GRAMMAR_HUMAN_TEMPLATE).digest('hex').slice(0, 12) };
  }
  throw new Error(`--prompt must be ref:<git ref>, file:<path.mjs> or tree:grammar|clarity, got "${spec}"`);
}
const userMessage = (p, text) => (p.raw ? p.human.replace('{text}', () => text) : fill(p.human, { text }));

// ───────────────────────────── run ─────────────────────────────
const outFile = (dir, arm, model, data) => join(dir, 'outputs', arm, model.replace(/\//g, '__'), `${data}.jsonl`);

async function run() {
  const RUN = val('--run');
  const ARM = val('--arm');
  const spec = val('--prompt');
  const data = val('--data', 'grammar');
  if (!RUN || !ARM || !spec || !/^[a-z0-9-]+$/.test(ARM) || !DATASETS[data]) throw new Error('usage: run --run <name> --arm <label> --prompt <spec> --data grammar|clarity');
  const ids = val('--ids', null)?.split(',');
  const prompt = await loadPrompt(spec);
  const cfg = JSON.parse(readFileSync(join(BENCH, 'models.json'), 'utf8'));
  const env = readEnv();
  const dir = runDir(RUN);
  mkdirSync(dir, { recursive: true });

  const manifestFile = join(dir, 'manifest.json');
  const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : { run: RUN, started_at: new Date().toISOString(), arms: {} };
  const prevArm = manifest.arms[ARM];
  if (prevArm && prevArm.prompt_hash !== prompt.hash) throw new Error(`arm "${ARM}" already ran with prompt ${prevArm.prompt_hash}; this prompt is ${prompt.hash}. Use a new arm name.`);

  const jobs = [];
  const used = new Set();
  for (const id of val('--models', null)?.split(',') ?? DEFAULT_MODELS) {
    const found = cfg.models.find((m) => m.id === id);
    if (!found) throw new Error(`model ${id} is not in models.json`);
    const m = { ...cfg.defaults, ...found, ...(APP_ROUTING[id] ? { openrouterProvider: { order: APP_ROUTING[id], allow_fallbacks: false } } : {}) };
    assertRouting(m);
    used.add(id);
    const done = new Set(readJsonl(outFile(dir, ARM, id, data)).filter((r) => r.ok && r.text != null).map((r) => r.case));
    for (const c of loadCases(data)) if (!done.has(c.id) && (!ids || ids.includes(c.id))) jobs.push({ m, c });
  }
  manifest.arms[ARM] = { prompt: spec, prompt_hash: prompt.hash, system_prompt_chars: prompt.system.length, models: [...new Set([...(prevArm?.models ?? []), ...used])], data: [...new Set([...(prevArm?.data ?? []), data])] };
  manifest.settings = cfg.defaults;
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  writeFileSync(join(dir, `prompt-${ARM}.txt`), `${prompt.system}\n\n--- user message ---\n${prompt.human}\n`);
  console.log(`run ${RUN}  arm ${ARM}  prompt ${prompt.hash} (${spec}, ${prompt.system.length} chars)  data ${data}  jobs ${jobs.length}`);

  const keys = {};
  const queue = [...jobs];
  let done = 0;
  let failed = 0;
  async function worker() {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { m, c } = job;
      keys[m.provider] ??= keyFor(env, m.provider);
      let res;
      for (let attempt = 1; attempt <= 4; attempt++) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), m.timeoutMs);
        try {
          res = await CALLERS[m.provider]({ key: keys[m.provider], model: m.id, system: prompt.system, user: userMessage(prompt, c.input), temperature: m.temperature, maxOutputTokens: m.maxOutputTokens, signal: ctrl.signal, routing: m.openrouterProvider ?? null, reasoningEffort: m.reasoningEffort ?? null, testCase: c });
        } catch (e) {
          res = { ok: false, ms: m.timeoutMs, status: 0, error: e.name === 'AbortError' ? 'timeout' : e.message };
        } finally {
          clearTimeout(timer);
        }
        if (res.ok || !transient(res)) break;
        await new Promise((r) => setTimeout(r, 2000 * 2 ** (attempt - 1)));
      }
      const parsed = res.ok ? parseOutput('grammar', res.text) : null;
      const text = parsed?.ok ? parsed.text : null;
      if (text == null) failed++;
      await appendJsonl(outFile(dir, ARM, m.id, data), {
        arm: ARM, model: m.id, case: c.id, ok: !!res.ok, text, output: res.ok && text == null ? res.text : null, error: res.ok ? (parsed?.ok ? null : parsed?.error) : res.error,
        ms: Math.round(res.ms), in_tokens: res.in_tokens ?? null, out_tokens: res.out_tokens ?? null,
        cost_usd: res.cost_usd ?? (m.price ? ((res.in_tokens ?? 0) * m.price.in + (res.out_tokens ?? 0) * m.price.out) / 1e6 : null),
      });
      if (++done % 50 === 0 || done === jobs.length) console.log(`  ${done}/${jobs.length}  failed ${failed}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(Number(val('--workers', 12)), jobs.length) }, worker));
  console.log(`done: ${done - failed} ok, ${failed} failed or unparsable`);
}

/** Latest good row per answer: Map<data, Map<caseId, Map<"arm|model", row>>>. */
function readRun(dir) {
  const byData = new Map();
  const outputs = join(dir, 'outputs');
  for (const arm of existsSync(outputs) ? readdirSync(outputs) : []) {
    for (const md of readdirSync(join(outputs, arm))) {
      for (const f of readdirSync(join(outputs, arm, md))) {
        const data = f.replace('.jsonl', '');
        const cases = byData.get(data) ?? byData.set(data, new Map()).get(data);
        for (const row of readJsonl(join(outputs, arm, md, f))) {
          const answers = cases.get(row.case) ?? cases.set(row.case, new Map()).get(row.case);
          const key = `${row.arm}|${row.model}`;
          if (answers.get(key)?.text == null || row.text != null) answers.set(key, row);
        }
      }
    }
  }
  return byData;
}
const group = (list, f) => {
  const g = new Map();
  for (const r of list) (g.get(f(r)) ?? g.set(f(r), []).get(f(r))).push(r);
  return g;
};
const costCols = (list) => ({
  median_s: r1((median(list.map((r) => r.ms).filter((x) => x != null)) ?? 0) / 1000),
  in_tokens: r1(mean(list.map((r) => r.in_tokens).filter((x) => x != null))),
  out_tokens: r1(mean(list.map((r) => r.out_tokens).filter((x) => x != null))),
  usd_per_1000: Math.round(1e6 * (mean(list.map((r) => r.cost_usd).filter((x) => x != null)) ?? 0)) / 1000,
});

// ───────────────────────────── auto (grammar data) ─────────────────────────────
/** Scores of one answer on a grammar case with a reference. A failed reply counts as the text returned unchanged. */
export function scoreGrammarCase(c, text) {
  const out = text ?? c.input;
  const clean = !c.errors.length;
  const d = grammarDetection(c.input, c.expected, c.errors, out);
  return {
    clean,
    exact: norm(out) === norm(c.expected) ? 1 : 0,
    changed_clean: clean ? (norm(out) !== norm(c.input) ? 1 : 0) : null,
    fixed: d.fixed ?? 0,
    total: d.total ?? 0,
    // Edits nobody asked for. grammarDetection's estimate (distance to the reference in fix-sized units) also
    // counts each missed error, which recall already penalises, so the misses are taken off here.
    extra: clean ? (norm(out) === norm(c.input) ? 0 : Math.max(1, Math.round(difference(out, c.input) / 10))) : Math.max(0, (d.extraEdits ?? 0) - ((d.total ?? 0) - (d.fixed ?? 0))),
    minimal: minimalEdit(out, c.expected),
    // Lenient recall: an error is gone when its wrong form no longer appears where it was, however it was fixed.
    // A single reference misses other valid fixes (a run-on joined with ", so" instead of split), so strict
    // recall undercounts; this upper bound shows by how much. Errors that only insert text are left to strict.
    gone: c.errors.filter((e) => e.wrong && e.wrong !== e.right && !c.expected.includes(e.wrong)).filter((e) => !out.includes(e.wrong)).length,
    gone_total: c.errors.filter((e) => e.wrong && e.wrong !== e.right && !c.expected.includes(e.wrong)).length,
  };
}
/** Corpus scores: precision and recall pooled over all edits, F0.5 weights precision twice as much as recall (BEA-2019). */
export function poolGrammar(scores) {
  const fixed = scores.reduce((n, s) => n + s.fixed, 0);
  const total = scores.reduce((n, s) => n + s.total, 0);
  const extra = scores.reduce((n, s) => n + s.extra, 0);
  const P = fixed + extra ? fixed / (fixed + extra) : 1;
  const R = total ? fixed / total : 1;
  const F = P + R ? (1.25 * P * R) / (0.25 * P + R) : 0;
  const errorCases = scores.filter((s) => !s.clean);
  const cleanCases = scores.filter((s) => s.clean);
  return {
    precision: r1(100 * P), recall: r1(100 * R), f05: r1(100 * F),
    exact: r1(100 * mean(errorCases.map((s) => s.exact))),
    clean_changed: cleanCases.length ? r1(100 * mean(cleanCases.map((s) => s.changed_clean))) : null,
    minimal: r1(mean(errorCases.map((s) => s.minimal))),
    recall_lenient: r1((100 * scores.reduce((n, s) => n + s.gone, 0)) / Math.max(1, scores.reduce((n, s) => n + s.gone_total, 0))),
  };
}

function auto() {
  const RUN = val('--run');
  const dir = runDir(RUN);
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const cases = readRun(dir).get('grammar');
  if (!cases) throw new Error('no grammar-data outputs in this run');
  const defs = new Map(loadCases('grammar').map((c) => [c.id, c]));
  const rows = [];
  for (const [id, answers] of cases) {
    for (const [key, row] of answers) {
      const c = defs.get(id);
      rows.push({ key, case: id, bucket: c._bucket, failed: row.text == null, s: scoreGrammarCase(c, row.text), ms: row.ms, in_tokens: row.in_tokens, out_tokens: row.out_tokens, cost_usd: row.cost_usd });
    }
  }
  const summary = { run: RUN, arms: manifest.arms, results: {} };
  let md = `# Grammar quality (grammar data, scored by code): ${RUN}\n\n${Object.entries(manifest.arms).map(([a, v]) => `- \`${a}\`: ${v.prompt} (${v.prompt_hash}, system prompt ${v.system_prompt_chars} chars)`).join('\n')}\n\n**F0.5** = the standard grammar-correction score (precision counts twice as much as recall). **Exact** = share of texts with errors fixed exactly as the reference. **Recall (lenient)** = share of errors whose wrong form is gone, however it was fixed (an upper bound: one reference misses other valid fixes). **Clean changed** = share of the error-free texts the prompt changed (lower is better). A failed reply counts as the text returned unchanged.\n\n| Arm | Model | Answers | Failed | **F0.5** | Precision | Recall | Recall (lenient) | Exact | Clean changed | Minimal edit | Median s | In tokens | Out tokens | $ / 1,000 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
  for (const [key, l] of [...group(rows, (r) => r.key)].sort()) {
    const p = poolGrammar(l.map((r) => r.s));
    const k = costCols(l);
    summary.results[key] = { ...p, ...k, n: l.length, failed: l.filter((r) => r.failed).length, by_length: {} };
    md += `| ${key.replace('|', ' | ')} | ${l.length} | ${l.filter((r) => r.failed).length} | **${p.f05}** | ${p.precision} | ${p.recall} | ${p.recall_lenient} | ${p.exact} | ${p.clean_changed}% | ${p.minimal} | ${k.median_s} | ${k.in_tokens} | ${k.out_tokens} | ${k.usd_per_1000} |\n`;
    for (const [b, bl] of group(l, (r) => r.bucket)) summary.results[key].by_length[b] = poolGrammar(bl.map((r) => r.s));
  }
  md += `\n### By length (F0.5 · exact)\n\n| Arm | short | medium | long |\n|---|---|---|---|\n`;
  for (const [key, v] of Object.entries(summary.results).sort()) md += `| ${key.replace('|', ' · ')} | ${['short', 'medium', 'long'].map((b) => (v.by_length[b] ? `${v.by_length[b].f05} · ${v.by_length[b].exact}` : '-')).join(' | ')} |\n`;
  writeFileSync(join(dir, 'auto-report.md'), md);
  writeFileSync(join(dir, 'auto-summary.json'), JSON.stringify(summary, null, 2));
  console.log(md);
}

// ───────────────────────────── queue (clarity data) ─────────────────────────────
function queue() {
  const RUN = val('--run');
  const dir = runDir(RUN);
  const size = Number(val('--chunk', 10));
  const cases = readRun(dir).get('clarity');
  if (!cases) throw new Error('no clarity-data outputs in this run');
  const defs = new Map(loadCases('clarity').map((c) => [c.id, c]));
  const mapping = {};
  const chunks = [];
  mkdirSync(join(dir, 'judge-work', 'raw'), { recursive: true });
  const ids = [...cases.keys()].sort();
  for (let i = 0; i < ids.length; i += size) {
    const chunkId = `clarity-${String(i / size + 1).padStart(2, '0')}`;
    const part = ids.slice(i, i + size);
    let text = '';
    for (const id of part) {
      const c = defs.get(id);
      const seed = [...id].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) >>> 0, 7);
      const keys = seededShuffle([...cases.get(id).entries()].filter(([, r]) => r.text != null).map(([k]) => k).sort(), seed);
      mapping[id] = Object.fromEntries(keys.map((k, n) => [String.fromCharCode(65 + n), k]));
      const known = c.errors?.length ? `\nKNOWN ERRORS: ${c.errors.map((e) => `"${e.wrong}" → "${e.right}"`).join('; ')}` : '\nKNOWN ERRORS: none';
      text += `\n=== CASE ${id} | KIND ${c.kind}\nINPUT:\n${c.input}\nCRITERIA: ${c.criteria}${known}\nMUST KEEP: ${(c.must_preserve ?? []).join(' | ') || '-'}\n`;
      keys.forEach((k, n) => (text += `--- ${String.fromCharCode(65 + n)}\n${cases.get(id).get(k).text}\n`));
    }
    writeFileSync(join(dir, 'judge-work', `${chunkId}.txt`), text.trimStart());
    chunks.push({ id: chunkId, cases: part });
  }
  writeFileSync(join(dir, 'judge-work', 'chunks.json'), JSON.stringify(chunks, null, 2));
  writeFileSync(join(dir, 'judge-work', 'mapping.json'), JSON.stringify(mapping, null, 2));
  console.log(`${chunks.length} chunks in ${join(dir, 'judge-work')}; judges write judge-work/raw/<chunk>.txt (RUBRICS.md §1b)`);
}

// ───────────────────────────── report (clarity data) ─────────────────────────────
const JUDGE = ['errors', 'clarity', 'meaning', 'voice']; // then needless changes 0-2 and facts changed 0/1
function report() {
  const RUN = val('--run');
  const dir = runDir(RUN);
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const cases = readRun(dir).get('clarity') ?? new Map();
  const mapping = existsSync(join(dir, 'judge-work', 'mapping.json')) ? JSON.parse(readFileSync(join(dir, 'judge-work', 'mapping.json'), 'utf8')) : {};
  const judged = new Map();
  const problems = [];
  const rawDir = join(dir, 'judge-work', 'raw');
  for (const f of existsSync(rawDir) ? readdirSync(rawDir) : []) {
    for (const line of readFileSync(join(rawDir, f), 'utf8').split(/\r?\n/).filter((l) => l.trim())) {
      const m = line.match(/^(\S+)\s+([A-Z])\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([0-2])\s+([01])\s*\|\s*(.*)$/);
      const key = m && mapping[m[1]]?.[m[2]];
      if (!m || !key || [3, 4, 5, 6].some((i) => Number(m[i]) > 100)) {
        problems.push(`${f}: ${line.slice(0, 80)}`);
        continue;
      }
      judged.set(`${m[1]}|${key}`, { errors: +m[3], clarity: +m[4], meaning: +m[5], voice: +m[6], needless: +m[7], facts_changed: +m[8], reason: m[9] });
    }
  }
  const defs = new Map(loadCases('clarity').map((c) => [c.id, c]));
  const rows = [];
  for (const [id, answers] of cases) {
    for (const [key, row] of answers) {
      const c = defs.get(id);
      const failed = row.text == null;
      const j = failed ? { errors: 0, clarity: 0, meaning: 0, voice: 0, needless: 2, facts_changed: 1 } : judged.get(`${id}|${key}`) ?? null;
      if (!failed && !j && Object.keys(mapping).length) problems.push(`not judged: ${id} ${key}`);
      const out = row.text ?? '';
      rows.push({
        key, case: id, kind: c.kind, failed, judge: j, quality: j ? mean(JUDGE.map((k) => j[k])) : null,
        auto: failed ? null : { kept: 100 * preservation(out, c.must_preserve), change: difference(out, c.input), ratio: lengthRatio(out, c.input), cliches: Math.max(0, clicheCount(out) - clicheCount(c.input)), lock: languageLock(out, 'en') },
        ms: row.ms, in_tokens: row.in_tokens, out_tokens: row.out_tokens, cost_usd: row.cost_usd,
      });
    }
  }
  const agg = (l) => {
    const j = l.filter((r) => r.judge);
    const a = l.filter((r) => r.auto);
    const o = { n: l.length, failed: l.filter((r) => r.failed).length, quality: r1(mean(j.map((r) => r.quality))) };
    for (const k of JUDGE) o[k] = r1(mean(j.map((r) => r.judge[k])));
    o.needless = r1(mean(j.map((r) => r.judge.needless)));
    o.facts_changed_pct = j.length ? r1((100 * j.filter((r) => r.judge.facts_changed).length) / j.length) : null;
    o.auto_kept = r1(mean(a.map((r) => r.auto.kept)));
    o.auto_change = r1(mean(a.map((r) => r.auto.change)));
    o.auto_ratio = r1(mean(a.map((r) => r.auto.ratio)) * 100) / 100;
    o.auto_cliches = r1(mean(a.map((r) => r.auto.cliches)));
    return { ...o, ...costCols(l) };
  };
  const summary = { run: RUN, arms: manifest.arms, judge_criteria: JUDGE, problems: problems.length, results: {} };
  let md = `# Grammar + clarity (clarity data, blind judge): ${RUN}\n\n${Object.entries(manifest.arms).map(([a, v]) => `- \`${a}\`: ${v.prompt} (${v.prompt_hash}, system prompt ${v.system_prompt_chars} chars)`).join('\n')}\n\nJudge scores 0-100 per answer (RUBRICS.md §1b); **quality** = average of errors fixed, clarity, meaning and voice. **Needless** = needless changes (0 none, 1 some, 2 many). **Facts changed** = share of answers where a fact, number, name or claim changed. Auto: must-keep items kept, word change from the input (0-100), length ratio, AI clichés added.\n\n| Arm | Model | Answers | Failed | **Quality** | Errors fixed | Clarity | Meaning | Voice | Needless | Facts changed | Auto: kept | Auto: change | Auto: length | Auto: clichés | Median s | In tokens | Out tokens | $ / 1,000 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
  const byKey = group(rows, (r) => r.key);
  for (const [key, l] of [...byKey].sort()) {
    const s = agg(l);
    summary.results[key] = { overall: s, by_kind: {} };
    md += `| ${key.replace('|', ' | ')} | ${s.n} | ${s.failed} | **${s.quality ?? '-'}** | ${s.errors ?? '-'} | ${s.clarity ?? '-'} | ${s.meaning ?? '-'} | ${s.voice ?? '-'} | ${s.needless ?? '-'} | ${s.facts_changed_pct ?? '-'}% | ${s.auto_kept} | ${s.auto_change} | ×${s.auto_ratio} | ${s.auto_cliches} | ${s.median_s} | ${s.in_tokens} | ${s.out_tokens} | ${s.usd_per_1000} |\n`;
    for (const [kind, kl] of group(l, (r) => r.kind)) summary.results[key].by_kind[kind] = agg(kl);
  }
  md += `\n### By kind (quality · clarity · auto change)\n\n| Kind | ${[...byKey.keys()].sort().map((k) => k.replace('|', ' · ')).join(' | ')} |\n|---|${[...byKey.keys()].map(() => '---').join('|')}|\n`;
  for (const kind of KINDS) {
    md += `| ${kind} |`;
    for (const key of [...byKey.keys()].sort()) {
      const s = summary.results[key].by_kind[kind];
      md += s ? ` **${s.quality ?? '-'}** · ${s.clarity ?? '-'} · ${s.auto_change} |` : ' - |';
    }
    md += '\n';
  }
  if (problems.length) md += `\n## Problems (${problems.length})\n\n${problems.slice(0, 40).map((p) => `- ${p}`).join('\n')}\n`;
  writeFileSync(join(dir, 'report.md'), md);
  writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2));
  writeFileSync(join(dir, 'answers.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  console.log(md);
  if (problems.length) console.log(`${problems.length} problem(s), see report.md`);
}

// ───────────────────── gqueue / greport (grammar data, blind judge on disagreements) ─────────────────────
// Code scoring has one reference per case, so two valid fixes can score differently. Where the arms' answers
// differ, a blind judge decides: errors fixed, wrong or needless edits, and whether the final text is right.
function gqueue() {
  const RUN = val('--run');
  const arms = val('--arms').split(',');
  const model = val('--model');
  const size = Number(val('--chunk', 35));
  const dir = runDir(RUN);
  const cases = readRun(dir).get('grammar');
  const defs = new Map(loadCases('grammar').map((c) => [c.id, c]));
  const wdir = join(dir, 'judge-grammar');
  mkdirSync(join(wdir, 'raw'), { recursive: true });
  const mapping = {};
  const ids = [...cases.keys()].sort().filter((id) => new Set(arms.map((a) => norm(cases.get(id).get(`${a}|${model}`)?.text ?? cases.get(id).get(`${a}|${model}`)?.text ?? ''))).size > 1);
  const chunks = [];
  for (let i = 0; i < ids.length; i += size) {
    const chunkId = `grammar-${String(i / size + 1).padStart(2, '0')}`;
    let text = '';
    for (const id of ids.slice(i, i + size)) {
      const c = defs.get(id);
      const seed = [...id].reduce((x, ch) => (x * 31 + ch.charCodeAt(0)) >>> 0, 11);
      const keys = seededShuffle(arms.map((a) => `${a}|${model}`), seed);
      mapping[id] = Object.fromEntries(keys.map((k, n) => [String.fromCharCode(65 + n), k]));
      text += `\n=== CASE ${id}\nINPUT:\n${c.input}\nONE CORRECT ANSWER (others may also be right):\n${c.expected}\nLISTED ERRORS: ${c.errors.map((e) => `"${e.wrong}" → "${e.right}"`).join('; ') || 'none (the text is correct)'}\n`;
      keys.forEach((k, n) => (text += `--- ${String.fromCharCode(65 + n)}\n${cases.get(id).get(k)?.text ?? '(no answer: counts as the input unchanged)\n' + c.input}\n`));
    }
    writeFileSync(join(wdir, `${chunkId}.txt`), text.trimStart());
    chunks.push({ id: chunkId, cases: ids.slice(i, i + size) });
  }
  writeFileSync(join(wdir, 'chunks.json'), JSON.stringify({ arms, model, chunks }, null, 2));
  writeFileSync(join(wdir, 'mapping.json'), JSON.stringify(mapping, null, 2));
  console.log(`${ids.length} cases where the answers differ, ${chunks.length} chunks in ${wdir}`);
}

function greport() {
  const RUN = val('--run');
  const dir = runDir(RUN);
  const wdir = join(dir, 'judge-grammar');
  const { arms, model } = JSON.parse(readFileSync(join(wdir, 'chunks.json'), 'utf8'));
  const mapping = JSON.parse(readFileSync(join(wdir, 'mapping.json'), 'utf8'));
  const got = new Map();
  const problems = [];
  for (const f of readdirSync(join(wdir, 'raw'))) {
    for (const line of readFileSync(join(wdir, 'raw', f), 'utf8').split(/\r?\n/).filter((l) => l.trim())) {
      const m = line.match(/^(\S+)\s+([A-Z])\s+(\d+)\s+([0-2])\s+([01])\s*\|\s*(.*)$/);
      const key = m && mapping[m[1]]?.[m[2]];
      if (!m || !key || +m[3] > 100) { problems.push(`${f}: ${line.slice(0, 80)}`); continue; }
      got.set(`${m[1]}|${key}`, { fixed: +m[3], wrong: +m[4], ok: +m[5], reason: m[6] });
    }
  }
  const n = Object.keys(mapping).length;
  let md = `# Grammar mode, blind judge on the ${n} cases where the answers differ (${model})\n\n**Errors fixed** 0-100; **wrong edits** = answers with a wrong or needless edit (score 1 or 2); **right** = final text fully correct with no needless change. Cases where all answers are the same are not judged.\n\n| Arm | Judged | Errors fixed | Answers with wrong/needless edits | Answers fully right |\n|---|---|---|---|---|\n`;
  const out = {};
  for (const a of arms) {
    const l = Object.keys(mapping).map((id) => got.get(`${id}|${a}|${model}`)).filter(Boolean);
    if (l.length < n) problems.push(`${a}: ${n - l.length} not judged`);
    out[a] = { judged: l.length, fixed: r1(mean(l.map((x) => x.fixed))), wrong_pct: r1((100 * l.filter((x) => x.wrong > 0).length) / Math.max(1, l.length)), right_pct: r1((100 * l.filter((x) => x.ok).length) / Math.max(1, l.length)) };
    md += `| ${a} | ${l.length} | ${out[a].fixed} | ${out[a].wrong_pct}% | ${out[a].right_pct}% |\n`;
  }
  if (problems.length) md += `\n## Problems (${problems.length})\n\n${problems.slice(0, 30).map((p) => `- ${p}`).join('\n')}\n`;
  writeFileSync(join(wdir, 'report.md'), md);
  writeFileSync(join(wdir, 'summary.json'), JSON.stringify({ model, arms, results: out }, null, 2));
  console.log(md);
}

if (cmd === 'validate') validate();
else if (cmd === 'run') await run();
else if (cmd === 'auto') auto();
else if (cmd === 'queue') queue();
else if (cmd === 'report') report();
else if (cmd === 'gqueue') gqueue();
else if (cmd === 'greport') greport();
else if (import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/').split('/').pop() ?? '')) {
  console.error('usage: grammar-quality.mjs validate | run | auto | queue | report  (see the header of this file)');
  process.exit(1);
}
