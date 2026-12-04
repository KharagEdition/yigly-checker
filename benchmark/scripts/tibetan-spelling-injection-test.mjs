#!/usr/bin/env node
// Put one spelling or tsheg mistake into real, published Tibetan and see whether the rule engine repairs it.
//
//   node benchmark/scripts/tibetan-spelling-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> [--limit N] [--skip N] [--out <name>] [--examples N] [--server]
//
// Same corpus, pieces and "clean piece" filter as tibetan-injection-test.mjs (particle swaps). Here each clean
// piece gets two separate mistakes, each checked on its own copy of the piece:
//   letter  a one-letter typo in one syllable of one random word: a close root letter (ག/ཀ/ཁ, ད/ཏ/ཐ …), a prefix
//           dropped or added, a suffix ས / ད dropped or added, a wrong vowel (ི/ེ, ུ/ོ), a subjoined ྱ ྲ ླ dropped
//           or added, a superscript ར ལ ས dropped or added. The kind is picked first, so every kind gets a share.
//   tsheg   one tsheg inside a multi-syllable word deleted (བཀྲ་ཤིས → བཀྲཤིས).
// (A tsheg added inside a syllable is not a possible mistake, so there is no extra_tsheg kind.)
// Every choice is seeded from the file name and piece number, so each run injects the same mistakes.
//
// Each mistake is marked "non-word" or "real word": is the misspelled word itself in the segmenter dictionary
// (isKnownWord)? A typo that makes another real word can only be found from context.
//
// Outcomes:
//   restored    the output is the published text again
//   card        the text is unchanged and a card on the misspelled word offers the published spelling
//   flag_wrong  the text is unchanged and a card is on the misspelled word, but without the published spelling
//   other       the rules changed the text into something else (at the word or elsewhere)
//   missed      nothing
// A card that the unchanged published text also gets (same rule, same words) does not count.
//
// False alarms: on the same pieces WITHOUT a mistake (all pieces in the range, also those the clean filter
// drops), the spelling findings (type 'spelling', or a missing / extra tsheg) per 1,000 corpus words.
//
// The texts are NOT copied into the repo: only counts and a few snippets of at most 40 characters.
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RESULTS } from './lib/paths.mjs';
import { loadBackend, unsegment, pick, pieces, TIB_WORD } from './lib/tibetan-corpus.mjs';

const args = process.argv.slice(2);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const DIR = val('--dir', null);
if (!DIR) {
  console.error('usage: tibetan-spelling-injection-test.mjs --dir <folder> [--limit N] [--skip N] [--out <name>] [--examples N]');
  process.exit(1);
}
const LIMIT = Number(val('--limit', 0)) || Infinity;
const SKIP = Number(val('--skip', 0));
const OUT = val('--out', 'tibetan-spelling-injection-test');
const EXAMPLES = Number(val('--examples', 1));

// --server: also run the server-only spelling help (dictionary pairs, word check) when this checkout has it
const SERVER = process.argv.includes('--server');
const [{ runTibetanRules }, { isKnownWord }, server] = loadBackend(['utils/tibetan/engine.ts', 'utils/tibetan/segmenter/index.ts', ...(SERVER ? ['utils/tibetan/server-lexicon.ts'] : [])]);
if (server) {
  server.enableDictionaryPairs?.();
  server.enableWordCheck?.();
}

// ---------- syllable surgery ----------
const cp = (c) => c.codePointAt(0);
const isHead = (c) => c != null && cp(c) >= 0x0f40 && cp(c) <= 0x0f6c;
const isSub = (c) => c != null && cp(c) >= 0x0f90 && cp(c) <= 0x0fbc;
const toSub = (c) => String.fromCodePoint(cp(c) + 0x50);
const toHead = (c) => String.fromCodePoint(cp(c) - 0x50);
const hasSubForm = (c) => isHead(c) && cp(c) + 0x50 <= 0x0fbc && cp(c) !== 0x0f6a;
const isVowel = (c) => ['ི', 'ུ', 'ེ', 'ོ'].includes(c);
/** Plain syllables only: letters, subjoined letters and the four vowels (no Sanskrit marks, no a-chung). */
const PLAIN = /^[ཀ-ཬྐ-ྼིེོུ]+$/u;
const PREFIXES = ['ག', 'ད', 'བ', 'མ', 'འ'];
const SUPERS = ['ར', 'ལ', 'ས'];
const SUBJOINED = ['ྱ', 'ྲ', 'ླ'];
const GROUPS = [['ག', 'ཀ', 'ཁ'], ['ད', 'ཏ', 'ཐ'], ['བ', 'པ', 'ཕ'], ['ས', 'ཤ'], ['ཙ', 'ཚ', 'ཛ'], ['ཅ', 'ཆ', 'ཇ'], ['ཟ', 'ཞ'], ['ང', 'ཉ']];
const groupOf = (c) => GROUPS.find((g) => g.includes(isSub(c) ? toHead(c) : c));
// Letter stacks that exist, so an added subjoined letter or superscript makes a plausible typo (no རྲ, no འསྡ).
const TAKES_SUB = { 'ྱ': 'ཀཁགཔཕབམ', 'ྲ': 'ཀཁགཏཐདཔཕབམསཧ', 'ླ': 'ཀགབཟརས' };
const TAKES_SUPER = { 'ར': 'ཀགངཇཉཏདནབམཙཛ', 'ལ': 'ཀགངཅཇཏདཔབཧ', 'ས': 'ཀགངཉཏདནཔབམཙ' };

