#!/usr/bin/env node
// Put one known mistake into real, published Tibetan and see whether the rule engine repairs it.
//
//   node benchmark/scripts/tibetan-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> [--limit N] [--skip N] [--out <name>] [--examples N]
//
// Why: the benchmark cases were written for the test and a model has seen most of them. Here the sentences come
// from published books the rules were never tuned on, and the mistake is mechanical: one particle is swapped for
// another form of the same particle (ཀྱི → གི, ཅིང → ཞིང, ཏུ → དུ …). The right answer is the published form, so
// no human or model has to judge it. The hand-made word split of the Esukhia corpus tells us which tokens are
// particles, so ཞིང "field" or དུ in a word is never touched.
//
// A piece is used only when the rules leave the published text alone (no automatic fix), so every change in the
// output comes from the injected mistake. Per kind of particle the report counts:
//   restored  the output is the published text again
//   other     the rules changed the text into something else (read the examples: a second right form or a bad fix)
//   card      the text is unchanged but a card points at the mistake and offers the published form
//   missed    nothing
// The texts are NOT copied into the repo: only counts and snippets of at most 40 characters.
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
  console.error('usage: tibetan-injection-test.mjs --dir <folder> [--limit N] [--skip N] [--out <name>] [--examples N]');
  process.exit(1);
}
const LIMIT = Number(val('--limit', 0)) || Infinity;
const SKIP = Number(val('--skip', 0));
const OUT = val('--out', 'tibetan-injection-test');
const EXAMPLES = Number(val('--examples', 8));

const out = mkdtempSync(join(tmpdir(), 'tibetan-engine-'));
execSync(`npx tsc src/utils/tibetan/engine.ts --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`, { cwd: join(REPO, 'backend'), stdio: 'inherit' });
const { runTibetanRules } = createRequire(import.meta.url)(join(out, 'utils', 'tibetan', 'engine.js'));

/** Undo the corpus word split (same as tibetan-real-text-sweep.mjs). */
function unsegment(line) {
  return line
    .replace(/^﻿/, '')
    .replace(/_/g, ' ')
    .replace(/ ?\+ ?/g, '')
    .replace(/-/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .replace(/([ཀ-ྼ]) (?=[ཀ-ྼ])/g, '$1་')
    .replace(/་? *([།༎]+) */g, (_m, shad, offset, s) => `${/ང$/.test(s.slice(0, offset).replace(/་$/, '')) ? '་' : ''}${shad} `)
    .trim();
}

// The forms of one particle. `anywhere: false` = only right before a shad (the form is also a common word).
const FAMILIES = [
  { id: 'genitive', forms: ['གི', 'ཀྱི', 'གྱི'], extraWrong: [] },
  { id: 'ergative', forms: ['གིས', 'ཀྱིས', 'གྱིས'], extraWrong: [] },
  { id: 'la-don', forms: ['ཏུ', 'དུ', 'སུ', 'རུ'], extraWrong: [] },
  { id: 'connective ཅིང', forms: ['ཅིང', 'ཞིང', 'ཤིང'], extraWrong: [] },
  { id: 'quote ཅེས', forms: ['ཅེས', 'ཞེས'], extraWrong: [] },
  { id: 'a / imperative ཅིག', forms: ['ཅིག', 'ཞིག', 'ཤིག'], extraWrong: [] },
  { id: 'also ཀྱང', forms: ['ཀྱང', 'ཡང'], extraWrong: [] },
  { id: 'continuative ཏེ', forms: ['ཏེ', 'སྟེ'], extraWrong: ['དེ'] },
  { id: 'final ངོ', forms: ['གོ', 'ངོ', 'དོ', 'ནོ', 'བོ', 'མོ', 'རོ', 'ལོ', 'སོ', 'ཏོ'], extraWrong: [], beforeShad: true },
  { id: 'question གམ', forms: ['གམ', 'ངམ', 'དམ', 'ནམ', 'བམ', 'མམ', 'རམ', 'ལམ', 'སམ', 'ཏམ'], extraWrong: [], beforeShad: true },
];
const SHAD = /^[།༎]+$/;
const TIB_WORD = /^[ཀ-ྼ་]+(-[ཀ-ྼ]+)?$/;

/** A small repeatable random number from a string, so every run injects the same mistakes. */
function pick(seed, n) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return (h >>> 0) % n;
}

/** Corpus tokens of one file, cut into pieces of at least 40 tokens that end on a shad. */
function pieces(raw) {
  const res = [];
  let cur = [];
  for (const line of raw.split(/\r?\n/)) {
    for (const t of line.replace(/^﻿/, '').trim().split(/[ \t]+/).filter(Boolean)) {
      cur.push(t);
      if (SHAD.test(t) && cur.length >= 40) { res.push(cur); cur = []; }
    }
  }
  if (cur.length >= 10) res.push(cur);
  return res;
}

const stats = new Map();
const bucket = (fam) => {
  if (!stats.has(fam)) stats.set(fam, { n: 0, restored: 0, other: 0, card: 0, missed: 0, groups: new Map(), byPrev: new Map(), examples: { other: [], card: [], missed: [] } });
  return stats.get(fam);
};
let seen = 0, used = 0, skippedDirty = 0;

