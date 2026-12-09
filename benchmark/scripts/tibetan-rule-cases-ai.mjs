#!/usr/bin/env node
// The Tibetan rule cases (shared/rule-fixtures/tibetan-rule-cases), three ways: rules only, AI only, and
// AI + rules (what the app does: the model's answer, its known bad habits undone, then the rule engine).
//
//   node benchmark/scripts/tibetan-rule-cases-ai.mjs --run <name> --stage ai     [--model id] [--workers 16] [--limit N]
//   node benchmark/scripts/tibetan-rule-cases-ai.mjs --run <name> --stage score  [--model id]
//
// "ai" calls the model once per case (resumable: finished cases are skipped). "score" needs no network and writes
// results/<run>/report.md, results.json and reviewer-sheet.csv (one row per case, a column per setup).
// The model sees exactly the app's prompt. The API key is read from backend/.env, or from the file named by
// YIGLY_ENV_FILE; it is never printed.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, appendFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { BENCH, REPO, RESULTS } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';
import { readEnv, keyFor } from './lib/env.mjs';
import { loadPrompts, buildMessages } from './lib/prompts.mjs';
import { CALLERS, assertRouting, transient } from './lib/providers.mjs';
import { parseOutput } from './lib/parse.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const RUN = val('--run', null);
const STAGE = val('--stage', null);
if (!RUN || !['ai', 'score'].includes(STAGE)) {
  console.error('usage: tibetan-rule-cases-ai.mjs --run <name> --stage ai|score [--model id] [--workers N] [--limit N]');
  process.exit(1);
}
const WORKERS = Number(val('--workers', 16));
const LIMIT = val('--limit', null) ? Number(val('--limit')) : null;
const MODEL_ID = val('--model', 'deepseek/deepseek-v4.1-flash-1017'); // first step of the app's Tibetan chain
const cfg = JSON.parse(readFileSync(join(BENCH, 'models.json'), 'utf8'));
const found = cfg.models.find((x) => x.id === MODEL_ID);
if (!found) throw new Error(`model ${MODEL_ID} is not in benchmark/models.json`);
const model = { ...cfg.defaults, ...found };
const outDir = join(RESULTS, RUN);
mkdirSync(outDir, { recursive: true });
const answersFile = join(outDir, `${MODEL_ID.replace(/\//g, '__')}.ai.jsonl`);

// ---------- cases ----------
const CASE_DIR = join(REPO, 'shared', 'rule-fixtures', 'tibetan-rule-cases');
const cases = readdirSync(CASE_DIR)
  .filter((f) => f.endsWith('.jsonl'))
  .sort()
  .flatMap((f) => readJsonl(join(CASE_DIR, f)).map((c) => ({ ...c, file: f })))
  .slice(0, LIMIT ?? undefined);

// ---------- the app's rule engine, compiled from backend/src ----------
function loadEngine() {
  const out = mkdtempSync(join(tmpdir(), 'tibetan-engine-'));
  execSync(`npx tsc src/utils/tibetan/engine.ts src/utils/tibetan/model-veto.ts --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`, { cwd: join(REPO, 'backend'), stdio: 'inherit' });
  const req = createRequire(import.meta.url);
  return { ...req(join(out, 'utils', 'tibetan', 'engine.js')), ...req(join(out, 'utils', 'tibetan', 'model-veto.js')) };
}