/** Where the prefix, superscript and root letter are (a heuristic that is right for the plain syllables used). */
function parse(ch) {
  const letters = ch.filter(isHead).length;
  const hasPrefix = PREFIXES.includes(ch[0]) && isHead(ch[1]) && (isSub(ch[2]) || isVowel(ch[2]) || letters >= 3);
  const r = hasPrefix ? 1 : 0;
  const hasSuper = SUPERS.includes(ch[r]) && isSub(ch[r + 1]);
  return { hasPrefix, r, hasSuper, root: hasSuper ? r + 1 : r };
}

const LETTER_KINDS = ['consonant', 'prefix_drop', 'prefix_add', 'suffix_drop', 'suffix_add', 'vowel', 'subjoined_drop', 'subjoined_add', 'superscript_drop', 'superscript_add'];

/** The misspellings of one kind for one syllable (possibly none). */
function variants(syl, kind) {
  if (!PLAIN.test(syl) || !isHead(syl[0])) return [];
  const ch = [...syl];
  const { hasPrefix, r, hasSuper, root } = parse(ch);
  const res = [];
  const put = (i, del, ...ins) => { const c = ch.slice(); c.splice(i, del, ...ins); res.push(c.join('')); };
  const last = ch.length - 1;
  switch (kind) {
    case 'consonant':
      // the root letter only: a close letter as prefix or suffix is mostly not a possible spelling
      for (const o of groupOf(ch[root]) ?? []) {
        const c = ch[root];
        if (o === (isSub(c) ? toHead(c) : c)) continue;
        if (hasSuper && !TAKES_SUPER[ch[r]].includes(o)) continue; // no རྑ
        if (SUBJOINED.includes(ch[root + 1]) && !TAKES_SUB[ch[root + 1]].includes(o)) continue; // no ཐྱ
        put(root, 1, isSub(c) ? toSub(o) : o);
      }
      break;
    case 'prefix_drop':
      if (hasPrefix) put(0, 1);
      break;
    case 'prefix_add':
      if (!hasPrefix) for (const p of PREFIXES) if (p !== ch[0]) put(0, 0, p);
      break;
    case 'suffix_drop':
      if (last > root && ['ས', 'ད'].includes(ch[last])) put(last, 1);
      break;
    case 'suffix_add':
      if (!['ས', 'ད'].includes(ch[last]) && ch.length > 1) put(last + 1, 0, 'ས');
      if (['ན', 'ར', 'ལ'].includes(ch[last]) && last > root) put(last + 1, 0, 'ད');
      break;
    case 'vowel': {
      const swap = { 'ི': 'ེ', 'ེ': 'ི', 'ུ': 'ོ', 'ོ': 'ུ' };
      ch.forEach((c, i) => { if (swap[c]) put(i, 1, swap[c]); });
      break;
    }
    case 'subjoined_drop':
      ch.forEach((c, i) => { if (SUBJOINED.includes(c) && i > 0) put(i, 1); });
      break;
    case 'subjoined_add':
      if (!hasSuper && isHead(ch[root]) && !isSub(ch[root + 1])) for (const s of SUBJOINED) if (TAKES_SUB[s].includes(ch[root])) put(root + 1, 0, s);
      break;
    case 'superscript_drop':
      if (hasSuper) put(r, 2, toHead(ch[r + 1]));
      break;
    case 'superscript_add':
      // only བ takes a prefix before a superscript, and only ར or ས (བསྒྲུབ, བརྟན)
      if (!hasSuper && (!hasPrefix || ch[0] === 'བ') && hasSubForm(ch[root]) && !isSub(ch[root + 1])) {
        for (const s of SUPERS) if (TAKES_SUPER[s].includes(ch[root]) && !(hasPrefix && s === 'ལ')) put(root, 1, s, toSub(ch[root]));
      }
      break;
  }
  return [...new Set(res)].filter((v) => v !== syl);
}

