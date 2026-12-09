#!/usr/bin/env node
// Injected one-letter spelling typos in published Tibetan, through the app's full Tibetan grammar path:
// the model's answer, its known bad habits undone, the rule engine (with the server-only spelling help), then the
// model's choice among the rules' options (grammar.service.ts). Also: how often that path changes correct text.
//
//   node benchmark/scripts/tibetan-spelling-ai.mjs --stage sample --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --work <folder> [--limit 3000]
//   node benchmark/scripts/tibetan-spelling-ai.mjs --stage ai     --work <folder> [--workers 16] [--cap 0.45]
//   node benchmark/scripts/tibetan-spelling-ai.mjs --stage score  --work <folder> --out <name>
//
// sample  Same pieces, typos and seeds as tibetan-spelling-injection-test.mjs (letter typos only; the dev split is
//         the first --limit pieces; never pass the held-out range). Each piece is cut down to the sentence with the
//         typo (at least 8 words; sentences over 40 words are left out) so the calls stay cheap. Three pools, each
//         a seeded sample: --real (300) typos that make another dictionary word, --nonword (200) typos that make a
//         non-word AND that the rules miss on the short text, --clean (300) unchanged sentences. A sentence the
//         rules already change is left out (as in the injection test).
// ai      One grammar call per case with the app's prompt, then (when the rules leave possible issues) the choice
//         call, as the server does. Resumable. Stops before the total cost passes --cap dollars.
// score   No network. Writes results/<out>/summary.json and report.md with counts and a few short snippets.
//
// The work folder holds corpus text (cases and answers) and must be outside the repository: the corpus is
// CC-BY-4.0 and only counts and snippets of at most 40 characters are written to results/.
// API keys come from backend/.env or the file named by YIGLY_ENV_FILE and are never printed.
import { readdirSync, readFileSync, mkdirSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { RESULTS, REPO, BENCH } from './lib/paths.mjs';
import { readJsonl } from './lib/jsonl.mjs';
import { readEnv, keyFor } from './lib/env.mjs';
import { loadPrompts, buildMessages } from './lib/prompts.mjs';
import { CALLERS, assertRouting, transient } from './lib/providers.mjs';
import { parseOutput } from './lib/parse.mjs';
import { loadBackend, unsegment, pick, pieces, TIB_WORD, SHAD } from './lib/tibetan-corpus.mjs';
import { LETTER_KINDS, variants } from './lib/tibetan-typos.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const STAGE = val('--stage', null);
const WORK = val('--work', null);
if (!['sample', 'ai', 'score'].includes(STAGE) || !WORK) {
  console.error('usage: tibetan-spelling-ai.mjs --stage sample|ai|score --work <folder outside the repo> [--dir <corpus>] [--out <name>]');
  process.exit(1);
}
if (resolve(WORK).toLowerCase().startsWith(resolve(REPO).toLowerCase())) {
  console.error('--work must be outside the repository (it holds corpus text)');
  process.exit(1);
}
mkdirSync(WORK, { recursive: true });
const CASES = join(WORK, 'cases.jsonl');
const ANSWERS = join(WORK, 'answers.jsonl');
const MODEL_ID = val('--model', 'deepseek/deepseek-v4.1-flash-1017'); // first step of the app's Tibetan chain

const [engine, veto, choice, { isKnownWord }, server] = loadBackend(['utils/tibetan/engine.ts', 'utils/tibetan/model-veto.ts', 'utils/tibetan/ai-choice.ts', 'utils/tibetan/segmenter/index.ts', 'utils/tibetan/server-lexicon.ts']);
// as grammar.service.ts: the full check ranks spelling suggestions with the dictionary and runs the word check
server.enableDictionaryPairs();
server.enableWordCheck();
const rules = (t) => engine.runTibetanRules(t);

// ---------- sample ----------
const MIN_WORDS = 8, MAX_WORDS = 40;
function sample() {
  const DIR = val('--dir', null);
  if (!DIR) throw new Error('--dir is needed for --stage sample');
  const LIMIT = Number(val('--limit', 3000));
  const WANT = { real: Number(val('--real', 300)), nonword: Number(val('--nonword', 200)), clean: Number(val('--clean', 300)) };
  const pools = { real: [], nonword: [], clean: [] };
  const stats = { pieces: 0, dirtyPiece: 0, tooLong: 0, artifact: 0, dirtySentence: 0, notNfc: 0, noSpan: 0, nonwordCaught: 0, typos: 0 };
  const stem = (tok) => tok.split('-')[0];
  const wordsIn = (toks) => toks.filter((t) => TIB_WORD.test(t)).length;
  // Sentences the word split cannot be undone for are left out: an affixed particle split off with a plain space
  // (པ འི → པ་འི, ཚོ ས → ཚོ་ས, where the published text has པའི, ཚོས), and digits, Latin letters or brackets,
  // whose spacing is lost. The model rightly "fixes" those, which would count as harm on correct text.
  const AFFIX_TOKEN = /^(འི|འིས|ས|ར|འང|འམ|འོ|འུ)$/;
  const PURE = /^[ཀ-ྼ་༌།༎ ]+$/;
  const artifact = (toks, text) => toks.some((t) => AFFIX_TOKEN.test(t)) || !PURE.test(text);
  /** The sentence around token `at`: from after the previous shad to the next shad, grown to MIN_WORDS words. */
  const sentence = (toks, at) => {
    let s = at, e = at;
    while (s > 0 && !SHAD.test(toks[s - 1])) s--;
    while (e < toks.length && !SHAD.test(toks[e])) e++;
    e = Math.min(e + 1, toks.length);
    while (wordsIn(toks.slice(s, e)) < MIN_WORDS && s > 0) { s--; while (s > 0 && !SHAD.test(toks[s - 1])) s--; }
    while (wordsIn(toks.slice(s, e)) < MIN_WORDS && e < toks.length) { while (e < toks.length && !SHAD.test(toks[e])) e++; e = Math.min(e + 1, toks.length); }
    return [s, e];
  };
  let seen = 0, used = 0;
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.txt')).sort()) {
    if (used >= LIMIT) break;
    for (const toks of pieces(readFileSync(join(DIR, f), 'utf8'))) {
      if (used >= LIMIT) break;
      seen++;
      const orig = unsegment(toks.join(' '));
      if (!/[ཀ-ྼ]{2}/.test(orig)) continue;
      if (rules(orig).text !== orig) { stats.dirtyPiece++; continue; }
      used++; stats.pieces++;
      const wordIdx = toks.map((t, i) => (TIB_WORD.test(t) ? i : -1)).filter((i) => i >= 0);
      if (!wordIdx.length) continue;

      // a clean sentence (its own seed, so not always the typo's sentence)
      {
        const [s, e] = sentence(toks, wordIdx[pick(`${f}:${seen}:clean`, wordIdx.length)]);
        const text = unsegment(toks.slice(s, e).join(' '));
        if (wordsIn(toks.slice(s, e)) <= MAX_WORDS && !artifact(toks.slice(s, e), text) && text.normalize('NFC') === text && rules(text).text === text) {
          pools.clean.push({ id: `${f}:${seen}:clean`, pool: 'clean', file: f, input: text, orig: text });
        }
      }

      // the letter typo exactly as tibetan-spelling-injection-test.mjs picks it
      const k0 = pick(`${f}:${seen}:kind`, LETTER_KINDS.length);
      let typo = null;
      for (let dk = 0; dk < LETTER_KINDS.length && !typo; dk++) {
        const kind = LETTER_KINDS[(k0 + dk) % LETTER_KINDS.length];
        const w0 = pick(`${f}:${seen}:word`, wordIdx.length);
        for (let dw = 0; dw < wordIdx.length && !typo; dw++) {
          const at = wordIdx[(w0 + dw) % wordIdx.length];
          const [st, affix] = toks[at].split('-');
          const syls = st.split('་');
          const opts = syls.map((sy, si) => variants(sy, kind).map((v) => [si, v])).flat();
          if (!opts.length) continue;
          const [si, v] = opts[pick(`${f}:${seen}:${kind}:v`, opts.length)];
          const newSyls = syls.slice();
          newSyls[si] = v;
          typo = { kind, at, badTok: newSyls.join('་') + (affix !== undefined ? `-${affix}` : ''), origSyl: syls[si] };
        }
      }
      if (!typo) continue;
      stats.typos++;
      const [s, e] = sentence(toks, typo.at);
      if (wordsIn(toks.slice(s, e)) > MAX_WORDS) { stats.tooLong++; continue; }
      const part = toks.slice(s, e);
      const at = typo.at - s;
      const shortOrig = unsegment(part.join(' '));
      if (artifact(part, shortOrig)) { stats.artifact++; continue; }
      if (shortOrig.normalize('NFC') !== shortOrig) { stats.notNfc++; continue; }
      if (rules(shortOrig).text !== shortOrig) { stats.dirtySentence++; continue; }
      const bad = part.slice();
      bad[at] = typo.badTok;
      const input = unsegment(bad.join(' '));
      if (input === shortOrig) continue;
      const before = unsegment(part.slice(0, at).join(' ')).length;
      const mutText = typo.badTok.replace(/-/g, '');
      const origText = part[at].replace(/-/g, '');
      const start = input.indexOf(mutText, Math.max(0, before - 1));
      if (start < 0 || start > before + 2 || shortOrig.slice(start, start + origText.length) !== origText) { stats.noSpan++; continue; }
      const real = isKnownWord(stem(typo.badTok).replace(/་$/, ''));
      const c = { id: `${f}:${seen}:letter`, pool: real ? 'real' : 'nonword', file: f, kind: typo.kind, input, orig: shortOrig, start, end: start + mutText.length, origText, mutText, origSyl: typo.origSyl };
      const rulesOut = classify(c, rules(input));
      c.rules = rulesOut.outcome;
      if (!real && rulesOut.outcome !== 'missed') { stats.nonwordCaught++; continue; }
      pools[c.pool].push(c);
    }
  }
  // a seeded sample from each pool, kept in corpus order
  const chosen = Object.entries(pools).flatMap(([p, list]) => list
    .map((c) => [pick(`${c.id}:sample`, 2 ** 31), c]).sort((a, b) => a[0] - b[0]).slice(0, WANT[p]).map((x) => x[1]));
  writeFileSync(CASES, chosen.map((c) => JSON.stringify(c)).join('\n') + '\n');
  writeFileSync(join(WORK, 'sample-stats.json'), JSON.stringify({ limit: LIMIT, ...stats, available: Object.fromEntries(Object.entries(pools).map(([p, l]) => [p, l.length])), chosen: Object.fromEntries(Object.keys(pools).map((p) => [p, chosen.filter((c) => c.pool === p).length])) }, null, 1));
  const chars = chosen.reduce((t, c) => t + c.input.length, 0);
  console.log(`sample: ${JSON.stringify(stats)}; available ${Object.entries(pools).map(([p, l]) => `${p} ${l.length}`).join(', ')}; chosen ${chosen.length} cases, ${chars} characters`);
}

