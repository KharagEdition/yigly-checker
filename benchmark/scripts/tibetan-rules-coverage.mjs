#!/usr/bin/env node
// How much of Tibetan grammar the rule layer covers on its own, and where it does harm.
//
//   node benchmark/scripts/tibetan-rules-coverage.mjs [--out <file.md>] <cases.jsonl> [more.jsonl ...]
//
// Three measurements per case, all with the app's own code (backend/src/utils/tibetan/rule-fixes.ts):
//   1. Rules alone: the model missed everything (returned the input unchanged) and only the rules run.
//      Which gold errors do the rules fix? Which changes do they make that the gold does not want?
//   2. Perfect model: the model returned the gold answer. Do the rules leave it alone? Anything they
//      change here is a false alarm on correct Tibetan.
//   3. Clean cases (no errors): any change at all is a false alarm.
// No model is called. Output: a Markdown report (stdout, or --out).
import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { readJsonl } from './lib/jsonl.mjs';
import { norm } from './lib/metrics.mjs';
import { loadTibetanEngine } from './lib/tibetan-engine.mjs';

const args = process.argv.slice(2);
let outFile = null;
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') outFile = args[++i];
  else files.push(args[i]);
}
if (!files.length) {
  console.error('usage: tibetan-rules-coverage.mjs [--out report.md] <cases.jsonl> [...]');
  process.exit(1);
}

const engine = loadTibetanEngine();
const rules = (t) => engine.applyTibetanRuleFixes(t).text;
const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : '–');

/** Where each gold error sits in the input (errors apply in order, first occurrence). */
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

function run(file) {
  const cases = readJsonl(file);
  const bySub = {};
  const t = { cases: cases.length, errorCases: 0, cleanCases: 0, gold: 0, fixed: 0, exact: 0, ruleEdits: 0, badEdits: 0,
    perfectBroken: 0, cleanBroken: 0, casesTouched: 0 };
  const misses = {};
  const falseAlarms = [];
  const badEdits = [];
  for (const c of cases) {
    // 1. rules alone
    const out = rules(c.input);
    if (out !== c.input) t.casesTouched++;
    if (c.errors.length) {
      t.errorCases++;
      if (norm(out) === norm(c.expected)) t.exact++;
      const spans = goldSpans(c);
      // which gold errors did the rules fix (one at a time, so each error is judged on its own)
      // An error is fixed when the output has its `right` text after the same few characters that precede
      // it in the input (as benchmark/scripts/lib/metrics.mjs grammarDetection), and not the wrong text.
      let prevEnd = 0;
      c.errors.forEach((e, j) => {
        const g = spans[j];
        let ok = false;
        if (g) {
          const before = c.input.slice(Math.max(prevEnd, g.start - 6), g.start);
          ok = out.includes(before + e.right) && (e.wrong === e.right || !out.includes(before + e.wrong) || (before + e.right).includes(before + e.wrong));
          prevEnd = g.end;
        }
        bySub[e.subtype] ??= { n: 0, fixed: 0 };
        bySub[e.subtype].n++;
        t.gold++;
        if (ok) { bySub[e.subtype].fixed++; t.fixed++; }
        else (misses[e.subtype] ??= []).push(`${c.id}  ${e.wrong} → ${e.right}`);
      });
      // rule edits that the gold does not want
      for (const a of engine.analyzeTibetan(c.input, out)) {
        t.ruleEdits++;
        const hitsGold = spans.some((g) => g && a.edit.start < g.end + 1 && g.start < a.edit.end + 1);
        const before = c.input.slice(Math.max(0, a.edit.start - 4), a.edit.start);
        const agrees = c.expected.includes(before + a.edit.replacement);
        if (!hitsGold || !agrees) { t.badEdits++; badEdits.push(`${c.id}  ${a.edit.original} → ${a.edit.replacement}   (gold: ${c.expected})`); }
      }
    } else {
      t.cleanCases++;
    }
    // 2./3. correct text in, rules must not change it
    const perfect = rules(c.expected);
    if (perfect !== c.expected) {
      if (c.errors.length) t.perfectBroken++; else t.cleanBroken++;
      const edits = engine.analyzeTibetan(c.expected, perfect).map((a) => `${a.edit.original} → ${a.edit.replacement}`).join(', ');
      falseAlarms.push(`${c.id}  ${edits}   in: ${c.expected}`);
    }
  }
  return { file, t, bySub, misses, falseAlarms, badEdits };
}

const lines = [`# Tibetan rule layer: coverage on its own`, ``,
  `Rules = backend/src/utils/tibetan/rule-fixes.ts (particle agreement + shad/tsheg), exactly as the app applies them. No model is called.`,
  `"Rules alone" assumes the model missed every error. "False alarm" = the rules changed text that was already correct.`, ``];
for (const f of files) {
  const r = run(f);
  const { t } = r;
  lines.push(`## ${basename(f)} (${t.cases} cases: ${t.errorCases} with errors, ${t.cleanCases} already correct)`, ``,
    `| Measure | Result |`, `|---|---|`,
    `| Gold errors fixed by the rules alone | ${t.fixed} / ${t.gold} (${pct(t.fixed, t.gold)}) |`,
    `| Cases fully fixed by the rules alone | ${t.exact} / ${t.errorCases} (${pct(t.exact, t.errorCases)}) |`,
    `| Rule changes the gold does not want (on error cases) | ${t.badEdits} of ${t.ruleEdits} |`,
    `| False alarms on the correct answer (perfect model + rules) | ${t.perfectBroken} / ${t.errorCases} |`,
    `| False alarms on already-correct texts | ${t.cleanBroken} / ${t.cleanCases} |`, ``,
    `| Kind of mistake | Gold errors | Fixed by rules alone |`, `|---|---|---|`,
    ...Object.entries(r.bySub).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `| ${k} | ${v.n} | ${v.fixed} (${pct(v.fixed, v.n)}) |`), ``,
    `### Not fixed by the rules (by kind)`, '```',
    ...Object.entries(r.misses).sort((a, b) => b[1].length - a[1].length).flatMap(([k, v]) => [`[${k}] ${v.length}`, ...v.map((x) => `   ${x}`)]), '```', ``,
    `### False alarms on correct text`, '```', ...(r.falseAlarms.length ? r.falseAlarms : ['none']), '```', ``,
    `### Rule changes the gold does not want`, '```', ...(r.badEdits.length ? r.badEdits : ['none']), '```', ``);
}
const md = lines.join('\n');
if (outFile) writeFileSync(outFile, md);
console.log(outFile ? md.split('### Not fixed')[0] : md);
