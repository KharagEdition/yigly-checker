#!/usr/bin/env node
// Tone-quality benchmark: compares versions of the tone prompt on data/tone-quality/*.jsonl,
// asking for 3 variations as the apps do (run.mjs asks for 1, so it cannot see how alike the
// variations are). Built on the harness's own providers, prompt loading and parsing.
// See docs/engineering/TONE-QUALITY.md and RUBRICS.md §3b.
//
//   node benchmark/scripts/tone-quality.mjs validate
//   node benchmark/scripts/tone-quality.mjs run --run <name> --arm <label> [--prompt-ref <git ref>]
//        [--models a,b] [--langs en,bo] [--ids id1,id2] [--workers 12]
//   node benchmark/scripts/tone-quality.mjs queue --run <name> [--chunk 12]
//   node benchmark/scripts/tone-quality.mjs report --run <name>
//
// An "arm" is one prompt version: --prompt-ref <git ref> reads a single-constant prompt from git (the
// baseline on main, and the round-1 rewrite at 08673ffd); without it the working tree's per-language,
// per-tone prompt (buildToneSystemPrompt in tone.prompt.ts) is compiled and used. An "answer" is one arm + model on one case: 3 rewrites.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import { BENCH, DATA, REPO, PROMPTS_DIR, runDir } from './lib/paths.mjs';
import { readEnv, keyFor } from './lib/env.mjs';
import { extractConst, fill } from './lib/prompts.mjs';
import { parseOutput } from './lib/parse.mjs';
import { CALLERS, assertRouting, transient } from './lib/providers.mjs';
import { readJsonl, appendJsonl } from './lib/jsonl.mjs';
import { seededShuffle, lengthBucket } from './lib/data.mjs';
import { languageLock, preservation, lengthRatio } from './lib/metrics.mjs';

const [cmd, ...args] = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);

const LANGS = ['en', 'bo'];
const TONES = ['formal', 'simple', 'standard', 'friendly', 'longer', 'shorter', 'academic', 'funny'];
const VARIATIONS = 3; // what every client asks for
const PROMPT_FILE = 'backend/src/modules/tone/tone.prompt.ts';
const QDIR = join(DATA, 'tone-quality');

// The hosts the app pins for its tone models (backend/src/config/models.ts), so the benchmark is
// served the way production is. Models not listed here use their models.json routing.
const APP_ROUTING = {
  'inclusionai/ling-3.0-flash': ['novita'],
  'deepseek/deepseek-v4-flash': ['deepinfra/fp8', 'siliconflow/fp8'],
  'deepseek/deepseek-v4.1-flash': ['deepinfra/fp8', 'novita/fp8', 'siliconflow/fp8'],
  'deepseek/deepseek-v4.1-flash-1017': ['deepinfra/fp8', 'novita/fp8'],
};
// First model of the app's chain per language: the default models of a run.
const DEFAULT_MODELS = { en: ['inclusionai/ling-3.0-flash'], bo: ['deepseek/deepseek-v4.1-flash-1017'] };

// Words and phrases that mark text as machine-written or needlessly inflated. Counted only when the
// rewrite adds them (the input did not have them). English only.
export const CLICHES = [
  'delve', 'leverag', 'utiliz', 'facilitat', 'foster', 'robust', 'seamless', 'pivotal', 'crucial', 'underscor', 'showcas',
  'landscape', 'realm', 'tapestry', 'testament', 'streamlin', 'elevate', 'harness', 'holistic', 'multifaceted', 'paramount',
  'myriad', 'plethora', 'embark', 'endeavo', 'commence', 'necessitat', 'pertaining', 'aforementioned', 'furthermore', 'moreover',
  'in order to', 'it is important to note', 'it is worth noting', 'rest assured', 'finds you well', 'please be advised', 'as per',
  'at this time', 'at your earliest convenience', 'do not hesitate', 'in conclusion', 'in today\'s', 'game-chang', 'cutting-edge',
  'ever-evolving', 'optimal', 'synerg', 'whilst', 'thereby', 'henceforth', 'herein',
];

