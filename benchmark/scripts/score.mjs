#!/usr/bin/env node
// Computes the automatic rubric criteria for every output in a run and writes
// the judge queue for the judged criteria. See RUBRICS.md and FLOW.md.
//
//   node benchmark/scripts/score.mjs --run <name>

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { runDir } from './lib/paths.mjs';
import { loadDatasets, seededShuffle } from './lib/data.mjs';
import { readJsonl } from './lib/jsonl.mjs';
import { chrF, languageLock, tibetanFaults, preservation, grammarDetection, minimalEdit, patternRemoval, lengthRatio, norm, JUDGED_PATTERNS } from './lib/metrics.mjs';

const args = process.argv.slice(2);
const RUN = args.includes('--run') ? args[args.indexOf('--run') + 1] : null;
if (!RUN) {
  console.error('usage: score.mjs --run <name>');
  process.exit(1);
}
const dir = runDir(RUN);
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

// Cases, keyed by id, exactly the ones the run used.
const caseIds = new Set(manifest.datasets.flatMap((d) => d.case_ids));
const datasets = loadDatasets({ ids: caseIds });
const byId = new Map(datasets.flatMap((d) => d.cases.map((c) => [c.id, c])));

const scriptOf = (c) => (c.task === 'translation' ? c.target_lang : c.language);

/** Blind answer labels: A..Z, then AA, AB, … (a run can have more than 26 models). */
function blindLabel(i) {
  return i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26));
}

/** Automatic criteria for one output row. Returns { scores, flags }. */
function autoScore(c, row) {
  const flags = [];
  if (!row.ok || !row.parsed) return { scores: {}, flags: ['format_failure'], total_cap: 0 };
  const out = row.parsed.text ?? '';
  const script = scriptOf(c);
  const lock = languageLock(out, script);
  const faults = script === 'bo' ? tibetanFaults(out) : [];
  const lockOrtho = Math.max(0, lock === 100 ? 100 - 25 * faults.length : lock);
  if (lock === 0) flags.push('language_lock_failure');
  const s = {};
  switch (c.task) {
    case 'grammar': {
      const clean = c.errors.length === 0;
      if (clean) {
        s.G4 = norm(out) === norm(c.input) ? 100 : 0;
      } else {
        s.G1 = norm(out) === norm(c.expected) ? 100 : 0;
        const d = grammarDetection(c.input, c.expected, c.errors, out);
        s.G2 = Math.round(100 * d.recall);
        s.G3 = Math.round(100 * d.precision);
        s.G7 = minimalEdit(out, c.expected);
      }
      s.G6 = lockOrtho;
      break;
    }
    case 'translation':
      s.T3 = +chrF(out, c.reference).toFixed(1);
      s.T4 = Math.round(100 * preservation(out, c.must_preserve));
      s.T5 = lockOrtho;
      break;
    case 'tone': {
      s.N3 = Math.round(100 * preservation(out, c.must_preserve));
      s.N5 = lockOrtho;
      const r = lengthRatio(out, c.input);
      s.N6 = c.tone === 'shorter' ? (r <= 0.7 ? 100 : r <= 0.9 ? 50 : 0) : c.tone === 'longer' ? (r >= 1.3 ? 100 : r >= 1.1 ? 50 : 0) : r >= 0.5 && r <= 2 ? 100 : 50;
      break;
    }
    case 'humanize': {
      const pr = patternRemoval(out, c.ai_patterns, c.language);
      if (pr !== null) s.H2 = Math.round(100 * pr);
      s.H4 = Math.round(100 * preservation(out, c.must_preserve));
      s.H6 = lockOrtho;
      const r = lengthRatio(out, c.input);
      s.H7 = c.voice === 'concise' ? (r >= 0.3 && r <= 0.8 ? 100 : r <= 1 ? 50 : 0) : r >= 0.7 && r <= 1.3 ? 100 : r >= 0.5 && r <= 1.5 ? 50 : 0;
      break;
    }
  }
  if (faults.length) flags.push(...faults.map((f) => `bo_${f}`));
  return { scores: s, flags, total_cap: lock === 0 ? 20 : 100 };
}