// ---------- counting ----------
const OUTCOMES = ['restored', 'card', 'flag_wrong', 'other', 'missed'];
const blank = () => ({ n: 0, ...Object.fromEntries(OUTCOMES.map((o) => [o, 0])), otherAtWord: 0 });
const table = new Map(); // `${kind}|${real}` → counts
const add = (key, outcome, atWord) => {
  if (!table.has(key)) table.set(key, blank());
  const b = table.get(key);
  b.n++; b[outcome]++;
  if (outcome === 'other' && atWord) b.otherAtWord++;
};
const examples = { letter: Object.fromEntries(OUTCOMES.map((o) => [o, []])), tsheg: Object.fromEntries(OUTCOMES.map((o) => [o, []])) };
const byRule = new Map(); // which rule answered an injected mistake
const isSpelling = (f) => f.type === 'spelling' || f.subtype === 'missing_tsheg' || f.subtype === 'extra_tsheg';
const notNoise = (f) => f.subtype !== 'unicode_form' && f.subtype !== 'invisible_character';
const fa = { pieces: 0, words: 0, findings: 0, auto: 0, flag: 0, piecesWithFinding: 0, unicodeOrInvisible: 0, byRule: new Map(), examples: [] };
let seen = 0, used = 0, skippedDirty = 0, noSpan = 0, origKnown = 0, injected = 0;

const stem = (tok) => tok.split('-')[0];
const snip = (s, at) => s.slice(Math.max(0, at - 12), at + 20);

/** Run the rules on one bad copy of the piece and count the outcome. */
function judge(kind, toks, at, badTok, origSyl, file) {
  const orig = unsegment(toks.join(' '));
  const bad = toks.slice();
  bad[at] = badTok;
  const input = unsegment(bad.join(' '));
  if (input === orig) return;
  const before = unsegment(toks.slice(0, at).join(' ')).length;
  const mutText = badTok.replace(/-/g, '');
  const origText = toks[at].replace(/-/g, '');
  const start = input.indexOf(mutText, Math.max(0, before - 1));
  if (start < 0 || start > before + 2 || orig.slice(start, start + origText.length) !== origText) { noSpan++; return; }
  const end = start + mutText.length;
  const real = isKnownWord(stem(badTok).replace(/་$/, '')) ? 'real word' : 'non-word';
  if (isKnownWord(stem(toks[at]))) origKnown++;
  injected++;

  const base = runTibetanRules(orig).flags;
  const r = runTibetanRules(input);
  const fresh = r.flags.filter((f) => !base.some((b) => b.ruleId === f.ruleId && Math.abs(b.start - f.start) <= 1 && orig.slice(b.start, b.end) === input.slice(f.start, f.end)));
  const onWord = fresh.filter((f) => f.start < end && start < f.end);
  const rightOption = (f) => (f.options ?? [f.replacement]).some((o) =>
    input.slice(0, f.start) + o + input.slice(f.end) === orig || o === origText || (origSyl && o.split('་').includes(origSyl)));
  let outcome, atWord = false, rule = null;
  if (r.text === orig) { outcome = 'restored'; rule = r.applied.map((f) => f.ruleId).join('+'); }
  else if (r.text !== input) {
    outcome = 'other';
    let p = 0;
    while (p < input.length && input[p] === r.text[p]) p++;
    let q = 0;
    while (q < input.length - p && input[input.length - 1 - q] === r.text[r.text.length - 1 - q]) q++;
    atWord = p < end && start < input.length - q;
    rule = r.applied.map((f) => f.ruleId).join('+');
  } else if (onWord.some(rightOption)) { outcome = 'card'; rule = onWord.find(rightOption).ruleId; }
  else if (onWord.length) { outcome = 'flag_wrong'; rule = onWord[0].ruleId; }
  else outcome = 'missed';
  add(`${kind}|${real}`, outcome, atWord);
  if (rule) {
    const k = `${kind.startsWith('tsheg') ? 'tsheg' : 'letter'} · ${outcome} · ${rule}`;
    byRule.set(k, (byRule.get(k) ?? 0) + 1);
  }
  const group = kind === 'tsheg' ? 'tsheg' : 'letter';
  if (outcome !== 'restored' && examples[group][outcome].length < EXAMPLES) {
    examples[group][outcome].push(`${kind}, ${real}: ${origText} → ${mutText} · ${snip(input, start)}${outcome === 'other' ? ` ⇒ ${snip(r.text, start)}` : ''} (${file})`);
  }
}