// ---------- the app's path on one case ----------
/** grammar.service.ts: veto the model's known bad habits, rules, then the model's option picks and rules again. */
function appPath(input, answer, choices) {
  const vetoed = veto.vetoModelEdits(input, answer);
  const after = rules(vetoed.text);
  const cards = (vetoed.suggestions ?? []).map((s) => ({ ruleId: s.ruleId, action: 'flag', start: s.start, end: s.end, replacement: s.replacement, options: [s.replacement] }));
  const spots = choice.choiceSpots(after.text, after.flags);
  if (!spots.length || !choices) return { text: after.text, flags: [...after.flags, ...cards], spots };
  const picked = choice.applyChoices(after.text, spots, choices);
  if (!picked.applied.length) return { text: after.text, flags: [...after.flags, ...cards], spots };
  const again = rules(picked.text);
  return { text: again.text, flags: [...again.flags, ...cards], spots, picked: picked.applied.length };
}

// ---------- ai ----------
async function runAi() {
  const env = readEnv();
  if (process.env.YIGLY_ENV_FILE && existsSync(process.env.YIGLY_ENV_FILE)) {
    for (const line of readFileSync(process.env.YIGLY_ENV_FILE, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].trim().replace(/^["'](.*)["']$/, '$1');
    }
  }
  const cfg = JSON.parse(readFileSync(join(BENCH, 'models.json'), 'utf8'));
  const found = cfg.models.find((x) => x.id === MODEL_ID);
  if (!found) throw new Error(`model ${MODEL_ID} is not in benchmark/models.json`);
  const model = { ...cfg.defaults, ...found };
  assertRouting(model);
  const key = keyFor(env, model.provider);
  const { prompts } = loadPrompts();
  const WORKERS = Number(val('--workers', 16));
  const CAP = Number(val('--cap', 0.45));
  const cases = readJsonl(CASES);
  const prior = readJsonl(ANSWERS);
  let cost = prior.reduce((t, r) => t + (r.cost_usd ?? 0), 0);
  const done = new Set(prior.filter((r) => r.ok).map((r) => r.id));
  const todo = cases.filter((c) => !done.has(c.id));
  console.log(`${MODEL_ID}: ${todo.length} to run (${done.size} done, $${cost.toFixed(4)} spent)`);

  const call = async (system, user, accept) => {
    let last = null;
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
      if (res.ok) cost += res.cost_usd ?? 0;
      if (res.ok) {
        const v = accept(res.text);
        if (v != null) return { ok: true, value: v, cost: res.cost_usd ?? 0 };
        last = { ok: false, error: 'unreadable answer', cost: res.cost_usd ?? 0 };
      } else {
        last = { ok: false, error: res.error, status: res.status, cost: 0 };
        if (res.status && !transient(res)) break;
      }
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
    return last;
  };

  let next = 0, okCount = 0, failCount = 0, stopped = false;
  const worker = async () => {
    while (next < todo.length) {
      if (cost >= CAP) { stopped = true; return; }
      const c = todo[next++];
      const { system, user } = buildMessages(prompts, { task: 'grammar', language: 'bo', input: c.input });
      const first = await call(system, user, (raw) => {
        const parsed = parseOutput('grammar', raw);
        const text = parsed?.parsed?.text ?? parsed?.text ?? null;
        return typeof text === 'string' && text.trim() ? text : null;
      });
      const row = { id: c.id, ok: false, cost_usd: first.cost ?? 0 };
      if (!first.ok) { row.error = first.error; }
      else {
        row.text = first.value;
        // the server's choice call: only when the rules leave possible issues with options
        const vetoed = veto.vetoModelEdits(c.input, first.value);
        const after = rules(vetoed.text);
        const spots = choice.choiceSpots(after.text, after.flags);
        if (!spots.length) { row.ok = true; row.choices = null; }
        else {
          const second = await call(choice.CHOICE_SYSTEM_PROMPT, choice.choiceUserMessage(after.text, spots), (raw) => choice.parseChoices(String(raw), spots.length));
          row.cost_usd += second.cost ?? 0;
          // the server keeps the result as it was when the choice call fails; so does the score
          row.ok = true; row.choices = second.ok ? second.value : null; row.choiceFailed = !second.ok;
        }
      }
      appendFileSync(ANSWERS, JSON.stringify(row) + '\n');
      if (row.ok) okCount++; else failCount++;
      if ((okCount + failCount) % 100 === 0) console.log(`  ${okCount + failCount}/${todo.length} (${failCount} failed, $${cost.toFixed(4)})`);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  console.log(`${MODEL_ID}: ${okCount} ok, ${failCount} failed, total $${cost.toFixed(4)}${stopped ? ` — STOPPED at the $${CAP} cap` : ''}`);
}

// ---------- scoring helpers ----------
/** Changed regions between two strings (character LCS): [{a0, a1, b0, b1}] in each string's offsets. */
function diff(A, B) {
  const n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0, cur = null;
  const flush = () => { if (cur) { out.push(cur); cur = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { flush(); i++; j++; continue; }
    cur ??= { a0: i, a1: i, b0: j, b1: j };
    if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { j++; cur.b1 = j; } else { i++; cur.a1 = i; }
  }
  flush();
  return out;
}
const BOUNDARY = /[་༌།༎\s]/;
/** Does a changed region touch the word at [s, e) of A? An insertion at its edge counts when it is glued on (no tsheg between). */
function touches(r, s, e, B) {
  if (r.a0 < r.a1) return r.a0 < e && s < r.a1;
  if (s < r.a0 && r.a0 < e) return true;
  const ins = B.slice(r.b0, r.b1);
  if (r.a0 === e) return !BOUNDARY.test(ins[0]);
  if (r.a0 === s) return !BOUNDARY.test(ins[ins.length - 1]);
  return false;
}
const shiftAt = (regions, pos) => regions.filter((r) => r.a1 <= pos && !(r.a0 === r.a1 && r.a0 === pos)).reduce((t, r) => t + (r.b1 - r.b0) - (r.a1 - r.a0), 0);

/**
 * One typo case against one output: restored (the published spelling is back), other (the word was changed into
 * something else), card (the word is untouched and a card on it offers the published spelling), flag_wrong (a card
 * on it without that spelling) or missed. elsewhere: the output also differs from the published text away from the word.
 */
function classify(c, out) {
  const final = out.text;
  const os = c.start, oe = c.start + c.origText.length;
  const dOF = diff(c.orig, final);
  const atWord = dOF.filter((r) => touches(r, os, oe, final));
  const elsewhere = dOF.length > atWord.length;
  if (!atWord.length) return { outcome: 'restored', elsewhere };
  const dIF = diff(c.input, final);
  if (dIF.some((r) => touches(r, c.start, c.end, final))) return { outcome: 'other', elsewhere };
  const fs = c.start + shiftAt(dIF, c.start), fe = fs + (c.end - c.start);
  const onWord = (out.flags ?? []).filter((f) => f.start < fe && fs < f.end);
  const right = (f) => (f.options?.length ? f.options : [f.replacement]).some((o) => o != null && (o === c.origText || o.split('་').includes(c.origSyl) || final.slice(0, f.start) + o + final.slice(f.end) === c.orig));
  if (onWord.some(right)) return { outcome: 'card', elsewhere };
  if (onWord.length) return { outcome: 'flag_wrong', elsewhere };
  return { outcome: 'missed', elsewhere };
}

const PARTICLES = new Set(['ཀྱི', 'གྱི', 'གི', 'འི', 'ཡི', 'ཀྱིས', 'གྱིས', 'གིས', 'འིས', 'ཡིས', 'ས', 'ལ', 'ར', 'རུ', 'སུ', 'ཏུ', 'དུ', 'ན', 'ནས', 'ལས', 'དང', 'ཏེ', 'དེ', 'སྟེ', 'ཀྱང', 'ཡང', 'འང', 'ཅིང', 'ཞིང', 'ཤིང', 'ཅེས', 'ཞེས', 'ཤེས', 'ཅེ', 'ཞེ', 'ཤེ', 'གམ', 'ངམ', 'དམ', 'ནམ', 'བམ', 'མམ', 'འམ', 'རམ', 'ལམ', 'སམ', 'ཏམ', 'གོ', 'ངོ', 'དོ', 'ནོ', 'བོ', 'མོ', 'འོ', 'རོ', 'ལོ', 'སོ', 'ཏོ', 'པ', 'བ', 'མ', 'ཅི', 'ཞི', 'ཤི', 'ཀྱང་']);
const PARTICLE_TAIL = /(འི|འིས|ས|ར|འང|འམ|འོ)$/;
const syllables = (s) => s.split(/[་༌།༎\s]+/).filter(Boolean);
/**
 * What kind of change one region is: tsheg_form (only ༌ ↔ ་, looks the same), punctuation (tsheg, shad, space only),
 * particle, spelling (another word of at most 2 syllables) or rewrite. A rough guide, by syllables.
 */
function kindOf(r, A, B) {
  let x0 = r.a0, x1 = r.a1, y0 = r.b0, y1 = r.b1;
  while (x0 > 0 && !BOUNDARY.test(A[x0 - 1])) x0--;
  while (x1 < A.length && !BOUNDARY.test(A[x1])) x1++;
  while (y0 > 0 && !BOUNDARY.test(B[y0 - 1])) y0--;
  while (y1 < B.length && !BOUNDARY.test(B[y1])) y1++;
  const a = A.slice(x0, x1), b = B.slice(y0, y1);
  if (a.replace(/༌/g, '་') === b.replace(/༌/g, '་')) return 'tsheg_form';
  if (a.replace(/[་༌།༎\s]/g, '') === b.replace(/[་༌།༎\s]/g, '')) return 'punctuation';
  const sa = syllables(a), sb = syllables(b);
  const onlyA = sa.filter((x) => !sb.includes(x)), onlyB = sb.filter((x) => !sa.includes(x));
  if ([...onlyA, ...onlyB].every((x) => PARTICLES.has(x))) return 'particle';
  if (onlyA.length === 1 && onlyB.length === 1 && onlyA[0].replace(PARTICLE_TAIL, '') === onlyB[0].replace(PARTICLE_TAIL, '')) return 'particle';
  return Math.max(onlyA.length, onlyB.length) <= 2 ? 'spelling' : 'rewrite';
}

const snip = (s, at) => s.slice(Math.max(0, at - 12), at + 22).slice(0, 40);

// ---------- score ----------
function score() {
  const OUT = val('--out', null);
  if (!OUT) throw new Error('--out <name> is needed for --stage score');
  const cases = readJsonl(CASES);
  const answers = new Map(readJsonl(ANSWERS).filter((r) => r.ok).map((r) => [r.id, r]));
  // every call made into this work folder (also answers of cases a later sample left out), and the cases scored
  const cost = readJsonl(ANSWERS).reduce((t, r) => t + (r.cost_usd ?? 0), 0);
  const costCases = cases.reduce((t, c) => t + (answers.get(c.id)?.cost_usd ?? 0), 0);
  const stats = JSON.parse(readFileSync(join(WORK, 'sample-stats.json'), 'utf8'));
  const SETUPS = {
    'Rules only': (c) => rules(c.input),
    'AI only': (c, a) => ({ text: a.text, flags: [] }),
    'App (AI, rules, AI choice)': (c, a) => appPath(c.input, a.text, a.choices),
  };
  const OUTCOMES = ['restored', 'card', 'flag_wrong', 'other', 'missed'];
  const tally = {}; // pool → setup → counts
  const kinds = {}; // pool → kind → app outcome counts
  const harmKinds = {}; // setup → kind → pieces
  const ex = { restored: [], card: [], other: [], missed: [], harm: [] };
  let failed = 0, choiceCalls = 0, choicePicked = 0, choiceFailed = 0;
  for (const c of cases) {
    const a = answers.get(c.id);
    if (!a) { failed++; continue; }
    if (a.choices) choiceCalls++;
    if (a.choiceFailed) choiceFailed++;
    for (const [name, fn] of Object.entries(SETUPS)) {
      const out = fn(c, a);
      if (name.startsWith('App') && out.picked) choicePicked++;
      const t = ((tally[c.pool] ??= {})[name] ??= { n: 0, elsewhere: 0, ...Object.fromEntries(OUTCOMES.map((o) => [o, 0])), changed: 0 });
      t.n++;
      if (c.pool === 'clean') {
        if (out.text !== c.input) {
          t.changed++;
          const ks = new Set(diff(c.input, out.text).map((r) => kindOf(r, c.input, out.text)));
          for (const k of ks) ((harmKinds[name] ??= {})[k] = (harmKinds[name]?.[k] ?? 0) + 1);
          // every change, for reading by hand; stays in the work folder (outside the repo)
          if (name.startsWith('App')) appendFileSync(join(WORK, 'clean-changes.txt'), `${[...ks].join('+')}\t${c.id}\n  ${c.input}\n  ${out.text}\n`);
          if (name.startsWith('App') && ex.harm.length < 6) {
            const r = diff(c.input, out.text)[0];
            ex.harm.push(`${[...ks].join('+')}: ${snip(c.input, r.a0)} ⇒ ${snip(out.text, r.b0)}`);
          }
        }
        continue;
      }
      const v = classify(c, out);
      t[v.outcome]++;
      if (v.elsewhere) t.elsewhere++;
      if (name.startsWith('App')) {
        const k = ((kinds[c.pool] ??= {})[c.kind] ??= { n: 0, ...Object.fromEntries(OUTCOMES.map((o) => [o, 0])) });
        k.n++; k[v.outcome]++;
        const bucket = v.outcome === 'flag_wrong' ? 'card' : v.outcome;
        if (ex[bucket] && ex[bucket].length < 4) {
          const line = `${c.pool === 'real' ? 'real word' : 'non-word'}, ${c.kind}: ${c.origText} → ${c.mutText} · ${snip(c.input, c.start)}`;
          ex[bucket].push(v.outcome === 'other' ? `${line} ⇒ ${snip(out.text, c.start)}` : line);
        }
      }
    }
  }

  const pct = (k, n) => (n ? `${((100 * k) / n).toFixed(1)}%` : '–');
  const names = Object.keys(SETUPS);
  const md = [`# Injected spelling typos through the app's Tibetan grammar path (${OUT})`, '',
    `Model ${MODEL_ID} (first step of the app's Tibetan chain) with the app's grammar prompt and Tibetan checklist; rules with the server-only spelling help. ${cases.length} cases, ${failed} without an answer. Cost of these cases $${costCases.toFixed(4)}; all calls in the work folder $${cost.toFixed(4)}.`, ''];
  const POOLS = [['real', 'Letter typo that makes another real word'], ['nonword', 'Letter typo that makes a non-word, missed by the rules']];
  for (const [p, title] of POOLS) {
    md.push(`## ${title}`, '', '| Setup | Count | Restored | Card, right form | Card, wrong form | Changed to something else | Missed | Also changed elsewhere |', '|---|---|---|---|---|---|---|---|');
    for (const n of names) { const t = tally[p]?.[n]; if (t) md.push(`| ${n} | ${t.n} | ${OUTCOMES.map((o) => `${t[o]} (${pct(t[o], t.n)})`).join(' | ')} | ${t.elsewhere} (${pct(t.elsewhere, t.n)}) |`); }
    md.push('');
  }
  md.push('## Clean sentences (no typo)', '', '| Setup | Count | Changed | Spelling | Particle | Shad / tsheg / space | Only ༌ → ་ | Rewrite |', '|---|---|---|---|---|---|---|---|');
  for (const n of names) { const t = tally.clean?.[n]; if (t) md.push(`| ${n} | ${t.n} | ${t.changed} (${pct(t.changed, t.n)}) | ${['spelling', 'particle', 'punctuation', 'tsheg_form', 'rewrite'].map((k) => harmKinds[n]?.[k] ?? 0).join(' | ')} |`); }
  md.push('', '## App path by typo kind', '', '| Pool · kind | Count | Restored | Card, right | Card, wrong | Other | Missed |', '|---|---|---|---|---|---|---|');
  for (const [p] of POOLS) for (const [k, t] of Object.entries(kinds[p] ?? {}).sort((x, y) => y[1].n - x[1].n)) md.push(`| ${p} · ${k} | ${t.n} | ${OUTCOMES.map((o) => t[o]).join(' | ')} |`);
  md.push('', `Choice call: made on ${choiceCalls} cases (${choiceFailed} failed and kept the cards); it changed the text on ${choicePicked}.`, '', '## Examples (app path)', '');
  for (const [k, list] of Object.entries(ex)) for (const l of list) md.push(`- ${k}: ${l}`);
  md.push('');
  mkdirSync(join(RESULTS, OUT), { recursive: true });
  writeFileSync(join(RESULTS, OUT, 'report.md'), md.join('\n'));
  writeFileSync(join(RESULTS, OUT, 'summary.json'), JSON.stringify({ model: MODEL_ID, costUsd: +cost.toFixed(4), costOfCasesUsd: +costCases.toFixed(4), sample: stats, cases: cases.length, failed, choice: { calls: choiceCalls, failed: choiceFailed, changedText: choicePicked }, results: tally, cleanChangeKinds: harmKinds, appByKind: kinds }, null, 1));
  console.log(md.join('\n'));
}

if (STAGE === 'sample') sample();
else if (STAGE === 'ai') await runAi();
else score();