// ---------- score every output ----------
const outputsDir = join(dir, 'outputs');
const modelDirs = existsSync(outputsDir) ? readdirSync(outputsDir) : [];
const scored = []; // { model, case, scores, flags, cap, ms, cost }
for (const md of modelDirs) {
  for (const f of readdirSync(join(outputsDir, md)).filter((x) => x.endsWith('.jsonl'))) {
    for (const row of readJsonl(join(outputsDir, md, f))) {
      const c = byId.get(row.case);
      if (!c) continue;
      const a = autoScore(c, row);
      scored.push({ model: row.model, case: c.id, dataset: c._dataset, task: c.task, bucket: c._bucket, review_status: c.review_status, ok: !!row.parsed, scores: a.scores, flags: a.flags, total_cap: a.total_cap, ms: row.ms, attempts: row.attempts, cost_usd: row.cost_usd, cost_source: row.cost_source ?? null, list_price_usd: row.list_price_usd ?? null, in_tokens: row.in_tokens ?? null, out_tokens: row.out_tokens ?? null, reasoning_tokens: row.reasoning_tokens ?? null, answer_tokens: row.answer_tokens ?? (row.out_tokens == null ? null : row.out_tokens - (row.reasoning_tokens ?? 0)), out_tokens_per_s: row.out_tokens_per_s ?? null, provider_route: row.provider_route ?? null });
    }
  }
}
mkdirSync(join(dir, 'scores'), { recursive: true });
// Write scores grouped per model/dataset (overwrite: scoring is deterministic).
const groups = new Map();
for (const r of scored) {
  const k = `${r.model.replace(/\//g, '__')}/${r.dataset}.jsonl`;
  (groups.get(k) ?? groups.set(k, []).get(k)).push(r);
}
for (const [k, rows] of groups) {
  mkdirSync(join(dir, 'scores', k.split('/')[0]), { recursive: true });
  writeFileSync(join(dir, 'scores', k), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}

// ---------- judge queue ----------
// One line per case: the inputs a judge needs + every model's output under a blind label.
// Labels are shuffled per case with a seed derived from the case id; the mapping is saved
// separately so report.mjs can map judgments back to models.
// Judge rubric v2 (JUDGE_GUIDE.md): the judge scores its own criteria on every answer,
// independently of the automatic ones.
const JUDGED = {
  grammar: ['JG1', 'JG2', 'JG3', 'JG4'],
  translation: ['T1', 'T2', 'T6'],
  tone: ['JT1', 'JT2', 'JT3', 'JT4'],
  humanize: ['JH1', 'JH2', 'JH3', 'JH4', 'JH5'],
};
const hash = (s) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
mkdirSync(join(dir, 'judge-queue'), { recursive: true });
const mapping = {};
const byCase = new Map();
for (const r of scored) (byCase.get(r.case) ?? byCase.set(r.case, []).get(r.case)).push(r);
const queues = new Map();
for (const [caseId, rows] of byCase) {
  const c = byId.get(caseId);
  const outputs = rows.filter((r) => r.ok);
  if (!outputs.length) continue;
  const order = seededShuffle(outputs, hash(caseId));
  const labels = order.map((_, i) => blindLabel(i));
  mapping[caseId] = Object.fromEntries(order.map((r, i) => [labels[i], r.model]));
  const candidates = order.map((r, i) => {
    const text = readJsonl(join(outputsDir, r.model.replace(/\//g, '__'), `${c._dataset}.jsonl`)).find((x) => x.case === caseId)?.parsed?.text ?? '';
    const auto = r.scores;
    return { label: labels[i], text, auto_flags: r.flags, auto: auto };
  });
  const line = {
    case: caseId,
    task: c.task,
    dataset: c._dataset,
    bucket: c._bucket,
    judged_criteria: JUDGED[c.task],
    input: c.input,
    ...(c.expected !== undefined ? { expected: c.expected, errors: c.errors } : {}),
    ...(c.reference !== undefined ? { reference: c.reference } : {}),
    ...(c.source_lang !== undefined ? { source_lang: c.source_lang, target_lang: c.target_lang, domain: c.domain } : {}),
    ...(c.criteria !== undefined ? { criteria: c.criteria } : {}),
    ...(c.tone !== undefined ? { tone: c.tone } : {}),
    ...(c.voice !== undefined ? { voice: c.voice, voice_sample: c.voice_sample } : {}),
    ...(c.ai_patterns !== undefined ? { ai_patterns: c.ai_patterns, judged_patterns: c.ai_patterns.filter((p) => JUDGED_PATTERNS.has(p)) } : {}),
    must_preserve: c.must_preserve ?? [],
    review_status: c.review_status,
    candidates,
  };
  (queues.get(c._dataset) ?? queues.set(c._dataset, []).get(c._dataset)).push(line);
}
for (const [ds, lines] of queues) writeFileSync(join(dir, 'judge-queue', `${ds}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
writeFileSync(join(dir, 'judge-queue', 'mapping.json'), JSON.stringify(mapping, null, 1));
mkdirSync(join(dir, 'judgments'), { recursive: true });

const okCount = scored.filter((r) => r.ok).length;
console.log(`scored ${scored.length} outputs (${okCount} parsable) for ${modelDirs.length} models; judge queue: ${[...queues.values()].reduce((n, l) => n + l.length, 0)} cases in ${queues.size} files`);
console.log(`next: judge results/${RUN}/judge-queue/*.jsonl (Claude in session) -> results/${RUN}/judgments/<judge>/<dataset>.jsonl, then node benchmark/scripts/report.mjs --run ${RUN}`);
