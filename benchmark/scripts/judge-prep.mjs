#!/usr/bin/env node
// Slices the blind judge queue into readable chunks for the judge(s).
// The view hides model names and automatic scores, so the judge stays independent.
//
//   node benchmark/scripts/judge-prep.mjs --run <name> [--size 20]
//
// Writes results/<run>/judge-work/<dataset>-<NN>.txt (what the judge reads) and
// judge-work/chunks.json (chunk id, cases, where the judge's raw scores go).

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { runDir } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const RUN = val('--run', null);
const SIZE = Number(val('--size', 20));
if (!RUN) {
  console.error('usage: judge-prep.mjs --run <name> [--size 20]');
  process.exit(1);
}
const dir = runDir(RUN);
const qdir = join(dir, 'judge-queue');
const wdir = join(dir, 'judge-work');
mkdirSync(join(wdir, 'raw'), { recursive: true });

const CRIT = { grammar: ['JG1', 'JG2', 'JG3', 'JG4'], tone: ['JT1', 'JT2', 'JT3', 'JT4'], humanize: ['JH1', 'JH2', 'JH3', 'JH4', 'JH5'] };

function view(c) {
  const L = [];
  L.push(`=== CASE ${c.case} | ${c.task} | ${c.bucket} text | ${c.candidates.length} answers`);
  L.push('INPUT:', c.input, '');
  if (c.task === 'grammar') {
    if (!c.errors?.length) L.push('CLEAN CONTROL: the input has no mistakes. The correct answer is the input unchanged; any needless change is harm.', '');
    else {
      L.push(`ERRORS PLANTED IN THE INPUT (${c.errors.length}), wrong -> right:`);
      c.errors.forEach((e, i) => L.push(`  ${i + 1}. [${e.type}/${e.subtype}] "${e.wrong}" -> "${e.right}"`));
      L.push('', 'ANSWER KEY (the fully corrected text):', c.expected, '');
    }
  } else if (c.task === 'tone') {
    L.push(`TONE REQUESTED: ${c.tone}`);
    if (c.criteria) L.push(`CRITERIA: ${c.criteria}`);
    L.push('', 'REFERENCE (one acceptable rewrite):', c.reference ?? '', '');
  } else if (c.task === 'humanize') {
    L.push(`VOICE REQUESTED: ${c.voice}`);
    if (c.voice_sample) L.push('VOICE_SAMPLE (style reference only):', c.voice_sample);
    L.push(`AI_PATTERNS PRESENT IN THE INPUT: ${(c.ai_patterns ?? []).join(', ') || 'none listed'}`, '', 'REFERENCE (one acceptable rewrite):', c.reference ?? '', '');
  }
  if (c.must_preserve?.length) L.push(`MUST KEEP VERBATIM: ${c.must_preserve.map((s) => `"${s}"`).join(', ')}`, '');
  for (const cand of c.candidates) L.push(`----- ANSWER ${cand.label}`, cand.text, '');
  L.push(`=== END CASE ${c.case}`, '');
  return L.join('\n');
}

const chunks = [];
for (const f of readdirSync(qdir).filter((x) => x.endsWith('.jsonl')).sort()) {
  const ds = f.replace('.jsonl', '');
  const cases = readJsonl(join(qdir, f));
  const task = cases[0]?.task;
  for (let i = 0; i * SIZE < cases.length; i++) {
    const part = cases.slice(i * SIZE, (i + 1) * SIZE);
    const id = `${ds}-${String(i + 1).padStart(2, '0')}`;
    const header = [
      `JUDGE CHUNK ${id}: ${part.length} cases (${part[0].case} to ${part[part.length - 1].case}), task ${task}.`,
      `Score every answer on ${CRIT[task].join(' ')} as described in benchmark/JUDGE_GUIDE.md.`,
      `Answer labels are blind. One output line per answer: <case-id> <label> ${CRIT[task].join(' ')} | <short reason>`,
      '',
      '',
    ].join('\n');
    writeFileSync(join(wdir, `${id}.txt`), header + part.map(view).join('\n'));
    chunks.push({
      id,
      dataset: ds,
      task,
      criteria: CRIT[task],
      cases: part.map((c) => c.case),
      answers: part.reduce((n, c) => n + c.candidates.length, 0),
      view: `judge-work/${id}.txt`,
      raw: `judge-work/raw/${id}.txt`,
    });
  }
}
writeFileSync(join(wdir, 'chunks.json'), JSON.stringify(chunks, null, 1));
const total = chunks.reduce((n, c) => n + c.answers, 0);
console.log(`${chunks.length} chunks, ${chunks.reduce((n, c) => n + c.cases.length, 0)} cases, ${total} answers to judge`);
for (const ds of [...new Set(chunks.map((c) => c.dataset))]) console.log(`  ${ds}: ${chunks.filter((c) => c.dataset === ds).length} chunks`);
