#!/usr/bin/env node
// Validates the benchmark data files against SCHEMA.md.
//
//   node benchmark/scripts/validate.mjs            # every dataset in manifest.json
//   node benchmark/scripts/validate.mjs <file>...  # only these files (paths relative to benchmark/)
//
// Exits 1 if any file has errors. No dependencies.

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));

const TIBETAN = /[ༀ-࿿]/;
const LATIN = /[A-Za-z]/;
const LANGS = ['en', 'bo'];
const DIFFICULTY = ['easy', 'medium', 'hard'];
const REVIEW = ['unreviewed', 'reviewed', 'rejected'];
const ISSUE_TYPES = ['spelling', 'grammar', 'punctuation', 'honorific', 'word_choice'];
const TONES = ['formal', 'simple', 'standard', 'friendly', 'longer', 'shorter', 'academic', 'funny'];
const VOICES = ['natural', 'scholar', 'storyteller', 'concise', 'custom'];

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isStrArr = (v) => Array.isArray(v) && v.every(isStr);

function scriptOk(text, lang) {
  if (lang === 'bo') return TIBETAN.test(text);
  if (lang === 'en') return LATIN.test(text) && !TIBETAN.test(text);
  return true;
}

function checkCommon(c, ds, err) {
  for (const f of ['id', 'task', 'input', 'difficulty', 'review_status']) if (!isStr(c[f])) err(`missing/empty "${f}"`);
  if (c.task !== ds.task) err(`task "${c.task}" should be "${ds.task}"`);
  if (c.difficulty && !DIFFICULTY.includes(c.difficulty)) err(`difficulty "${c.difficulty}" not in ${DIFFICULTY}`);
  if (c.review_status && !REVIEW.includes(c.review_status)) err(`review_status "${c.review_status}" not in ${REVIEW}`);
  if (c.tags !== undefined && !isStrArr(c.tags)) err('tags must be an array of strings');
  if (c.must_preserve !== undefined && !isStrArr(c.must_preserve)) err('must_preserve must be an array of strings');
  if (c.notes !== undefined && typeof c.notes !== 'string') err('notes must be a string');
}

function checkLanguageField(c, ds, err) {
  if (!LANGS.includes(c.language)) err(`language "${c.language}" not in ${LANGS}`);
  if (c.language !== ds.language) err(`language "${c.language}" should be "${ds.language}"`);
  if (isStr(c.input) && !scriptOk(c.input, ds.language)) err(`input is not in ${ds.language} script`);
}

function checkMustPreserve(c, err, ...fields) {
  for (const s of c.must_preserve ?? []) {
    for (const f of fields) {
      if (isStr(c[f]) && !c[f].includes(s)) err(`must_preserve "${s}" not found in ${f}`);
    }
  }
}

const CHECKS = {
  grammar(c, ds, err) {
    checkLanguageField(c, ds, err);
    if (!isStr(c.expected)) err('missing/empty "expected"');
    if (!Array.isArray(c.errors)) return err('errors must be an array');
    if (isStr(c.expected) && !scriptOk(c.expected, ds.language)) err(`expected is not in ${ds.language} script`);
    if (c.errors.length === 0) {
      if (c.input !== c.expected) err('clean control (no errors) must have input === expected');
      return;
    }
    if (c.input === c.expected) err('has errors but input === expected');
    // Applying each fix (first occurrence, in order) must turn input into expected.
    let text = c.input;
    c.errors.forEach((e, i) => {
      if (!isStr(e.wrong) && e.wrong !== '') err(`errors[${i}].wrong must be a string`);
      if (typeof e.right !== 'string') err(`errors[${i}].right must be a string`);
      if (!ISSUE_TYPES.includes(e.type)) err(`errors[${i}].type "${e.type}" not in ${ISSUE_TYPES}`);
      if (!isStr(e.subtype)) err(`errors[${i}].subtype missing`);
      if (!isStr(e.explanation)) err(`errors[${i}].explanation missing`);
      if (typeof e.wrong === 'string' && e.wrong !== '') {
        const at = text.indexOf(e.wrong);
        if (at < 0) err(`errors[${i}].wrong "${e.wrong}" not found in the (partly fixed) input`);
        else text = text.slice(0, at) + e.right + text.slice(at + e.wrong.length);
      }
    });
    if (text !== c.expected) err(`applying errors gives "${text}" but expected is "${c.expected}"`);
  },

  translation(c, ds, err) {
    if (c.source_lang !== ds.source_lang) err(`source_lang "${c.source_lang}" should be "${ds.source_lang}"`);
    if (c.target_lang !== ds.target_lang) err(`target_lang "${c.target_lang}" should be "${ds.target_lang}"`);
    if (!isStr(c.reference)) err('missing/empty "reference"');
    if (!isStr(c.domain)) err('missing/empty "domain"');
    if (isStr(c.input) && !scriptOk(c.input, ds.source_lang)) err(`input is not in ${ds.source_lang} script`);
    if (isStr(c.reference) && !scriptOk(c.reference, ds.target_lang)) err(`reference is not in ${ds.target_lang} script`);
    checkMustPreserve(c, err, 'input', 'reference');
  },

  tone(c, ds, err) {
    checkLanguageField(c, ds, err);
    if (!TONES.includes(c.tone)) err(`tone "${c.tone}" not in ${TONES}`);
    if (!isStr(c.criteria)) err('missing/empty "criteria"');
    if (c.reference !== undefined && (!isStr(c.reference) || !scriptOk(c.reference, ds.language))) err(`reference must be ${ds.language} text`);
    checkMustPreserve(c, err, 'input', 'reference');
  },

  humanize(c, ds, err) {
    checkLanguageField(c, ds, err);
    if (!VOICES.includes(c.voice)) err(`voice "${c.voice}" not in ${VOICES}`);
    if (c.voice === 'custom') {
      if (!isStr(c.voice_sample) || c.voice_sample.length < 50 || c.voice_sample.length > 1500) err('custom voice needs a 50-1500 character voice_sample');
    } else if (c.voice_sample !== undefined) err('voice_sample is only for the custom voice');
    if (!isStrArr(c.ai_patterns) || c.ai_patterns.length === 0) err('ai_patterns must list the AI-writing patterns present in the input');
    if (c.reference !== undefined && (!isStr(c.reference) || !scriptOk(c.reference, ds.language))) err(`reference must be ${ds.language} text`);
    checkMustPreserve(c, err, 'input', 'reference');
  },
};

