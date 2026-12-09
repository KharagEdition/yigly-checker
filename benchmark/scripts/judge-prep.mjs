#!/usr/bin/env node
// Slices the blind judge queue into readable chunks for the judge(s).
// The view hides model names and automatic scores, so the judge stays independent.
//
//   node benchmark/scripts/judge-prep.mjs --run <name> [--size 20 | --size grammar-bo=4,translation-bo-en=3]
//
// Writes results/<run>/judge-work/<dataset>-<NN>.txt (what the judge reads),
// judge-work/chunks.json (chunk id, cases, where the judge's raw scores go) and
// judge-work/prefill/<chunk>.txt (lines written here, not by the judge: see below).
//
// To keep the judge's work proportional to what needs judgment, with many models per case:
//  - identical answers are shown ONCE, with all their labels ("ANSWER C, F, K"), and scored with one line;
//  - grammar answers equal to the answer key are not shown: JUDGE_GUIDE.md scores them 100 on every
//    criterion, so their lines go to the prefill file (plain text comparison, as the guide allows).

import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { runDir } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';
import { norm } from './lib/metrics.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const RUN = val('--run', null);
const SIZE_ARG = val('--size', '20');
if (!RUN) {
  console.error('usage: judge-prep.mjs --run <name> [--size 20 | --size dataset=n,...]');
  process.exit(1);
}
const sizeFor = (ds) => {
  if (/^\d+$/.test(SIZE_ARG)) return Number(SIZE_ARG);
  const m = SIZE_ARG.split(',').map((p) => p.split('=')).find(([k]) => k === ds);
  return Number(m?.[1] ?? 20);
};
const dir = runDir(RUN);
const qdir = join(dir, 'judge-queue');
const wdir = join(dir, 'judge-work');
rmSync(join(wdir, 'prefill'), { recursive: true, force: true });
mkdirSync(join(wdir, 'raw'), { recursive: true });
mkdirSync(join(wdir, 'prefill'), { recursive: true });

const CRIT = { grammar: ['JG1', 'JG2', 'JG3', 'JG4'], translation: ['T1', 'T2', 'T6'], tone: ['JT1', 'JT2', 'JT3', 'JT4'], humanize: ['JH1', 'JH2', 'JH3', 'JH4', 'JH5'] };
const NAME = { bo: 'Tibetan', en: 'English' };

/** Answers grouped by identical text; grammar answers equal to the key are split off. */
function groups(c) {
  const key = c.task === 'grammar' ? norm(c.errors?.length ? c.expected : c.input) : null;
  const byText = new Map();
  const equalKey = [];
  for (const cand of c.candidates) {
    if (key !== null && norm(cand.text) === key) { equalKey.push(cand.label); continue; }
    const t = cand.text;
    (byText.get(t) ?? byText.set(t, []).get(t)).push(cand.label);
  }
  return { equalKey, distinct: [...byText.entries()].map(([text, labels]) => ({ text, labels })) };
}

function view(c, g) {
  const L = [];
  L.push(`=== CASE ${c.case} | ${c.task} | ${c.bucket} text | ${c.candidates.length} answers, ${g.distinct.length} distinct to score`);
  L.push('INPUT:', c.input, '');
  if (c.task === 'grammar') {
    if (!c.errors?.length) L.push('CLEAN CONTROL: the input has no mistakes. The correct answer is the input unchanged; any needless change is harm.', '');
    else {
      L.push(`ERRORS PLANTED IN THE INPUT (${c.errors.length}), wrong -> right:`);
      c.errors.forEach((e, i) => L.push(`  ${i + 1}. [${e.type}/${e.subtype}] "${e.wrong}" -> "${e.right}"`));
      L.push('', 'ANSWER KEY (the fully corrected text):', c.expected, '');
    }
    if (g.equalKey.length) L.push(`(Answers ${g.equalKey.join(', ')} equal the answer key and are already scored 100. Do not score them.)`, '');
  } else if (c.task === 'translation') {
    L.push(`TRANSLATE FROM ${NAME[c.source_lang] ?? c.source_lang} TO ${NAME[c.target_lang] ?? c.target_lang}${c.domain ? ` (${c.domain})` : ''}`);
    L.push('', 'REFERENCE (one good translation, not the only one):', c.reference ?? '', '');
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
  for (const d of g.distinct) L.push(`----- ANSWER ${d.labels.join(', ')}${d.labels.length > 1 ? ' (identical answers)' : ''}`, d.text, '');
  L.push(`=== END CASE ${c.case}`, '');
  return L.join('\n');
}

const chunks = [];
for (const f of readdirSync(qdir).filter((x) => x.endsWith('.jsonl')).sort()) {
  const ds = f.replace('.jsonl', '');
  const cases = readJsonl(join(qdir, f));
  const task = cases[0]?.task;
  const SIZE = sizeFor(ds);
  for (let i = 0; i * SIZE < cases.length; i++) {
    const part = cases.slice(i * SIZE, (i + 1) * SIZE);
    const id = `${ds}-${String(i + 1).padStart(3, '0')}`;
    const g = part.map(groups);
    const header = [
      `JUDGE CHUNK ${id}: ${part.length} cases (${part[0].case} to ${part[part.length - 1].case}), task ${task}.`,
      `Score every answer shown on ${CRIT[task].join(' ')} as described in benchmark/JUDGE_GUIDE.md.`,
      `Answer labels are blind. One output line per ANSWER block: <case-id> <label>[,<label>...] ${CRIT[task].join(' ')} | <short reason>`,
      'When a block lists several labels (identical answers), write them all, comma-separated with no spaces, on one line.',
      '',
      '',
    ].join('\n');
    writeFileSync(join(wdir, `${id}.txt`), header + part.map((c, k) => view(c, g[k])).join('\n'));
    const prefill = part.flatMap((c, k) => (g[k].equalKey.length ? [`${c.case} ${g[k].equalKey.join(',')} ${CRIT[task].map(() => 100).join(' ')} | equals the answer key`] : []));
    if (prefill.length) writeFileSync(join(wdir, 'prefill', `${id}.txt`), prefill.join('\n') + '\n');
    chunks.push({
      id,
      dataset: ds,
      task,
      criteria: CRIT[task],
      cases: part.map((c) => c.case),
      answers: part.reduce((n, c) => n + c.candidates.length, 0),
      to_judge: g.reduce((n, x) => n + x.distinct.length, 0),
      view: `judge-work/${id}.txt`,
      raw: `judge-work/raw/${id}.txt`,
    });
  }
}
writeFileSync(join(wdir, 'chunks.json'), JSON.stringify(chunks, null, 1));
const total = chunks.reduce((n, c) => n + c.answers, 0);
const toJudge = chunks.reduce((n, c) => n + c.to_judge, 0);
console.log(`${chunks.length} chunks, ${chunks.reduce((n, c) => n + c.cases.length, 0)} cases, ${total} answers, ${toJudge} distinct answers for the judge (${total - toJudge} prefilled or shared)`);
for (const ds of [...new Set(chunks.map((c) => c.dataset))]) {
  const cs = chunks.filter((c) => c.dataset === ds);
  console.log(`  ${ds}: ${cs.length} chunks, ${cs.reduce((n, c) => n + c.to_judge, 0)} to judge`);
}