for (const f of readdirSync(DIR).filter((x) => x.endsWith('.txt')).sort()) {
  if (used >= LIMIT) break;
  for (const toks of pieces(readFileSync(join(DIR, f), 'utf8'))) {
    if (used >= LIMIT) break;
    if (seen++ < SKIP) continue;
    const orig = unsegment(toks.join(' '));
    if (!/[ཀ-ྼ]{2}/.test(orig)) continue;
    const clean = runTibetanRules(orig);

    // false alarms on the unchanged piece
    const words = toks.filter((t) => TIB_WORD.test(t)).length;
    fa.pieces++; fa.words += words;
    const sp = [...clean.applied, ...clean.flags].filter(isSpelling);
    fa.unicodeOrInvisible += sp.filter((x) => !notNoise(x)).length;
    const real = sp.filter(notNoise);
    if (real.length) fa.piecesWithFinding++;
    for (const x of real) {
      fa.findings++; fa[x.action]++;
      const k = `${x.ruleId} ${x.action}`;
      fa.byRule.set(k, (fa.byRule.get(k) ?? 0) + 1);
      if (fa.examples.length < EXAMPLES * 3 && x.action === 'flag') fa.examples.push(`${x.ruleId}: ${snip(orig, x.start)} (${f})`);
    }

    if (clean.text !== orig) { skippedDirty++; continue; }
    used++;
    const wordIdx = toks.map((t, i) => (TIB_WORD.test(t) ? i : -1)).filter((i) => i >= 0);
    if (!wordIdx.length) continue;

    // letter: kind first, then the first word (from a random start) where that kind is possible
    const k0 = pick(`${f}:${seen}:kind`, LETTER_KINDS.length);
    let done = false;
    for (let dk = 0; dk < LETTER_KINDS.length && !done; dk++) {
      const kind = LETTER_KINDS[(k0 + dk) % LETTER_KINDS.length];
      const w0 = pick(`${f}:${seen}:word`, wordIdx.length);
      for (let dw = 0; dw < wordIdx.length && !done; dw++) {
        const at = wordIdx[(w0 + dw) % wordIdx.length];
        const [st, affix] = toks[at].split('-');
        const syls = st.split('་');
        const opts = syls.map((s, si) => variants(s, kind).map((v) => [si, v])).flat();
        if (!opts.length) continue;
        const [si, v] = opts[pick(`${f}:${seen}:${kind}:v`, opts.length)];
        const newSyls = syls.slice();
        newSyls[si] = v;
        judge(kind, toks, at, newSyls.join('་') + (affix !== undefined ? `-${affix}` : ''), syls[si], f);
        done = true;
      }
    }

    // tsheg: delete one tsheg inside a multi-syllable word
    const multi = wordIdx.filter((i) => stem(toks[i]).replace(/་$/, '').includes('་'));
    if (multi.length) {
      const at = multi[pick(`${f}:${seen}:tsheg`, multi.length)];
      const [st, affix] = toks[at].split('-');
      const inner = [...st.replace(/་$/, '').matchAll(/་/g)].map((m) => m.index);
      const cut = inner[pick(`${f}:${seen}:tsheg:i`, inner.length)];
      judge('tsheg', toks, at, st.slice(0, cut) + st.slice(cut + 1) + (affix !== undefined ? `-${affix}` : ''), null, f);
    }
  }
}

// ---------- report ----------
const pct = (a, n) => (n ? `${((100 * a) / n).toFixed(1)}%` : '–');
const sum = (keys) => keys.reduce((t, k) => { const b = table.get(k); if (b) for (const x of Object.keys(t)) t[x] += b[x]; return t; }, blank());
const row = (label, b) => `| ${label} | ${b.n} | ${OUTCOMES.map((o) => `${b[o]} (${pct(b[o], b.n)})`).join(' | ')} |`;
const head = ['| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |', '|---|---|---|---|---|---|---|'];
const REALS = ['non-word', 'real word'];
const kinds = [...LETTER_KINDS, 'tsheg'];
const letterAll = sum(LETTER_KINDS.flatMap((k) => REALS.map((r) => `${k}|${r}`)));
const per1k = (n) => (fa.words ? ((1000 * n) / fa.words).toFixed(2) : '–');