for (const f of readdirSync(DIR).filter((x) => x.endsWith('.txt')).sort()) {
  if (used >= LIMIT) break;
  for (const toks of pieces(readFileSync(join(DIR, f), 'utf8'))) {
    if (used >= LIMIT) break;
    if (seen++ < SKIP) continue;
    const orig = unsegment(toks.join(' '));
    if (!/[ཀ-ྼ]{2}/.test(orig)) continue;
    if (runTibetanRules(orig).text !== orig) { skippedDirty++; continue; }
    used++;
    for (const fam of FAMILIES) {
      const cand = [];
      for (let i = 1; i < toks.length; i++) {
        if (!fam.forms.includes(toks[i]) || !TIB_WORD.test(toks[i - 1])) continue;
        if (fam.beforeShad && !(toks[i + 1] && SHAD.test(toks[i + 1]))) continue;
        cand.push(i);
      }
      if (!cand.length) continue;
      const at = cand[pick(`${f}:${seen}:${fam.id}`, cand.length)];
      const wrongs = [...fam.forms, ...fam.extraWrong].filter((x) => x !== toks[at]);
      const wrong = wrongs[pick(`${f}:${seen}:${fam.id}:w`, wrongs.length)];
      const bad = toks.slice();
      bad[at] = wrong;
      const input = unsegment(bad.join(' '));
      if (input === orig) continue;
      const r = runTibetanRules(input);
      const b = bucket(fam.id);
      b.n++;
      const prev = toks[at - 1].replace(/-/g, '');
      const lastSyl = prev.split('་').filter(Boolean).pop() ?? '';
      const key = `${toks[at]} written ${wrong}, after …${lastSyl.slice(-1)}`;
      const pos = unsegment(toks.slice(0, at).join(' ')).length;
      const snip = (s) => `${s.slice(Math.max(0, pos - 18), pos)}⟦${s.slice(pos, pos + 22)}`;
      let kind;
      if (r.text === orig) kind = 'restored';
      else if (r.text !== input) kind = 'other';
      else if (r.flags.some((fl) => (fl.options ?? []).some((o) => o.includes(toks[at])) && Math.abs(fl.start - pos) <= 12)) kind = 'card';
      else kind = 'missed';
      b[kind]++;
      const g = b.groups.get(key) ?? { n: 0, restored: 0, other: 0, card: 0, missed: 0 };
      g.n++; g[kind]++;
      b.groups.set(key, g);
      if (kind === 'missed' || kind === 'other') b.byPrev.set(prev, (b.byPrev.get(prev) ?? 0) + 1);
      if (kind !== 'restored' && b.examples[kind].length < EXAMPLES * 4) {
        b.examples[kind].push(`${toks[at]}→${wrong}: ${snip(input)}${kind === 'other' ? `  ⇒  ${snip(r.text)}` : ''} (${f})`);
      }
    }
  }
}

const pct = (a, n) => (n ? `${((100 * a) / n).toFixed(1)}%` : '–');
const rows = [...stats.entries()];
const tot = rows.reduce((t, [, b]) => ({ n: t.n + b.n, restored: t.restored + b.restored, other: t.other + b.other, card: t.card + b.card, missed: t.missed + b.missed }), { n: 0, restored: 0, other: 0, card: 0, missed: 0 });
const md = [`# Injected particle mistakes in published text (${OUT})`, '',
  `Source: Esukhia Nanhai corpus (CC-BY-4.0 © Esukhia), word split undone${SKIP ? `, after the first ${SKIP} pieces` : ''}. ${used} pieces used; ${skippedDirty} left out because the rules already change the published text.`,
  'One particle per piece and kind is swapped for another form of the same particle. "Restored" means the rules gave back the published text.', '',
  '| Particle | Mistakes | Restored | Other change | Card with the right form | Missed |', '|---|---|---|---|---|---|',
  ...rows.map(([id, b]) => `| ${id} | ${b.n} | ${b.restored} (${pct(b.restored, b.n)}) | ${b.other} (${pct(b.other, b.n)}) | ${b.card} (${pct(b.card, b.n)}) | ${b.missed} (${pct(b.missed, b.n)}) |`),
  `| **All** | ${tot.n} | ${tot.restored} (${pct(tot.restored, tot.n)}) | ${tot.other} (${pct(tot.other, tot.n)}) | ${tot.card} (${pct(tot.card, tot.n)}) | ${tot.missed} (${pct(tot.missed, tot.n)}) |`,
  '', '## Where the misses are', ''];
for (const [id, b] of rows) {
  const worst = [...b.groups.entries()].filter(([, g]) => g.missed + g.other + g.card > 0).sort((x, y) => (y[1].missed + y[1].other) - (x[1].missed + x[1].other)).slice(0, 12);
  if (!worst.length) continue;
  md.push(`### ${id}`, '', '| Mistake | Count | Restored | Other | Card | Missed |', '|---|---|---|---|---|---|',
    ...worst.map(([k, g]) => `| ${k} | ${g.n} | ${g.restored} | ${g.other} | ${g.card} | ${g.missed} |`), '');
  const prevs = [...b.byPrev.entries()].sort((x, y) => y[1] - x[1]).slice(0, 15);
  if (prevs.length) md.push(`Words before a missed / other mistake: ${prevs.map(([w, n]) => `${w} ${n}`).join(' · ')}`, '');
  for (const kind of ['missed', 'other', 'card']) {
    if (b.examples[kind].length) md.push(`${kind}:`, '', ...b.examples[kind].slice(0, EXAMPLES).map((e) => `- ${e}`), '');
  }
}
mkdirSync(join(RESULTS, OUT), { recursive: true });
writeFileSync(join(RESULTS, OUT, 'report.md'), md.join('\n'));
writeFileSync(join(RESULTS, OUT, 'summary.json'), JSON.stringify({ pieces: used, skippedDirty, total: tot, families: rows.map(([id, b]) => ({ id, n: b.n, restored: b.restored, other: b.other, card: b.card, missed: b.missed, groups: [...b.groups.entries()].map(([k, g]) => ({ mistake: k, ...g })), byPrev: Object.fromEntries([...b.byPrev.entries()].sort((x, y) => y[1] - x[1])), examples: b.examples })) }, null, 1));
console.log(md.slice(0, 8 + rows.length).join('\n'));