function validateFile(ds) {
  const path = join(ROOT, ds.file);
  const problems = [];
  if (!existsSync(path)) return { problems: ['file does not exist'], cases: [] };

  const lines = readFileSync(path, 'utf8').split(/\r?\n/).filter((l) => l.trim() !== '');
  const cases = [];
  const ids = new Set();
  const inputs = new Map();
  const prefix = ds.task === 'translation' ? `translation-${ds.source_lang}-${ds.target_lang}-` : `${ds.task}-${ds.language}-`;

  lines.forEach((line, i) => {
    let c;
    try {
      c = JSON.parse(line);
    } catch (e) {
      problems.push(`line ${i + 1}: invalid JSON (${e.message})`);
      return;
    }
    const err = (msg) => problems.push(`line ${i + 1} (${c.id ?? 'no id'}): ${msg}`);
    checkCommon(c, ds, err);
    CHECKS[ds.task](c, ds, err);

    const expectedId = `${prefix}${String(i + 1).padStart(3, '0')}`;
    if (c.id !== expectedId) err(`id should be "${expectedId}" (ids are sequential, matching line order)`);
    if (ids.has(c.id)) err('duplicate id');
    ids.add(c.id);
    if (isStr(c.input)) {
      const key = c.input.trim() + (c.tone ? `|${c.tone}` : '') + (c.voice ? `|${c.voice}` : '');
      if (inputs.has(key)) err(`duplicate input (same as line ${inputs.get(key)})`);
      inputs.set(key, i + 1);
    }
    cases.push(c);
  });

  if (cases.length !== ds.count) problems.push(`expected ${ds.count} cases, found ${cases.length}`);
  if (ds.task === 'grammar') {
    const withErrors = cases.filter((c) => Array.isArray(c.errors) && c.errors.length > 0).length;
    if (ds.with_errors !== undefined && withErrors !== ds.with_errors) problems.push(`expected ${ds.with_errors} cases with errors, found ${withErrors}`);
    if (ds.clean_controls !== undefined && cases.length - withErrors !== ds.clean_controls) problems.push(`expected ${ds.clean_controls} clean controls, found ${cases.length - withErrors}`);
  }
  return { problems, cases };
}

function summarize(ds, cases) {
  const count = (key) => cases.reduce((m, c) => {
    const vals = key === 'errors' ? (c.errors ?? []).map((e) => e.subtype) : [c[key]];
    for (const v of vals) if (v !== undefined) m[v] = (m[v] ?? 0) + 1;
    return m;
  }, {});
  const parts = [`difficulty ${JSON.stringify(count('difficulty'))}`];
  if (ds.task === 'grammar') parts.push(`error subtypes ${JSON.stringify(count('errors'))}`);
  if (ds.task === 'translation') parts.push(`domains ${JSON.stringify(count('domain'))}`);
  if (ds.task === 'tone') parts.push(`tones ${JSON.stringify(count('tone'))}`);
  if (ds.task === 'humanize') parts.push(`voices ${JSON.stringify(count('voice'))}`);
  parts.push(`review ${JSON.stringify(count('review_status'))}`);
  return parts.join('\n      ');
}

const only = process.argv.slice(2).map((p) => relative(ROOT, join(process.cwd(), p)).replace(/\\/g, '/'));
const datasets = manifest.datasets.filter((d) => only.length === 0 || only.includes(d.file));
if (only.length && datasets.length === 0) {
  console.error(`No manifest dataset matches: ${only.join(', ')}`);
  process.exit(1);
}

let failed = 0;
for (const ds of datasets) {
  const { problems, cases } = validateFile(ds);
  if (problems.length) {
    failed++;
    console.log(`FAIL  ${ds.file}  (${problems.length} problems)`);
    for (const p of problems.slice(0, 40)) console.log(`      - ${p}`);
    if (problems.length > 40) console.log(`      … and ${problems.length - 40} more`);
  } else {
    console.log(`OK    ${ds.file}  (${cases.length} cases)\n      ${summarize(ds, cases)}`);
  }
}
console.log(failed ? `\n${failed} file(s) failed` : '\nAll datasets valid');
process.exit(failed ? 1 : 0);