const loadCases = (lang) => readJsonl(join(QDIR, `${lang}.jsonl`)).map((c) => ({ ...c, _bucket: lengthBucket(c.input) }));
const words = (s, lang) => (lang === 'bo' ? s.split(/[་།\s]+/) : s.toLowerCase().split(/[^\p{L}\p{N}'’%$€£#@./:-]+/u)).filter(Boolean);

/** Levenshtein distance over tokens. */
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
export function difference(a, b, lang) {
  const A = words(a, lang);
  const B = words(b, lang);
  return Math.round((100 * tokenDistance(A, B)) / Math.max(1, A.length, B.length));
}
export function clicheCount(text) {
  const t = text.toLowerCase();
  return CLICHES.reduce((n, w) => n + (t.split(w).length - 1), 0);
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

/** Checks a program can make on one answer (its 3 rewrites). All 0-100 except the counts. */
export function autoMetrics(c, variations) {
  const pairs = [];
  for (let i = 0; i < variations.length; i++) for (let j = i + 1; j < variations.length; j++) pairs.push(difference(variations[i], variations[j], c.language));
  const lengthFit = (v) => {
    const r = lengthRatio(v, c.input);
    return c.tone === 'shorter' ? (r <= 0.7 ? 100 : r <= 0.9 ? 50 : 0) : c.tone === 'longer' ? (r >= 1.3 ? 100 : r >= 1.1 ? 50 : 0) : r >= 0.5 && r <= 2 ? 100 : 50;
  };
  const inputCliches = clicheCount(c.input);
  return {
    count_ok: variations.length === VARIATIONS ? 100 : 0,
    facts_kept: Math.round(mean(variations.map((v) => 100 * preservation(v, c.must_preserve)))),
    language_lock: Math.round(mean(variations.map((v) => languageLock(v, c.language)))),
    length_fit: Math.round(mean(variations.map(lengthFit))),
    length_ratio: r1(mean(variations.map((v) => lengthRatio(v, c.input)))),
    // How far the rewrites are from each other, and from the input (a rewrite equal to the input did nothing).
    variation_difference: pairs.length ? Math.round(mean(pairs)) : 0,
    change_from_input: Math.round(mean(variations.map((v) => difference(v, c.input, c.language)))),
    cliches_added: c.language === 'en' ? variations.reduce((n, v) => n + Math.max(0, clicheCount(v) - inputCliches), 0) : null,
    // The app rejects a rewrite longer than this (utils/ai-output.ts maxRewriteLength).
    over_app_limit: variations.filter((v) => v.length > c.input.length * 3 + 300).length,
  };
}

// ───────────────────────────── validate ─────────────────────────────
function validate() {
  let bad = 0;
  for (const lang of LANGS) {
    const cases = loadCases(lang);
    const seen = new Set();
    const tones = {};
    cases.forEach((c, i) => {
      const err = (m) => (bad++, console.log(`  ${lang}.jsonl line ${i + 1} (${c.id}): ${m}`));
      if (c.id !== `toneq-${lang}-${String(i + 1).padStart(3, '0')}`) err('id is not sequential');
      if (c.task !== 'tone' || c.language !== lang) err('task/language');
      if (!TONES.includes(c.tone)) err(`tone "${c.tone}"`);
      for (const f of ['input', 'criteria', 'difficulty', 'review_status']) if (typeof c[f] !== 'string' || !c[f].trim()) err(`missing ${f}`);
      const letters = [...(c.input ?? '')].filter((ch) => /\p{L}|[ༀ-࿿]/u.test(ch));
      const tibShare = letters.filter((ch) => /[ༀ-࿿]/.test(ch)).length / Math.max(1, letters.length);
      // English cases may hold a few words in another script (mixed-language cases); the app calls such text English below 30% Tibetan.
      if (lang === 'bo' ? tibShare < 0.5 : tibShare >= 0.3) err('input is in the wrong script');
      for (const s of c.must_preserve ?? []) if (!c.input.includes(s)) err(`must_preserve "${s}" is not in the input`);
      if (seen.has(`${c.input}|${c.tone}`)) err('duplicate input + tone');
      seen.add(`${c.input}|${c.tone}`);
      tones[c.tone] = (tones[c.tone] ?? 0) + 1;
    });
    console.log(`${bad ? 'FAIL' : 'OK  '}  data/tone-quality/${lang}.jsonl  ${cases.length} cases, ${new Set(cases.map((c) => c.input)).size} inputs, tones ${JSON.stringify(tones)}`);
  }
  process.exit(bad ? 1 : 0);
}

// ───────────────────────────── run ─────────────────────────────
const LANG_NAME = { en: 'English', bo: 'Tibetan' };
function loadPrompt(ref) {
  if (ref) {
    // The old prompts: one static system prompt for every tone; the app passed the language code.
    const src = execFileSync('git', ['show', `${ref}:${PROMPT_FILE}`], { cwd: REPO, encoding: 'utf8' }).replace(/\r\n/g, '\n');
    const system = extractConst(src, 'TONE_SYSTEM_PROMPT');
    return { system: () => system, human: extractConst(src, 'TONE_HUMAN_TEMPLATE'), languageValue: (c) => c.language, hash: createHash('sha256').update(src).digest('hex').slice(0, 12) };
  }
  // The current prompt is built per language and tone in TypeScript: compile it and call the builder.
  const dir = join(PROMPTS_DIR, 'tone');
  // The hash covers every file the prompt is built from, so any change to a language pack is a new prompt version.
  const files = readdirSync(dir).filter((f) => /^tone\.(prompt|schema)[.\w]*\.ts$/.test(f)).sort();
  const src = files.map((f) => `// ${f}\n` + readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n')).join('\n');
  const out = mkdtempSync(join(tmpdir(), 'yigly-tone-'));
  execSync(`npx tsc src/modules/tone/tone.prompt.ts --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`, { cwd: join(REPO, 'backend'), stdio: 'inherit' });
  const m = createRequire(import.meta.url)(join(out, 'modules', 'tone', 'tone.prompt.js'));
  return { system: (c) => m.buildToneSystemPrompt(c.language, c.tone), human: m.TONE_HUMAN_TEMPLATE, languageValue: (c) => LANG_NAME[c.language] ?? c.language, hash: createHash('sha256').update(src).digest('hex').slice(0, 12) };
}
const outFile = (dir, arm, model, lang) => join(dir, 'outputs', arm, model.replace(/\//g, '__'), `${lang}.jsonl`);

async function run() {
  const RUN = val('--run');
  const ARM = val('--arm');
  if (!RUN || !ARM || !/^[a-z0-9-]+$/.test(ARM)) throw new Error('usage: run --run <name> --arm <label> [--prompt-ref <git ref>] [--models a,b] [--langs en,bo]');
  const ref = val('--prompt-ref', null);
  const langs = val('--langs', 'en,bo').split(',');
  const ids = val('--ids', null)?.split(',');
  const prompt = loadPrompt(ref);
  const cfg = JSON.parse(readFileSync(join(BENCH, 'models.json'), 'utf8'));
  const env = readEnv();
  const dir = runDir(RUN);
  mkdirSync(dir, { recursive: true });

  const jobs = [];
  const used = new Set();
  for (const lang of langs) {
    for (const id of val('--models', null)?.split(',') ?? DEFAULT_MODELS[lang]) {
      const found = cfg.models.find((m) => m.id === id);
      if (!found) throw new Error(`model ${id} is not in models.json`);
      const m = { ...cfg.defaults, ...found, ...(APP_ROUTING[id] ? { openrouterProvider: { order: APP_ROUTING[id], allow_fallbacks: false } } : {}) };
      assertRouting(m);
      used.add(id);
      const done = new Set(readJsonl(outFile(dir, ARM, id, lang)).filter((r) => r.ok && r.variations).map((r) => r.case));
      for (const c of loadCases(lang)) if (!done.has(c.id) && (!ids || ids.includes(c.id))) jobs.push({ m, c, lang });
    }
  }
  const manifestFile = join(dir, 'manifest.json');
  const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : { run: RUN, started_at: new Date().toISOString(), variations: VARIATIONS, arms: {} };
  const prevArm = manifest.arms[ARM];
  if (prevArm && prevArm.prompt_hash !== prompt.hash) throw new Error(`arm "${ARM}" already ran with prompt ${prevArm.prompt_hash}; this prompt is ${prompt.hash}. Use a new arm name.`);
  const sample = loadCases(langs[0])[0];
  manifest.arms[ARM] = { prompt_ref: ref ?? 'working tree', prompt_hash: prompt.hash, system_prompt_chars: prompt.system(sample).length, models: [...new Set([...(prevArm?.models ?? []), ...used])] };
  manifest.settings = cfg.defaults;
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  console.log(`run ${RUN}  arm ${ARM}  prompt ${prompt.hash} (${ref ?? 'working tree'})  jobs ${jobs.length}`);

  const keys = {};
  const queue = [...jobs];
  let done = 0;
  let failed = 0;
  async function worker() {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { m, c, lang } = job;
      keys[m.provider] ??= keyFor(env, m.provider);
      const vars = { language: prompt.languageValue(c), tone: c.tone, variations: String(VARIATIONS), text: c.input };
      let res;
      for (let attempt = 1; attempt <= 4; attempt++) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), m.timeoutMs);
        try {
          res = await CALLERS[m.provider]({ key: keys[m.provider], model: m.id, system: fill(prompt.system(c), vars), user: fill(prompt.human, vars), temperature: m.temperature, maxOutputTokens: m.maxOutputTokens, signal: ctrl.signal, routing: m.openrouterProvider ?? null, reasoningEffort: m.reasoningEffort ?? null, testCase: c });
        } catch (e) {
          res = { ok: false, ms: m.timeoutMs, status: 0, error: e.name === 'AbortError' ? 'timeout' : e.message };
        } finally {
          clearTimeout(timer);
        }
        if (res.ok || !transient(res)) break;
        await new Promise((r) => setTimeout(r, 2000 * 2 ** (attempt - 1)));
      }
      const parsed = res.ok ? parseOutput('tone', res.text) : null;
      const variations = parsed?.ok ? parsed.variations.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim()) : null;
      if (!variations?.length) failed++;
      await appendJsonl(outFile(dir, ARM, m.id, lang), {
        arm: ARM, model: m.id, case: c.id, tone: c.tone, ok: !!res.ok, variations: variations?.length ? variations : null, output: res.ok ? res.text : null,
        error: res.ok ? (parsed?.ok ? null : parsed?.error) : res.error, ms: Math.round(res.ms), in_tokens: res.in_tokens ?? null, out_tokens: res.out_tokens ?? null,
        cost_usd: res.cost_usd ?? (m.price ? ((res.in_tokens ?? 0) * m.price.in + (res.out_tokens ?? 0) * m.price.out) / 1e6 : null), provider_route: res.provider_route ?? null,
      });
      if (++done % 20 === 0 || done === jobs.length) console.log(`  ${done}/${jobs.length}  failed ${failed}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(Number(val('--workers', 12)), jobs.length) }, worker));
  console.log(`done: ${done - failed} ok, ${failed} failed or unparsable`);
}

// ───────────────────────────── shared: read a run ─────────────────────────────
/** Latest good row per answer: Map<lang, Map<caseId, Map<answerKey, row>>>, answerKey = "arm|model". */
function readRun(dir) {
  const byLang = new Map();
  const outputs = join(dir, 'outputs');
  for (const arm of existsSync(outputs) ? readdirSync(outputs) : []) {
    for (const md of readdirSync(join(outputs, arm))) {
      for (const f of readdirSync(join(outputs, arm, md))) {
        const lang = f.replace('.jsonl', '');
        const cases = byLang.get(lang) ?? byLang.set(lang, new Map()).get(lang);
        for (const row of readJsonl(join(outputs, arm, md, f))) {
          const answers = cases.get(row.case) ?? cases.set(row.case, new Map()).get(row.case);
          const key = `${row.arm}|${row.model}`;
          if (!answers.get(key)?.variations || row.variations) answers.set(key, row);
        }
      }
    }
  }
  return byLang;
}

// ───────────────────────────── queue ─────────────────────────────
function queue() {
  const RUN = val('--run');
  const dir = runDir(RUN);
  const size = Number(val('--chunk', 12));
  const byLang = readRun(dir);
  const mapping = {};
  const chunks = [];
  mkdirSync(join(dir, 'judge-work', 'raw'), { recursive: true });
  for (const [lang, cases] of byLang) {
    const defs = new Map(loadCases(lang).map((c) => [c.id, c]));
    const ids = [...cases.keys()].sort();
    for (let i = 0; i < ids.length; i += size) {
      const chunkId = `${lang}-${String(i / size + 1).padStart(2, '0')}`;
      const part = ids.slice(i, i + size);
      let text = '';
      for (const id of part) {
        const c = defs.get(id);
        // Blind labels, shuffled per case with a seed taken from the case id.
        const seed = [...id].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) >>> 0, 7);
        const keys = seededShuffle([...cases.get(id).entries()].filter(([, r]) => r.variations).map(([k]) => k).sort(), seed);
        mapping[id] = Object.fromEntries(keys.map((k, n) => [String.fromCharCode(65 + n), k]));
        text += `\n=== CASE ${id} | TONE ${c.tone} | KIND ${c.tags?.[0] ?? '-'}\nINPUT:\n${c.input}\nCRITERIA: ${c.criteria}\n`;
        keys.forEach((k, n) => {
          text += `--- ${String.fromCharCode(65 + n)}\n${cases.get(id).get(k).variations.map((v, j) => `${j + 1}) ${v}`).join('\n')}\n`;
        });
      }
      writeFileSync(join(dir, 'judge-work', `${chunkId}.txt`), text.trimStart());
      chunks.push({ id: chunkId, lang, cases: part });
    }
  }
  writeFileSync(join(dir, 'judge-work', 'chunks.json'), JSON.stringify(chunks, null, 2));
  writeFileSync(join(dir, 'judge-work', 'mapping.json'), JSON.stringify(mapping, null, 2));
  console.log(`${chunks.length} chunks in ${join(dir, 'judge-work')}; judges write judge-work/raw/<chunk>.txt (RUBRICS.md §3b)`);
}

// ───────────────────────────── report ─────────────────────────────
const JUDGE = ['meaning', 'tone_fit', 'naturalness', 'variety']; // then the count of rewrites with a fact error (0-3)

function report() {
  const RUN = val('--run');
  const dir = runDir(RUN);
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const byLang = readRun(dir);
  const mapping = existsSync(join(dir, 'judge-work', 'mapping.json')) ? JSON.parse(readFileSync(join(dir, 'judge-work', 'mapping.json'), 'utf8')) : {};
  // judgments: "case|answerKey" -> { meaning, tone_fit, naturalness, variety, fact_errors, reason }
  const judged = new Map();
  const problems = [];
  const rawDir = join(dir, 'judge-work', 'raw');
  for (const f of existsSync(rawDir) ? readdirSync(rawDir) : []) {
    for (const line of readFileSync(join(rawDir, f), 'utf8').split(/\r?\n/).filter((l) => l.trim())) {
      const m = line.match(/^(\S+)\s+([A-Z])\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([0-3])\s*\|\s*(.*)$/);
      const key = m && mapping[m[1]]?.[m[2]];
      if (!m || !key || [3, 4, 5, 6].some((i) => Number(m[i]) > 100)) {
        problems.push(`${f}: ${line.slice(0, 80)}`);
        continue;
      }
      judged.set(`${m[1]}|${key}`, { meaning: +m[3], tone_fit: +m[4], naturalness: +m[5], variety: +m[6], fact_errors: +m[7], reason: m[8] });
    }
  }

  const rows = []; // one per answer
  for (const [lang, cases] of byLang) {
    const defs = new Map(loadCases(lang).map((c) => [c.id, c]));
    for (const [id, answers] of cases) {
      for (const [key, row] of answers) {
        const c = defs.get(id);
        const [arm, model] = key.split('|');
        const j = judged.get(`${id}|${key}`) ?? null;
        if (row.variations && !j && Object.keys(mapping).length) problems.push(`not judged: ${id} ${key}`);
        // A failed or unparsable reply is what the user would see as an error: 0 on everything.
        const failed = !row.variations;
        const auto = failed ? null : autoMetrics(c, row.variations);
        const judge = failed ? { meaning: 0, tone_fit: 0, naturalness: 0, variety: 0, fact_errors: VARIATIONS } : j;
        rows.push({ lang, case: id, tone: c.tone, kind: c.tags?.[0], arm, model, failed, auto, judge, quality: judge ? mean(JUDGE.map((k) => judge[k])) : null, ms: row.ms, in_tokens: row.in_tokens, out_tokens: row.out_tokens, cost_usd: row.cost_usd });
      }
    }
  }

  const agg = (list) => {
    const j = list.filter((r) => r.judge);
    const a = list.filter((r) => r.auto);
    const out = { n: list.length, failed: list.filter((r) => r.failed).length, judged: j.length, quality: r1(mean(j.map((r) => r.quality))) };
    for (const k of JUDGE) out[k] = r1(mean(j.map((r) => r.judge[k])));
    out.rewrites_with_fact_error_pct = j.length ? r1((100 * j.reduce((n, r) => n + r.judge.fact_errors, 0)) / (VARIATIONS * j.length)) : null;
    for (const k of ['count_ok', 'facts_kept', 'language_lock', 'length_fit', 'length_ratio', 'variation_difference', 'change_from_input']) out[`auto_${k}`] = r1(mean(a.map((r) => r.auto[k])));
    out.auto_cliches_added_per_answer = r1(mean(a.filter((r) => r.auto.cliches_added != null).map((r) => r.auto.cliches_added)));
    out.auto_over_app_limit = a.reduce((n, r) => n + r.auto.over_app_limit, 0);
    out.median_ms = median(list.map((r) => r.ms).filter((x) => x != null));
    out.mean_in_tokens = r1(mean(list.map((r) => r.in_tokens).filter((x) => x != null)));
    out.mean_out_tokens = r1(mean(list.map((r) => r.out_tokens).filter((x) => x != null)));
    out.cost_usd_per_1000 = r1(1000 * (mean(list.map((r) => r.cost_usd).filter((x) => x != null)) ?? 0));
    return out;
  };
  const group = (list, f) => {
    const g = new Map();
    for (const r of list) (g.get(f(r)) ?? g.set(f(r), []).get(f(r))).push(r);
    return g;
  };

  const summary = { run: RUN, arms: manifest.arms, variations: VARIATIONS, judge_criteria: JUDGE, problems: problems.length, results: {} };
  let md = `# Tone quality: ${RUN}\n\nPrompt versions (arms): ${Object.entries(manifest.arms).map(([a, v]) => `\`${a}\` = ${v.prompt_ref} (${v.prompt_hash}, system prompt ${v.system_prompt_chars} chars)`).join('; ')}.\n\nEach answer is ${VARIATIONS} rewrites of one input in one tone. Judge scores are 0-100 per answer (RUBRICS.md §3b); **quality** is the plain average of the four. "Fact errors" is the share of single rewrites in which the judge found a fact added, dropped or changed. Auto columns are computed by code.\n`;
  for (const [lang, list] of group(rows, (r) => r.lang)) {
    summary.results[lang] = {};
    md += `\n## ${lang === 'en' ? 'English' : 'Tibetan (provisional: cases and judging not checked by a native speaker)'}\n\n| Arm | Model | Answers | Failed | Quality | Meaning | Tone fit | Naturalness | Variety | Fact errors | Auto: facts kept | Auto: variation difference | Auto: clichés added / answer | Auto: length ratio | Median s | In tokens | $ / 1,000 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
    const answers = group(list, (r) => `${r.arm}|${r.model}`);
    for (const [key, l] of [...answers].sort()) {
      const s = agg(l);
      summary.results[lang][key] = { overall: s, by_tone: {}, by_kind: {} };
      md += `| ${key.split('|')[0]} | ${key.split('|')[1]} | ${s.n} | ${s.failed} | **${s.quality ?? '-'}** | ${s.meaning ?? '-'} | ${s.tone_fit ?? '-'} | ${s.naturalness ?? '-'} | ${s.variety ?? '-'} | ${s.rewrites_with_fact_error_pct ?? '-'}% | ${s.auto_facts_kept} | ${s.auto_variation_difference} | ${s.auto_cliches_added_per_answer ?? '-'} | ${s.auto_length_ratio} | ${(s.median_ms / 1000).toFixed(1)} | ${s.mean_in_tokens} | ${s.cost_usd_per_1000} |\n`;
    }
    md += `\n### Per tone (quality · meaning / tone fit / naturalness / variety · fact errors · auto length ratio)\n\n| Tone | ${[...answers.keys()].sort().map((k) => k.replace('|', ' · ')).join(' | ')} |\n|---|${[...answers.keys()].map(() => '---').join('|')}|\n`;
    for (const tone of TONES) {
      md += `| ${tone} |`;
      for (const [key, l] of [...answers].sort()) {
        const s = agg(l.filter((r) => r.tone === tone));
        summary.results[lang][key].by_tone[tone] = s;
        md += s.n ? ` **${s.quality ?? '-'}** · ${s.meaning}/${s.tone_fit}/${s.naturalness}/${s.variety} · ${s.rewrites_with_fact_error_pct}% · ×${s.auto_length_ratio} |` : ' - |';
      }
      md += '\n';
    }
    for (const [key, l] of answers) for (const [kind, kl] of group(l, (r) => r.kind)) summary.results[lang][key].by_kind[kind] = agg(kl);
  }
  if (problems.length) md += `\n## Problems (${problems.length})\n\n${problems.slice(0, 40).map((p) => `- ${p}`).join('\n')}\n`;
  writeFileSync(join(dir, 'report.md'), md);
  writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2));
  writeFileSync(join(dir, 'answers.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  console.log(md);
  if (problems.length) console.log(`${problems.length} problem(s), see report.md`);
}

if (cmd === 'validate') validate();
else if (cmd === 'run') await run();
else if (cmd === 'queue') queue();
else if (cmd === 'report') report();
else if (import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/').split('/').pop() ?? '')) {
  console.error('usage: tone-quality.mjs validate | run | queue | report  (see the header of this file)');
  process.exit(1);
}
