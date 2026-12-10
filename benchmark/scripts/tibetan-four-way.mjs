#!/usr/bin/env node
// Tibetan grammar, four ways: rules only, AI only, AI then rules, rules then AI (then rules).
//
//   node benchmark/scripts/tibetan-four-way.mjs --run <name> --stage ai        [--models a,b] [--files f1,f2] [--workers 16] [--limit N]
//   node benchmark/scripts/tibetan-four-way.mjs --run <name> --stage rules-ai  ...
//   node benchmark/scripts/tibetan-four-way.mjs --run <name> --stage score     ...
//
// Options for the cost study (docs/ai-models/TIBETAN-COST-ACCURACY.md):
//   --host <tag>      one OpenRouter host instead of the model's pinned one (e.g. cohere/fp8), no fallback
//   --prompt <file>   a prompt variant: an .mjs file exporting `system` (and optionally `human` with {text});
//                     replaces the app's grammar system prompt + Tibetan checklist in every grammar call
//   --tag <name>      label for the saved answers when --host or --prompt is used (files <model>.<tag>.<stage>.jsonl)
//   --reviewed-only   only the 734 reviewed cases
//
// Stages "ai" and "rules-ai" call the model (resumable: finished cases are skipped) and can run at the same
// time in two processes. "ai" sends the user's text; "rules-ai" sends the text after the rule engine's safe
// fixes. "score" needs no network: it applies the engine to the saved answers and writes
// results/<run>/four-way.md and .json.
//
// The model sees exactly the app's prompt (grammar system prompt + Tibetan checklist). The API key is read
// from backend/.env, or from the file named by YIGLY_ENV_FILE; it is never printed.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { BENCH, REPO, RESULTS } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';
import { readEnv, keyFor } from './lib/env.mjs';
import { loadPrompts, buildMessages } from './lib/prompts.mjs';
import { CALLERS, assertRouting, transient } from './lib/providers.mjs';
import { parseOutput } from './lib/parse.mjs';
import { norm, grammarDetection } from './lib/metrics.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const RUN = val('--run', null);
const STAGE = val('--stage', null);
if (!RUN || !['ai', 'rules-ai', 'hint', 'pick', 'score'].includes(STAGE)) {
  console.error('usage: tibetan-four-way.mjs --run <name> --stage ai|rules-ai|hint|pick|score [--models a,b] [--files f1,f2] [--workers N] [--limit N]');
  process.exit(1);
}
const WORKERS = Number(val('--workers', 16));
const LIMIT = val('--limit', null) ? Number(val('--limit')) : null;
const DEFAULT_FILES = [join(BENCH, 'data', 'grammar', 'bo.jsonl'), join(BENCH, 'research', 'tibetan-engine', 'cases', 'grammar-bo-draft-2026-11-09.jsonl')];
const FILES = (val('--files', null)?.split(',') ?? DEFAULT_FILES).filter((f) => existsSync(f));
const MODEL_IDS = (val('--models', 'deepseek/deepseek-v4.1-flash-1017')).split(',');
const HOST = val('--host', null);
const PROMPT_FILE = val('--prompt', null);
const TAG = val('--tag', null);
if ((HOST || PROMPT_FILE) && !TAG) {
  console.error('--host and --prompt need --tag, so their answers are saved apart from the app answers');
  process.exit(1);
}
const cfg = JSON.parse(readFileSync(join(BENCH, 'models.json'), 'utf8'));
const models = MODEL_IDS.map((id) => {
  const m = cfg.models.find((x) => x.id === id);
  if (!m) throw new Error(`model ${id} is not in benchmark/models.json`);
  return { ...cfg.defaults, ...m, ...(HOST ? { openrouterProvider: { order: [HOST], allow_fallbacks: false } } : {}) };
});
/** The prompt variant (--prompt), or null for the app's prompt. */
const variant = PROMPT_FILE ? await import(pathToFileURL(resolve(PROMPT_FILE)).href) : null;
const outDir = join(RESULTS, RUN, 'four-way');
mkdirSync(outDir, { recursive: true });
const fileOf = (model, stage) => join(outDir, `${model.id.replace(/\//g, '__')}${TAG ? `.${TAG}` : ''}.${stage}.jsonl`);

// ---------- the app's rule engine, compiled from backend/src ----------
function loadEngine() {
  const out = mkdtempSync(join(tmpdir(), 'tibetan-engine-'));
  execSync(`npx tsc src/utils/tibetan/engine.ts src/utils/tibetan/model-veto.ts src/utils/tibetan/ai-choice.ts --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`, { cwd: join(REPO, 'backend'), stdio: 'inherit' });
  const req = createRequire(import.meta.url);
  return { ...req(join(out, 'utils', 'tibetan', 'engine.js')), ...req(join(out, 'utils', 'tibetan', 'model-veto.js')), ...req(join(out, 'utils', 'tibetan', 'ai-choice.js')) };
}
const engine = loadEngine();
const rules = (t) => engine.runTibetanRules(t);
/** What the app does with a model answer: undo the model's known bad habits, then run the rules. */
const afterModel = (sent, answer) => engine.runTibetanRules(engine.vetoModelEdits(sent, answer).text);

