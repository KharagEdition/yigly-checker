#!/usr/bin/env node
// Run the Tibetan rule engine on real, published text the rules were never tuned on, and report what it does.
//
//   node benchmark/scripts/tibetan-real-text-sweep.mjs --dir <folder of .txt> [--segmented] [--limit N] [--skip N] [--out <name>] [--examples N]
//
// Published text is mostly correct, so an automatic fix there is a likely false alarm and a card is a likely
// needless card. The report groups both by rule with examples, for a human to read. The texts themselves are
// NOT copied into the repo: only rule ids, counts and short snippets (at most 40 characters around a finding).
//
// --segmented: the Esukhia corpora split words with spaces and join particles with "-" (བོད ཀྱི མིང་བརྡ
// རིག་པ-འི): put the tsheg back, join the particle, and close a shad the standard way (tsheg kept after ང).
import { readdirSync, readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { REPO, RESULTS } from './lib/paths.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const DIR = val('--dir', null);
if (!DIR) {
  console.error('usage: tibetan-real-text-sweep.mjs --dir <folder> [--segmented] [--limit N] [--skip N] [--out <name>] [--examples N]');
  process.exit(1);
}
const SEGMENTED = args.includes('--segmented');
const LIMIT = Number(val('--limit', 0)) || Infinity;
// --skip N: leave out the first N pieces (a held-out set: tune on the first pieces, measure on the next ones)
const SKIP = Number(val('--skip', 0));
const OUT = val('--out', 'tibetan-real-text-sweep');
const EXAMPLES = Number(val('--examples', 6));

const out = mkdtempSync(join(tmpdir(), 'tibetan-engine-'));
execSync(`npx tsc src/utils/tibetan/engine.ts --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`, { cwd: join(REPO, 'backend'), stdio: 'inherit' });
const { runTibetanRules } = createRequire(import.meta.url)(join(out, 'utils', 'tibetan', 'engine.js'));

/** Undo the corpus word split: "རིག་པ-འི སྐོར ནས ། དང་པོ" → "རིག་པའི་སྐོར་ནས། དང་པོ". */
export function unsegment(line) {
  return line
    .replace(/^﻿/, '')
    .replace(/_/g, ' ')
    // + marks a morpheme join in some files, - an affixed particle
    .replace(/ ?\+ ?/g, '')
    .replace(/-/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    // a word boundary between two Tibetan letters is a tsheg
    .replace(/([ཀ-ྼ]) (?=[ཀ-ྼ])/g, '$1་')
    // shad: attached to the last syllable, with a tsheg kept only after ང; one space after it
    .replace(/་? *([།༎]+) */g, (_m, shad, offset, s) => `${/ང$/.test(s.slice(0, offset).replace(/་$/, '')) ? '་' : ''}${shad} `)
    .trim();
}

/** Split a text into sentences of a useful size (the app checks paragraphs; short pieces keep context small). */
function sentences(text) {
  // split after a shad and its space, but never inside a double shad (། །)
  const parts = text.split(/(?<=[།༎] )(?![།༎])/);
  const out = [];
  let cur = '';
  for (const p of parts) {
    cur += p;
    if (cur.length >= 120) { out.push(cur.trim()); cur = ''; }
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter((s) => /[ཀ-ྼ]{2}/.test(s));
}

const files = readdirSync(DIR).filter((f) => f.endsWith('.txt')).sort();
const byRule = new Map();
let pieces = 0, chars = 0, withAuto = 0, withFlag = 0, seen = 0;
for (const f of files) {
  if (pieces >= LIMIT) break;
  const raw = readFileSync(join(DIR, f), 'utf8');
  const text = SEGMENTED ? raw.split(/\r?\n/).map(unsegment).join('\n') : raw.replace(/^﻿/, '');
  for (const s of sentences(text)) {
    if (pieces >= LIMIT) break;
    if (seen++ < SKIP) continue;
    pieces++;
    chars += s.length;
    const r = runTibetanRules(s);
    if (r.applied.length) withAuto++;
    if (r.flags.length) withFlag++;
    const note = (kind, x, textOf) => {
      const key = `${kind} ${x.ruleId}`;
      const b = byRule.get(key) ?? { kind, rule: x.ruleId, n: 0, pairs: new Map(), examples: [] };
      b.n++;
      const found = textOf.slice(x.start, x.end);
      const to = kind === 'auto' ? x.replacement : (x.options ?? []).join(' / ');
      const pair = `${found} → ${to}`;
      b.pairs.set(pair, (b.pairs.get(pair) ?? 0) + 1);
      if (b.examples.length < EXAMPLES) b.examples.push(`${textOf.slice(Math.max(0, x.start - 20), x.start)}[${found}→${to}]${textOf.slice(x.end, x.end + 15)} (${f})`);
      byRule.set(key, b);
    };
    // applied fixes carry spans in the text they were applied to; for the report the original span is close
    // enough (only the first pass's fixes are exact; later passes are rare)
    for (const a of r.applied) note('auto', a, s);
    for (const fl of r.flags) note('flag', fl, r.text);
  }
}

const rows = [...byRule.values()].sort((a, b) => (a.kind === b.kind ? b.n - a.n : a.kind === 'auto' ? -1 : 1));
const md = [`# Tibetan rules on real text (${OUT})`, '',
  `Source: ${DIR.replace(/.*[\\/](?=[^\\/]+[\\/][^\\/]+$)/, '…/')}${SEGMENTED ? ' (word split undone)' : ''}${SKIP ? `, after the first ${SKIP} pieces` : ''}. ${pieces} pieces, ${chars.toLocaleString('en')} characters.`,
  `Pieces with an automatic fix: ${withAuto} (${((100 * withAuto) / pieces).toFixed(1)}%). With a card: ${withFlag} (${((100 * withFlag) / pieces).toFixed(1)}%).`,
  'Published text is mostly correct: read each automatic fix below as a possible false alarm.', '',
  '| Kind | Rule | Count | Per 1,000 pieces | Most common changes |', '|---|---|---|---|---|',
  ...rows.map((b) => `| ${b.kind} | ${b.rule} | ${b.n} | ${((1000 * b.n) / pieces).toFixed(1)} | ${[...b.pairs].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([p, n]) => `${p} (${n})`).join('; ')} |`),
  '', '## Examples', ''];
for (const b of rows) md.push(`### ${b.kind} ${b.rule} (${b.n})`, '', ...b.examples.map((e) => `- ${e}`), '');
mkdirSync(join(RESULTS, OUT), { recursive: true });
writeFileSync(join(RESULTS, OUT, 'report.md'), md.join('\n'));
writeFileSync(join(RESULTS, OUT, 'summary.json'), JSON.stringify({ pieces, chars, withAuto, withFlag, rules: rows.map((b) => ({ kind: b.kind, rule: b.rule, n: b.n, top: [...b.pairs].sort((x, y) => y[1] - x[1]).slice(0, 10) })) }, null, 1));
console.log(md.slice(0, 12 + rows.length).join('\n'));
