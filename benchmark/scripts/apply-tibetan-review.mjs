// Applies a Tibetan reviewer's files to the benchmark data.
//
//   node scripts/apply-tibetan-review.mjs --grammar <reviewed grammar bo.jsonl> --bo-en <reviewed bo-en.jsonl> [--dry-run]
//
// Grammar: the reviewer edits only `expected`. For every case whose `expected` changed, the `errors`
// list is regenerated with the backend's own Tibetan engine (backend/src/utils/tibetan), so the
// benchmark and the app describe mistakes the same way. Every grammar case is marked reviewed.
// Translation bo-en: the reviewer edits the Tibetan `input`; `reference` is kept. Every case is
// marked reviewed. A record broken over two lines (a stray newline inside a string) is repaired.
// Run scripts/validate.mjs afterwards.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from './lib/paths.mjs';
import { loadTibetanEngine } from './lib/tibetan-engine.mjs';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const DRY = process.argv.includes('--dry-run');

function readJsonl(file) {
  const lines = [];
  for (const l of readFileSync(file, 'utf8').replace(/\r/g, '').split('\n')) {
    if (!l.trim()) continue;
    if (l.startsWith('{') || lines.length === 0) lines.push(l);
    else lines[lines.length - 1] += l; // a record broken over two lines
  }
  return lines.map((l) => JSON.parse(l));
}
const writeJsonl = (file, rows) => writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');

/**
 * Errors in the benchmark format ({type, subtype, wrong, right, explanation}). Each `wrong` must be
 * found first, in order, in the progressively fixed input (see validate.mjs), so short spans get the
 * syllables before them as context until they are unique enough to land in the right place.
 */
function errorsFor(engine, input, expected) {
  const edits = engine.analyzeTibetan(input, expected);
  const errors = [];
  let work = input;
  let shift = 0; // edits are left to right, so earlier fixes shift later positions by `shift`
  for (const e of edits) {
    let start = e.edit.start + shift;
    const end = e.edit.end + shift;
    let wrong = work.slice(start, end);
    let right = e.edit.replacement;
    // widen to the left (one syllable at a time) until the first occurrence is this one
    while ((wrong === '' || work.indexOf(wrong) !== start) && start > 0) {
      let s = start - 1;
      while (s > 0 && !'་། \n'.includes(work[s - 1])) s--;
      right = work.slice(s, start) + right;
      start = s;
      wrong = work.slice(start, end);
    }
    if (work.indexOf(wrong) !== start) throw new Error(`cannot anchor "${wrong}" in: ${input}`);
    work = work.slice(0, start) + right + work.slice(end);
    shift += e.edit.replacement.length - (e.edit.end - e.edit.start);
    errors.push({ type: e.type === 'word_choice' ? 'spelling' : e.type, subtype: e.subtype === 'word_choice' ? 'spelling' : e.subtype, wrong, right, explanation: e.explanation });
  }
  if (work !== expected) throw new Error(`regenerated errors do not rebuild expected for: ${input}`);
  return errors;
}

// ---- grammar --------------------------------------------------------------------------------
const gFile = arg('grammar');
if (gFile) {
  const engine = loadTibetanEngine();
  const repoFile = join(DATA, 'grammar', 'bo.jsonl');
  const repo = readJsonl(repoFile);
  const reviewed = new Map(readJsonl(gFile).map((c) => [c.id, c]));
  let changed = 0;
  for (const c of repo) {
    const r = reviewed.get(c.id);
    if (!r) throw new Error(`reviewed grammar file has no ${c.id}`);
    if (r.input !== c.input) throw new Error(`${c.id}: the reviewer changed the grammar input; only expected is supported`);
    if (r.expected !== c.expected) {
      changed++;
      console.log(`${c.id}: expected changed\n   old ${c.expected}\n   new ${r.expected}`);
      c.expected = r.expected;
      c.errors = r.expected === c.input ? [] : errorsFor(engine, c.input, c.expected);
      for (const e of c.errors) console.log(`   [${e.subtype}] ${e.wrong} → ${e.right}  ${e.explanation}`);
    }
    c.review_status = 'reviewed';
  }
  console.log(`grammar-bo: ${changed} expected values changed, ${repo.length} cases marked reviewed`);
  if (!DRY) writeJsonl(repoFile, repo);
}

// ---- translation bo-en ----------------------------------------------------------------------
const tFile = arg('bo-en');
if (tFile) {
  const repoFile = join(DATA, 'translation', 'bo-en.jsonl');
  const repo = readJsonl(repoFile);
  const reviewed = new Map(readJsonl(tFile).map((c) => [c.id, c]));
  let inputs = 0, refs = 0;
  for (const c of repo) {
    const r = reviewed.get(c.id);
    if (!r) throw new Error(`reviewed bo-en file has no ${c.id}`);
    if (r.input !== c.input) { inputs++; c.input = r.input; }
    if (r.reference !== c.reference) { refs++; c.reference = r.reference; }
    c.review_status = 'reviewed';
  }
  console.log(`translation-bo-en: ${inputs} Tibetan inputs and ${refs} references changed, ${repo.length} cases marked reviewed`);
  if (!DRY) writeJsonl(repoFile, repo);
}