const md = [`# Injected spelling and tsheg mistakes in published text (${OUT})`, '',
  `Source: Esukhia Nanhai corpus (CC-BY-4.0 © Esukhia), word split undone${SKIP ? `, after the first ${SKIP} pieces` : ''}. ${used} clean pieces used; ${skippedDirty} left out because the rules already change the published text. ${injected} mistakes injected (${noSpan} dropped: word not found back in the text). ${origKnown} of the original words are in the segmenter dictionary.`, '',
  '## Summary', '', ...head,
  row('letter typo, non-word', sum(LETTER_KINDS.map((k) => `${k}|non-word`))),
  row('letter typo, real word', sum(LETTER_KINDS.map((k) => `${k}|real word`))),
  row('letter typo, all', letterAll),
  row('tsheg deleted, non-word', sum(['tsheg|non-word'])),
  row('tsheg deleted, real word', sum(['tsheg|real word'])),
  row('tsheg deleted, all', sum(['tsheg|non-word', 'tsheg|real word'])),
  '', `"Other change": ${letterAll.otherAtWord} of ${letterAll.other} letter and ${sum(['tsheg|non-word', 'tsheg|real word']).otherAtWord} of ${sum(['tsheg|non-word', 'tsheg|real word']).other} tsheg changes touched the misspelled word.`, '',
  '## By kind', '', ...head,
  ...kinds.flatMap((k) => REALS.filter((r) => table.has(`${k}|${r}`)).map((r) => row(`${k}, ${r}`, table.get(`${k}|${r}`)))), '',
  '## False alarms on the unchanged pieces', '',
  `${fa.pieces} pieces, ${fa.words} corpus words. Spelling findings (type spelling, or a missing / extra tsheg; Unicode-form and invisible-character clean-ups left out: ${fa.unicodeOrInvisible}): **${fa.findings} = ${per1k(fa.findings)} per 1,000 words** (${fa.auto} automatic changes = ${per1k(fa.auto)}, ${fa.flag} cards = ${per1k(fa.flag)}); ${fa.piecesWithFinding} pieces have one.`, '',
  ...(fa.byRule.size ? ['| Rule | Count | Per 1,000 words |', '|---|---|---|', ...[...fa.byRule.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} | ${per1k(n)} |`), ''] : []),
  '## Which rule answered', '', '| Mistake · outcome · rule | Count |', '|---|---|',
  ...[...byRule.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `| ${k} | ${n} |`), '',
  '## A few examples', ''];
for (const g of ['letter', 'tsheg']) for (const o of OUTCOMES) if (examples[g][o].length) md.push(`- ${g} / ${o}: ${examples[g][o].join(' ¦ ')}`);
if (fa.examples.length) md.push(`- false alarm cards: ${fa.examples.join(' ¦ ')}`);
md.push('');

mkdirSync(join(RESULTS, OUT), { recursive: true });
writeFileSync(join(RESULTS, OUT, 'report.md'), md.join('\n'));
writeFileSync(join(RESULTS, OUT, 'summary.json'), JSON.stringify({
  args: { skip: SKIP, limit: Number.isFinite(LIMIT) ? LIMIT : null },
  pieces: used, skippedDirty, injected, noSpan, origKnown,
  letter: { nonWord: sum(LETTER_KINDS.map((k) => `${k}|non-word`)), realWord: sum(LETTER_KINDS.map((k) => `${k}|real word`)), all: letterAll },
  tsheg: { nonWord: sum(['tsheg|non-word']), realWord: sum(['tsheg|real word']), all: sum(['tsheg|non-word', 'tsheg|real word']) },
  byKind: Object.fromEntries([...table.entries()].sort()),
  falseAlarms: { pieces: fa.pieces, words: fa.words, findings: fa.findings, auto: fa.auto, flag: fa.flag, per1000Words: Number(per1k(fa.findings)), piecesWithFinding: fa.piecesWithFinding, unicodeOrInvisible: fa.unicodeOrInvisible, byRule: Object.fromEntries([...fa.byRule.entries()].sort((a, b) => b[1] - a[1])) },
  answeredBy: Object.fromEntries([...byRule.entries()].sort((a, b) => b[1] - a[1])),
}, null, 1));
console.log(md.slice(0, 13).join('\n'));
console.log(md.find((l) => l.startsWith(`${fa.pieces} pieces`)));