// ---------- model stage ----------
async function runAi() {
  const env = readEnv();
  if (process.env.YIGLY_ENV_FILE && existsSync(process.env.YIGLY_ENV_FILE)) {
    for (const line of readFileSync(process.env.YIGLY_ENV_FILE, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].trim().replace(/^["'](.*)["']$/, '$1');
    }
  }
  const { prompts } = loadPrompts();
  assertRouting(model);
  const key = keyFor(env, model.provider);
  const done = new Set(readJsonl(answersFile).filter((r) => r.ok).map((r) => r.case));
  const todo = cases.filter((c) => !done.has(c.id));
  console.log(`${MODEL_ID}: ${todo.length} to run (${done.size} done)`);
  let next = 0, okCount = 0, failCount = 0, cost = 0;
  const worker = async () => {
    while (next < todo.length) {
      const c = todo[next++];
      const { system, user } = buildMessages(prompts, { task: 'grammar', language: 'bo', input: c.input });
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
        if (res.ok) {
          const parsed = parseOutput('grammar', res.text);
          const text = parsed?.parsed?.text ?? parsed?.text ?? null;
          if (typeof text === 'string' && text.trim()) { row = { case: c.id, ok: true, text, ms: res.ms, cost_usd: res.cost_usd ?? null, attempts: attempt }; break; }
          row = { case: c.id, ok: false, error: 'unparseable answer', attempts: attempt };
        } else {
          row = { case: c.id, ok: false, error: res.error, status: res.status, attempts: attempt };
          if (res.status && !transient(res)) break;
        }
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
      appendFileSync(answersFile, JSON.stringify(row) + '\n');
      if (row.ok) { okCount++; cost += row.cost_usd ?? 0; } else failCount++;
      if ((okCount + failCount) % 100 === 0) console.log(`  ${okCount + failCount}/${todo.length} (${failCount} failed, $${cost.toFixed(3)})`);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  console.log(`${MODEL_ID}: done, ${okCount} ok, ${failCount} failed, $${cost.toFixed(3)}`);
}

// ---------- scoring ----------
const trimWs = (s) => s.replace(/\s+$/u, '').replace(/^\s+/u, '');

/**
 * What the user ends up with, judged on the final text and the cards shown (not on which rule did it):
 *   right   : the text equals the expected answer (for a flag case: a card offers it, or the text already is it)
 *   flagged : (fix/flag cases) the text is unchanged but a card points at the spot; counts as half
 *   missed  : the text is unchanged and nothing points at it
 *   wrong   : the text was changed into something other than the expected answer
 *   noisy   : (keep cases) text unchanged but a card is shown on correct text
 *   harm    : (keep cases) correct text was changed
 *   check   : a flag case with no answer key (the rule only points at the problem) whose text the AI changed; a reviewer decides
 */
function verdict(c, out) {
  if (!out) return 'failed';
  const text = trimWs(out.text), input = trimWs(c.input), want = trimWs(c.expected);
  const flags = out.flags ?? [];
  if (c.kind === 'keep') {
    if (text !== input) return 'harm';
    return flags.length ? 'noisy' : 'right';
  }
  if (text === want) return 'right';
  if (c.kind === 'flag' && want === input) return 'check';
  if (text !== input) return 'wrong';
  if (!flags.length) return 'missed';
  if (c.kind === 'flag' && want === input) return 'right'; // the rule only points at it
  const offers = flags.some((f) => (f.options?.length ? f.options : [f.replacement]).some((o) => trimWs(out.text.slice(0, f.start) + o + out.text.slice(f.end)) === want));
  return offers ? 'right' : 'flagged';
}
const points = { right: 1, check: 0.5, flagged: 0.5, noisy: 0.5, missed: 0, wrong: 0, harm: 0, failed: 0 };

/** 95% Wilson interval, in percent. */
function wilson(k, n) {
  if (!n) return [0, 0];
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d, half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, 100 * (mid - half)), Math.min(100, 100 * (mid + half))];
}

function confidence(vr, va) {
  if (vr === 'right' && va === 'right') return 'high';
  if (vr === 'right' || va === 'right') return 'medium';
  return 'low';
}

const csvCell = (s) => (/[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s));

function score() {
  const engine = loadEngine();
  const rules = (t) => engine.runTibetanRules(t);
  const ai = Object.fromEntries(readJsonl(answersFile).filter((r) => r.ok).map((r) => [r.case, r.text]));
  const setups = {
    'Rules only': (c) => rules(c.input),
    'AI only': (c) => (ai[c.id] == null ? null : { text: ai[c.id], flags: [] }),
    'AI + rules (app)': (c) => {
      if (ai[c.id] == null) return null;
      const vetoed = engine.vetoModelEdits(c.input, ai[c.id]);
      const ruled = engine.runTibetanRules(vetoed.text);
      // undone edits the app still offers as a card (the optional ergative, CASE-25); offsets are in the input,
      // which is the same as the output wherever no correction was made
      const cards = (vetoed.suggestions ?? []).map((s) => ({ ruleId: s.ruleId, action: 'flag', start: s.start, end: s.end, replacement: s.replacement, options: [s.replacement] }));
      return { ...ruled, flags: [...ruled.flags, ...cards] };
    },
  };
  const names = Object.keys(setups);
  const rows = cases.map((c) => {
    const outs = Object.fromEntries(names.map((n) => [n, setups[n](c)]));
    const v = Object.fromEntries(names.map((n) => [n, verdict(c, outs[n])]));
    return { c, outs, v, conf: confidence(v['Rules only'], v['AI + rules (app)']) };
  });

  const confirmed = (c) => c.status === 'ok' || c.source === 'reviewer';
  const groups = [
    ['All cases', () => true],
    ['Confirmed by a native speaker', (c) => confirmed(c)],
    ['From the reviewed benchmark', (c) => c.source === 'benchmark'],
    ['Written by Claude (draft)', (c) => c.source === 'claude-draft'],
    ['Fix cases (rule should change the text)', (c) => c.kind === 'fix'],
    ['Flag cases (rule should show a card)', (c) => c.kind === 'flag'],
    ['Keep cases (correct text, leave it)', (c) => c.kind === 'keep'],
  ];
  const fmt = (x) => x.toFixed(1);
  const summarize = (subset, n) => {
    const k = subset.filter((r) => r.v[n] === 'right').length;
    const pts = subset.reduce((s, r) => s + points[r.v[n]], 0);
    const [lo, hi] = wilson(k, subset.length);
    return { right: k, n: subset.length, pct: subset.length ? (100 * k) / subset.length : 0, lo, hi, score: subset.length ? (100 * pts) / subset.length : 0 };
  };

  const md = [`# Tibetan rule cases: rules only vs AI + rules (${RUN})`, '',
    `Model: ${MODEL_ID} (first step of the app's Tibetan chain), with the app's grammar prompt and Tibetan checklist.`,
    `${cases.length} cases; ${Object.keys(ai).length} AI answers.`, '',
    '**Right** = the user ends up with the expected answer (for a card: the card offers it). **Score** counts a card that points at the right spot without the right option, or a card on correct text, as half.',
    '**95% range** = where the true right-rate probably lies, given how many cases there are (fewer cases → wider range).',
    '**Harm** = correct text (keep case) that came back changed. **AI changed, no answer key** = a card case where the rule only points at the problem, and the AI rewrote that spot; counted as half until a reviewer says if the AI was right.', ''];
  const result = { run: RUN, model: MODEL_ID, groups: {}, byRule: {}, cases: [] };
  for (const [title, pred] of groups) {
    const subset = rows.filter((r) => pred(r.c));
    if (!subset.length) continue;
    md.push(`## ${title} (${subset.length})`, '', '| Setup | Right | 95% range | Score | Missed | Wrong change | Harm | Card on correct text | AI changed, no answer key | No AI answer |', '|---|---|---|---|---|---|---|---|---|---|');
    result.groups[title] = {};
    for (const n of names) {
      const s = summarize(subset, n);
      const cnt = (v) => subset.filter((r) => r.v[n] === v).length;
      result.groups[title][n] = { ...s, missed: cnt('missed'), wrong: cnt('wrong'), harm: cnt('harm'), noisy: cnt('noisy'), check: cnt('check'), flagged: cnt('flagged'), failed: cnt('failed') };
      md.push(`| ${n} | ${s.right}/${s.n} (${fmt(s.pct)}%) | ${fmt(s.lo)}–${fmt(s.hi)}% | ${fmt(s.score)} | ${cnt('missed') + cnt('flagged')} | ${cnt('wrong')} | ${cnt('harm')} | ${cnt('noisy')} | ${cnt('check')} | ${cnt('failed')} |`);
    }
    md.push('');
  }
  // confidence
  const confCount = (lvl) => rows.filter((r) => r.conf === lvl).length;
  md.push('## How sure are we, case by case', '',
    '| Confidence | Meaning | Cases |', '|---|---|---|',
    `| High | rules alone and AI + rules both give the expected answer | ${confCount('high')} |`,
    `| Medium | only one of the two gives it | ${confCount('medium')} |`,
    `| Low | neither gives it: either a gap in Yigly, or the expected answer is wrong; a reviewer should look first | ${confCount('low')} |`, '');
  // by rule
  md.push('## By rule', '', `| Rule | Cases | ${names.join(' | ')} |`, `|---|---|${names.map(() => '---').join('|')}|`);
  for (const rule of [...new Set(rows.map((r) => r.c.rule))].sort()) {
    const subset = rows.filter((r) => r.c.rule === rule);
    result.byRule[rule] = Object.fromEntries(names.map((n) => [n, summarize(subset, n)]));
    md.push(`| ${rule} | ${subset.length} | ${names.map((n) => { const s = result.byRule[rule][n]; return `${s.right}/${s.n}`; }).join(' | ')} |`);
  }
  md.push('');
  // where AI + rules is worse than rules alone (the AI broke something the rules had right)
  const worse = rows.filter((r) => r.v['Rules only'] === 'right' && r.v['AI + rules (app)'] !== 'right');
  md.push(`## Rules had it right, AI + rules did not (${worse.length})`, '');
  for (const r of worse.slice(0, 80)) md.push(`- **${r.c.id}** (${r.c.rule}, ${r.c.kind}): ${r.v['AI + rules (app)']}`, `  - input: ${r.c.input}`, `  - want: ${r.c.expected}`, `  - AI + rules: ${r.outs['AI + rules (app)']?.text ?? '(no answer)'}`);
  if (worse.length > 80) md.push(`- … ${worse.length - 80} more in results.json`);
  md.push('');
  const lows = rows.filter((r) => r.conf === 'low');
  md.push(`## Low confidence: neither setup gives the expected answer (${lows.length})`, '');
  for (const r of lows.slice(0, 80)) md.push(`- **${r.c.id}** (${r.c.rule}, ${r.c.kind}, ${r.c.source}/${r.c.status}): rules ${r.v['Rules only']}, AI + rules ${r.v['AI + rules (app)']}`, `  - input: ${r.c.input}`, `  - want: ${r.c.expected}`, `  - rules: ${r.outs['Rules only']?.text}`, `  - AI + rules: ${r.outs['AI + rules (app)']?.text ?? '(no answer)'}`);
  if (lows.length > 80) md.push(`- … ${lows.length - 80} more in results.json`);

  result.cases = rows.map((r) => ({ id: r.c.id, rule: r.c.rule, kind: r.c.kind, source: r.c.source, status: r.c.status, input: r.c.input, expected: r.c.expected, confidence: r.conf, ...Object.fromEntries(names.flatMap((n) => [[`${n}: text`, r.outs[n]?.text ?? null], [`${n}: verdict`, r.v[n]]])) }));
  writeFileSync(join(outDir, 'report.md'), md.join('\n') + '\n');
  writeFileSync(join(outDir, 'results.json'), JSON.stringify(result, null, 1));
  const head = ['id', 'rule', 'kind', 'source', 'status', 'why (the rule)', 'input', 'expected answer',
    'Rules only gives', 'Rules only verdict', 'AI + rules gives', 'AI + rules verdict', 'Our confidence',
    'Is the expected answer right? (yes/no)', 'Right answer if no', 'How sure are you? (1-5)', 'Notes'];
  const order = { low: 0, medium: 1, high: 2 };
  const sheet = [...rows].sort((a, b) => order[a.conf] - order[b.conf] || a.c.id.localeCompare(b.c.id)).map((r) => [
    r.c.id, r.c.rule, r.c.kind, r.c.source, r.c.status, r.c.why, r.c.input, r.c.expected,
    r.outs['Rules only']?.text ?? '', r.v['Rules only'], r.outs['AI + rules (app)']?.text ?? '', r.v['AI + rules (app)'], r.conf, '', '', '', '',
  ].map(csvCell).join(','));
  writeFileSync(join(outDir, 'reviewer-sheet.csv'), '﻿' + [head.join(','), ...sheet].join('\n') + '\n');
  console.log(md.slice(0, 60).join('\n'));
}

if (STAGE === 'score') score();
else await runAi();