const answerCache = new Map();
/** The saved first answers of a model ("ai" stage), by case id. */
const aiAnswers = (model) => {
  if (!answerCache.has(model.id)) answerCache.set(model.id, Object.fromEntries(readJsonl(fileOf(model, 'ai')).filter((r) => r.ok).map((r) => [r.case, r.text])));
  return answerCache.get(model.id);
};
/** "AI, then rules", then the model's picks applied; the possible issues it kept stay as cards. */
const withPicks = (c, first, choices) => {
  const after = afterModel(c.input, first);
  const spots = engine.choiceSpots(after.text, after.flags);
  const picked = engine.applyChoices(after.text, spots, choices ?? []);
  if (!picked.applied.length) return after;
  // the picks can make a new rule apply (a particle after a changed verb): run the rules once more
  const again = rules(picked.text);
  return { text: again.text, flags: again.flags };
};
const cases = FILES.flatMap((f) => readJsonl(f).map((c) => ({ ...c, set: basename(f) === 'bo.jsonl' ? 'reviewed' : 'draft' })))
  .filter((c) => !args.includes('--reviewed-only') || c.set === 'reviewed')
  .slice(0, LIMIT ?? undefined);

// ---------- model stages ----------
/** Tokens and host of one call, kept for the cost per counted word. */
const usageOf = (res) => ({ in_tokens: res.in_tokens ?? null, cached_tokens: res.cached_tokens ?? 0, out_tokens: res.out_tokens ?? null, reasoning_tokens: res.reasoning_tokens ?? 0, host: res.provider_route ?? null });
async function runStage(stage) {
  const env = readEnv();
  if (process.env.YIGLY_ENV_FILE && existsSync(process.env.YIGLY_ENV_FILE)) {
    for (const line of readFileSync(process.env.YIGLY_ENV_FILE, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].trim().replace(/^["'](.*)["']$/, '$1');
    }
  }
  const { prompts } = loadPrompts();
  for (const model of models) {
    assertRouting(model);
    const key = keyFor(env, model.provider);
    const file = fileOf(model, stage);
    const done = new Set(readJsonl(file).filter((r) => r.ok).map((r) => r.case));
    const todo = cases.filter((c) => !done.has(c.id));
    console.log(`${model.id} ${stage}: ${todo.length} to run (${done.size} done)`);
    let next = 0, okCount = 0, failCount = 0, cost = 0;
    const worker = async () => {
      while (next < todo.length) {
        const c = todo[next++];
        // ai: the user's text. rules-ai: the text after the rules' safe fixes. hint: that text plus the rules'
        // possible issues and their options. pick: a second request after "AI, then rules", asking only which
        // option of each remaining possible issue is right (no call when there is none).
        let sent = stage === 'ai' ? c.input : rules(c.input).text;
        let spots = null;
        let { system, user } = buildMessages(prompts, { ...c, task: 'grammar', language: 'bo', input: sent });
        if (variant) {
          system = variant.system;
          if (variant.human) user = variant.human.replace('{text}', sent);
        }
        if (stage === 'hint') {
          const r = rules(c.input);
          user += engine.choiceHint(engine.choiceSpots(r.text, r.flags));
        }
        if (stage === 'pick') {
          const first = aiAnswers(model)[c.id];
          if (first == null) { appendFileSync(file, JSON.stringify({ case: c.id, ok: false, error: 'no first answer' }) + '\n'); failCount++; continue; }
          const after = afterModel(c.input, first);
          sent = after.text;
          spots = engine.choiceSpots(after.text, after.flags);
          if (!spots.length) { appendFileSync(file, JSON.stringify({ case: c.id, ok: true, sent, choices: [], cost_usd: 0 }) + '\n'); okCount++; continue; }
          system = engine.CHOICE_SYSTEM_PROMPT;
          user = engine.choiceUserMessage(after.text, spots);
        }
        let row = null;
        for (let attempt = 1; attempt <= 4; attempt++) {
          const ctl = new AbortController();
          const timer = setTimeout(() => ctl.abort(), model.timeoutMs);
          let res;
          try {
            res = await CALLERS[model.provider]({ key, model: model.id, system, user, temperature: model.temperature, maxOutputTokens: model.maxOutputTokens, signal: ctl.signal, reasoningEffort: model.reasoningEffort ?? null, routing: model.openrouterProvider ?? null });
          } catch (e) {
            res = { ok: false, error: String(e?.message ?? e), status: 0 };
          } finally {
            clearTimeout(timer);
          }
          if (res.ok && stage === 'pick') {
            const choices = engine.parseChoices(String(res.text), spots.length);
            if (choices) { row = { case: c.id, ok: true, sent, choices, ms: res.ms, cost_usd: res.cost_usd ?? null, ...usageOf(res), attempts: attempt }; break; }
            row = { case: c.id, ok: false, sent, error: 'unparseable choices', raw: String(res.text).slice(0, 300), attempts: attempt };
          } else if (res.ok) {
            const parsed = parseOutput('grammar', res.text);
            const text = parsed?.parsed?.text ?? parsed?.text ?? null;
            if (typeof text === 'string' && text.trim()) { row = { case: c.id, ok: true, sent, text, ms: res.ms, cost_usd: res.cost_usd ?? null, ...usageOf(res), attempts: attempt }; break; }
            row = { case: c.id, ok: false, sent, error: 'unparseable answer', raw: String(res.text).slice(0, 300), attempts: attempt };
          } else {
            row = { case: c.id, ok: false, sent, error: res.error, status: res.status, attempts: attempt };
            if (res.status && !transient(res) && res.status !== 0) break;
          }
          await new Promise((r) => setTimeout(r, 1500 * attempt));
        }
        appendFileSync(file, JSON.stringify(row) + '\n');
        if (row.ok) { okCount++; cost += row.cost_usd ?? 0; } else failCount++;
        if ((okCount + failCount) % 100 === 0) console.log(`  ${model.id} ${stage}: ${okCount + failCount}/${todo.length} (${failCount} failed, $${cost.toFixed(3)})`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(WORKERS, model.maxConcurrent ? Math.max(model.maxConcurrent, WORKERS) : WORKERS) }, worker));
    console.log(`${model.id} ${stage}: done, ${okCount} ok, ${failCount} failed, $${cost.toFixed(3)}`);
  }
}

// ---------- scoring ----------
function goldSpans(c) {
  let work = c.input;
  const done = [];
  return c.errors.map((e) => {
    const at = e.wrong === '' ? -1 : work.indexOf(e.wrong);
    if (at < 0) return null;
    const shift = done.filter((d) => d.at < at).reduce((s, d) => s + d.delta, 0);
    work = work.slice(0, at) + e.right + work.slice(at + e.wrong.length);
    done.push({ at, delta: e.right.length - e.wrong.length });
    return { start: at - shift, end: at - shift + e.wrong.length };
  });
}

/** Per gold error: 'fixed', 'flagged' (still wrong, but a flag sits on it) or 'missed'. */
function judge(c, out, flags) {
  const spans = goldSpans(c);
  let prevEnd = 0;
  return c.errors.map((e, j) => {
    const g = spans[j];
    if (!g) return 'missed';
    const before = c.input.slice(Math.max(prevEnd, g.start - 6), g.start);
    prevEnd = g.end;
    if (out.includes(before + e.right) && (e.wrong === e.right || !out.includes(before + e.wrong) || (before + e.right).includes(before + e.wrong))) return 'fixed';
    const at = out.indexOf(before + e.wrong);
    if (at >= 0) {
      const s0 = at + before.length, s1 = s0 + e.wrong.length;
      if (flags.some((x) => x.start < s1 + 1 && s0 < x.end + 1 && (!(x.options?.length) || x.options.some((o) => (out.slice(0, x.start) + o + out.slice(x.end)).includes(before + e.right))))) return 'flagged';
    }
    return 'missed';
  });
}

function score() {
  const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) : '–');
  const result = { run: RUN, models: {} };
  const md = [`# Tibetan grammar four ways (${RUN})`, '',
    `Cases: ${cases.filter((c) => c.set === 'reviewed').length} reviewed + ${cases.filter((c) => c.set === 'draft').length} draft (draft cases are not yet checked by a native speaker).`,
    `"Found" = share of the planted errors fixed. "+ flagged" adds errors the rules point at as a possible issue without changing the text.`,
    `"Exact" = the whole answer equals the answer key. "Harm" = already-correct texts that came back changed. "Precision" = share of the edits that were needed. Failed model answers count as nothing fixed.`, ''];
  for (const model of models) {
    const ai = Object.fromEntries(readJsonl(fileOf(model, 'ai')).filter((r) => r.ok).map((r) => [r.case, r.text]));
    const rai = Object.fromEntries(readJsonl(fileOf(model, 'rules-ai')).filter((r) => r.ok).map((r) => [r.case, r.text]));
    const hint = Object.fromEntries(readJsonl(fileOf(model, 'hint')).filter((r) => r.ok).map((r) => [r.case, r.text]));
    const pick = Object.fromEntries(readJsonl(fileOf(model, 'pick')).filter((r) => r.ok).map((r) => [r.case, r.choices]));
    const configs = {
      'Rules only': (c) => rules(c.input),
      'AI only': (c) => (ai[c.id] == null ? null : { text: ai[c.id], flags: [] }),
      'AI, then rules': (c) => (ai[c.id] == null ? null : afterModel(c.input, ai[c.id])),
      'Rules, then AI': (c) => (rai[c.id] == null ? null : { text: rai[c.id], flags: [] }),
      'Rules, then AI, then rules': (c) => (rai[c.id] == null ? null : afterModel(rules(c.input).text, rai[c.id])),
    };
    if (Object.keys(hint).length) configs['Rules, then AI with the options, then rules'] = (c) => (hint[c.id] == null ? null : afterModel(rules(c.input).text, hint[c.id]));
    if (Object.keys(pick).length) configs['AI, then rules, then AI picks an option'] = (c) => (ai[c.id] == null || pick[c.id] == null ? null : withPicks(c, ai[c.id], pick[c.id]));
    result.models[model.id] = {};
    for (const set of ['reviewed', 'draft', 'all']) {
      const subset = cases.filter((c) => set === 'all' || c.set === set);
      if (!subset.length) continue;
      const rows = [];
      const bySub = {};
      for (const [name, fn] of Object.entries(configs)) {
        let exact = 0, gold = 0, fixed = 0, flagged = 0, harm = 0, clean = 0, failed = 0, flagsOnClean = 0;
        const precision = [];
        for (const c of subset) {
          const r = fn(c);
          if (!c.errors.length) {
            clean++;
            if (!r) { failed++; continue; }
            if (norm(r.text) !== norm(c.expected)) harm++;
            flagsOnClean += r.flags.length;
            if (norm(r.text) === norm(c.expected)) exact++;
            continue;
          }
          gold += c.errors.length;
          if (!r) { failed++; c.errors.forEach((e) => { ((bySub[e.subtype] ??= {})[name] ??= { n: 0, fixed: 0, flagged: 0 }).n++; }); continue; }
          if (norm(r.text) === norm(c.expected)) exact++;
          precision.push(grammarDetection(c.input, c.expected, c.errors, r.text).precision);
          judge(c, r.text, r.flags).forEach((v, j) => {
            const b = ((bySub[c.errors[j].subtype] ??= {})[name] ??= { n: 0, fixed: 0, flagged: 0 });
            b.n++;
            if (v === 'fixed') { fixed++; b.fixed++; } else if (v === 'flagged') { flagged++; b.flagged++; }
          });
        }
        const row = { config: name, cases: subset.length, exact: +pct(exact, subset.length), found: +pct(fixed, gold), foundOrFlagged: +pct(fixed + flagged, gold), precision: +(100 * (precision.reduce((a, b) => a + b, 0) / Math.max(1, precision.length))).toFixed(1), harm, clean, flagsOnClean, failed };
        rows.push(row);
      }
      result.models[model.id][set] = { rows, bySub };
      md.push(`## ${model.id} — ${set} (${subset.length} cases)`, '',
        `| Setup | Found | Found + flagged | Exact | Precision | Harm (of ${rows[0].clean} correct texts) | Flags on correct texts | Failed answers |`, `|---|---|---|---|---|---|---|---|`,
        ...rows.map((r) => `| ${r.config} | ${r.found}% | ${r.foundOrFlagged}% | ${r.exact}% | ${r.precision}% | ${r.harm} | ${r.flagsOnClean} | ${r.failed} |`), '');
      const names = Object.keys(configs);
      md.push(`| Kind of mistake | Errors | ${names.join(' | ')} |`, `|---|---|${names.map(() => '---').join('|')}|`,
        ...Object.entries(bySub).sort((a, b) => (Object.values(b[1])[0]?.n ?? 0) - (Object.values(a[1])[0]?.n ?? 0)).map(([k, v]) => `| ${k} | ${Object.values(v)[0]?.n ?? 0} | ${names.map((n) => (v[n] ? `${pct(v[n].fixed, v[n].n)}%${v[n].flagged ? ` (+${pct(v[n].flagged, v[n].n)}% flagged)` : ''}` : '–')).join(' | ')} |`), '');
    }
  }
  writeFileSync(join(RESULTS, RUN, 'four-way.md'), md.join('\n'));
  writeFileSync(join(RESULTS, RUN, 'four-way.json'), JSON.stringify(result, null, 1));
  console.log(md.join('\n'));
}

if (STAGE === 'score') score();
else await runStage(STAGE);
