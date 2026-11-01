#!/usr/bin/env node
// Turns the judges' raw score lines into judgments/claude-session/<dataset>.jsonl and
// checks completeness: every case and label has every criterion, as a number 0-100.
//
//   node benchmark/scripts/judge-ingest.mjs --run <name> [--judge claude-session] [--only <chunk-id>] [--check]
//
// Raw line: <case-id> <label>[,<label>...] <s1> <s2> <s3> <s4> [<s5>] | <short reason>
// Several labels on one line score identical answers together (judge-prep shows them once).
// judge-work/prefill/<chunk>.txt holds the lines judge-prep wrote itself: grammar answers equal to the
// answer key, which JUDGE_GUIDE.md scores 100 on every criterion.
// Exit code 0 when everything is complete and valid; 1 otherwise (it still writes what is valid).

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { runDir } from './lib/paths.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const RUN = val('--run', null);
const JUDGE = val('--judge', 'claude-session');
const ONLY = val('--only', null);
const RAWDIR = val('--raw-dir', 'raw'); // judge-work/<raw-dir>/<chunk>.txt; use raw-b for a repeat-judging check
const CHECK = args.includes('--check') || RAWDIR !== 'raw'; // validate only, write nothing (safe for parallel judges)
if (!RUN) {
  console.error('usage: judge-ingest.mjs --run <name> [--judge name] [--only chunk-id]');
  process.exit(1);
}
const dir = runDir(RUN);
const chunks = JSON.parse(readFileSync(join(dir, 'judge-work', 'chunks.json'), 'utf8'));
const mapping = JSON.parse(readFileSync(join(dir, 'judge-queue', 'mapping.json'), 'utf8'));
const out = join(dir, 'judgments', JUDGE);
if (!CHECK) mkdirSync(out, { recursive: true });

const byDataset = new Map();
const report = [];
let missingTotal = 0;
let badTotal = 0;
for (const ch of chunks.filter((c) => !ONLY || c.id === ONLY)) {
  const rawFile = join(dir, 'judge-work', RAWDIR, `${ch.id}.txt`);
  const expected = new Set(ch.cases.flatMap((c) => Object.keys(mapping[c] ?? {}).map((l) => `${c}|${l}`)));
  const seen = new Map();
  const bad = [];
  // judge-prep's own lines (answers equal to the grammar key) first, then the judge's
  const prefillFile = join(dir, 'judge-work', 'prefill', `${ch.id}.txt`);
  const lines = [prefillFile, rawFile].flatMap((f) => (existsSync(f) ? readFileSync(f, 'utf8').split(/\r?\n/).map((l) => [f === rawFile ? 'raw' : 'prefill', l]) : []));
  lines.forEach(([src, line], i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const m = line.match(/^(\S+)\s+([A-Z]{1,2}(?:,[A-Z]{1,2})*)\s+((?:\d{1,3}\s+)+)\|\s*(.*)$/);
    if (!m) return bad.push(`${src} line ${i + 1}: cannot parse: ${line.slice(0, 80)}`);
    const [, c, labelList, nums, reason] = m;
    const scores = nums.trim().split(/\s+/).map(Number);
    // one line may score several labels: judge-prep shows identical answers once
    for (const label of labelList.split(',')) {
      const key = `${c}|${label}`;
      if (!expected.has(key)) { bad.push(`${src} line ${i + 1}: ${key} is not an answer in this chunk`); continue; }
      if (scores.length !== ch.criteria.length) { bad.push(`${src} line ${i + 1}: ${key} has ${scores.length} scores, expected ${ch.criteria.length}`); continue; }
      if (scores.some((s) => !Number.isInteger(s) || s < 0 || s > 100)) { bad.push(`${src} line ${i + 1}: ${key} score out of range`); continue; }
      if (seen.has(key)) bad.push(`${src} line ${i + 1}: ${key} scored twice (the last one is kept)`);
      seen.set(key, { case: c, label, scores: Object.fromEntries(ch.criteria.map((k, j) => [k, scores[j]])), reason: reason.trim() });
    }
  });
  const missing = [...expected].filter((k) => !seen.has(k));
  missingTotal += missing.length;
  badTotal += bad.length;
  report.push({ chunk: ch.id, answers: expected.size, scored: seen.size, missing: missing.length, bad, firstMissing: missing.slice(0, 3) });
  (byDataset.get(ch.dataset) ?? byDataset.set(ch.dataset, []).get(ch.dataset)).push(...seen.values());
}

// Merge with what is already ingested (when --only is used), keyed by case|label.
for (const [ds, rows] of CHECK ? [] : byDataset) {
  const file = join(out, `${ds}.jsonl`);
  const merged = new Map();
  if (ONLY && existsSync(file)) for (const l of readFileSync(file, 'utf8').split('\n').filter(Boolean)) { const r = JSON.parse(l); merged.set(`${r.case}|${r.label}`, r); }
  for (const r of rows) merged.set(`${r.case}|${r.label}`, r);
  writeFileSync(file, [...merged.values()].map((r) => JSON.stringify(r)).join('\n') + '\n');
}

const done = report.filter((r) => r.scored === r.answers && !r.bad.length).length;
for (const r of report) if (r.missing || r.bad.length) console.log(`${r.chunk}: ${r.scored}/${r.answers} scored${r.bad.length ? `, ${r.bad.length} bad lines` : ''}${r.firstMissing.length ? `; first missing ${r.firstMissing.join(', ')}` : ''}${r.bad[0] ? `; ${r.bad[0]}` : ''}`);
console.log(`${done}/${report.length} chunks complete; ${report.reduce((n, r) => n + r.scored, 0)}/${report.reduce((n, r) => n + r.answers, 0)} answers scored; ${missingTotal} missing, ${badTotal} bad lines`);
process.exit(missingTotal || badTotal ? 1 : 0);
