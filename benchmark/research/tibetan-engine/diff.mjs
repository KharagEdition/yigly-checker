// Word-level diff + rule-based classification/explanations for Tibetan. No LLM.
//
// How the diff works:
//   1. character-level alignment of original vs fixed text (exact, cheap),
//   2. every edit is widened to whole-syllable boundaries (an edit that starts or ends inside a
//      syllable, or that only touches a tsheg/shad, takes the neighbouring syllable with it),
//   3. edits that overlap after widening are merged, so one wrong word is one correction.
import { finalClass, vowelLike, detectParticleErrors, explainParticle } from './engine.mjs';

const isDelimCh = (ch) => ch === '་' || ch === '༌' || ch === '།' || ch === '༎' || ch === '༏' || ch === '༐' || ch === '༑' || ch === '༔' || /\s/.test(ch);
// "syllable char": anything that is not a delimiter, space or the end of the string
const isSyl = (ch) => ch !== undefined && !isDelimCh(ch);

/** Character-level edit script between a and b as [{s,e,j1,j2}] (a[s..e) -> b[j1..j2)). */
export function charOps(a, b) {
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const A = a.slice(pre, a.length - suf), B = b.slice(pre, b.length - suf);
  const n = A.length, m = B.length;
  if (n === 0 && m === 0) return [];
  if (n * m > 6_000_000) return [{ s: pre, e: a.length - suf, j1: pre, j2: b.length - suf }]; // pathological: one coarse edit
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = [];
  let i = 0, j = 0, cur = null;
  const flush = () => { if (cur) { ops.push({ s: pre + cur.i1, e: pre + cur.i2, j1: pre + cur.j1, j2: pre + cur.j2 }); cur = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { flush(); i++; j++; continue; }
    cur ??= { i1: i, i2: i, j1: j, j2: j };
    if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) { j++; cur.j2 = j; } else { i++; cur.i2 = i; }
  }
  flush();
  return ops.map((o) => slide(a, b, o));
}

/** Slide a pure insertion/deletion to the left as far as the text allows (canonical form). */
function slide(a, b, o) {
  let { s, e, j1, j2 } = o;
  if (j1 === j2) { while (s > 0 && j1 > 0 && a[s - 1] === a[e - 1] && b[j1 - 1] === a[s - 1]) { s--; e--; j1--; j2--; } }
  else if (s === e) { while (j1 > 0 && s > 0 && b[j1 - 1] === b[j2 - 1] && a[s - 1] === b[j1 - 1]) { s--; e--; j1--; j2--; } }
  return { s, e, j1, j2 };
}

function expandStart(T, s) {
  if (s > 0 && isSyl(T[s - 1])) { while (s > 0 && isSyl(T[s - 1])) s--; }
  return s;
}
function expandEnd(T, e) {
  if (e > 0 && isSyl(T[e - 1]) && isSyl(T[e])) { while (isSyl(T[e])) e++; }
  return e;
}

function widenOne(a, b, it) {
  let { s, e, j1, j2 } = it;
  for (let guard = 0; guard < 20; guard++) {
    let changed = false;
    const S = expandStart(a, s), E = expandEnd(a, e);
    if (S < s) { j1 -= s - S; s = S; changed = true; }
    if (E > e) { j2 += E - e; e = E; changed = true; }
    const S2 = expandStart(b, j1), E2 = expandEnd(b, j2);
    if (S2 < j1) { s -= j1 - S2; j1 = S2; changed = true; }
    if (E2 > j2) { e += E2 - j2; j2 = E2; changed = true; }
    if (!changed) break;
  }
  return { s, e, j1, j2 };
}

/** Corrections between original and fixed, each a whole word. Offsets index the ORIGINAL text. */
export function diffCorrections(original, fixed) {
  if (original === fixed) return [];
  let items = charOps(original, fixed);
  for (;;) {
    const w = items.map((it) => widenOne(original, fixed, it));
    let merged = false;
    for (let i = 0; i + 1 < w.length; i++) {
      if (w[i].e >= w[i + 1].s || w[i].j2 >= w[i + 1].j1) {
        items.splice(i, 2, slide(original, fixed, { s: items[i].s, e: items[i + 1].e, j1: items[i].j1, j2: items[i + 1].j2 }));
        merged = true;
        break;
      }
    }
    if (!merged) { items = w; break; }
  }
  const out = [];
  for (const it of items) {
    const orig = original.slice(it.s, it.e), repl = fixed.slice(it.j1, it.j2);
    if (orig === repl) continue;
    let k = it.s - 1;
    while (k >= 0 && isDelimCh(original[k])) k--;
    let ctx = null;
    if (k >= 0) { let st = k; while (st > 0 && isSyl(original[st - 1])) st--; ctx = { text: original.slice(st, k + 1), start: st, end: k + 1 }; }
    out.push({ start: it.s, end: it.e, original: orig, replacement: repl, context: ctx });
  }
  return out;
}

// ---- classification + explanations ---------------------------------------------------------
const strip = (s) => s.replace(/[་༌\s།༎]/g, '');
const count = (s, ch) => [...s].filter((c) => c === ch).length;

const hasSeq = (arr, sub) => { for (let i = 0; i + sub.length <= arr.length; i++) if (sub.every((x, k) => arr[i + k] === x)) return true; return false; };
let HONORIFIC = null; // [{plain, honorific, explanation}], learned from the reviewed data
export function setHonorificLexicon(pairs) { HONORIFIC = pairs; }

export function classifyCorrection(c, originalText) {
  const o = strip(c.original), r = strip(c.replacement);

  // 1. Only tsheg / shad / spaces changed.
  if (o === r) {
    const beforeShad = originalText[c.end] === '།' || originalText[c.end] === '༎';
    if (beforeShad || c.original.includes('།') || c.replacement.includes('།') || count(c.original, '།') !== count(c.replacement, '།')) {
      const endsSentence = c.replacement.endsWith('།') && !c.original.endsWith('།');
      const ng = c.replacement.endsWith('ང་།');
      return { type: 'punctuation', subtype: 'shad_tsheg', explanation: endsSentence && !ng ? 'The sentence must end with a shad (།).' : ng ? 'After a final ང keep the tsheg before the shad (ང་།).' : 'No tsheg is written before the shad except after a final ང.' };
    }
    return { type: 'punctuation', subtype: 'missing_tsheg', explanation: count(c.replacement, '་') >= count(c.original, '་') ? `A tsheg (་) is needed between the syllables of ${c.replacement.replace(/[།\s]/g, '')}.` : 'This tsheg (་) is not needed here.' };
  }

  // 2. A particle that disagrees with the syllable before it.
  for (const issue of detectParticleErrors(originalText)) {
    if (issue.start < c.end && issue.end > c.start && strip(c.replacement).includes(strip(issue.suggest))) {
      return { type: 'grammar', subtype: issue.subtype, explanation: explainParticle(issue) };
    }
  }

  // 3. Honorific for a plain word (syllable-level lexicon).
  if (HONORIFIC) {
    const oS = c.original.split('་').filter(Boolean), rS = c.replacement.split('་').filter(Boolean);
    for (const h of HONORIFIC) if (hasSeq(oS, h.plain) && hasSeq(rS, h.honorific)) return { type: 'honorific', subtype: 'honorific_mismatch', explanation: h.explanation };
  }

  // 3b. An ergative particle was missing after the doer (a name, pronoun or noun).
  const added = c.replacement.startsWith(c.original) ? c.replacement.slice(c.original.length) : null;
  if (added && c.original && (['་ཀྱིས', '་གིས', '་གྱིས', '་ཡིས'].includes(added) || (added === 'ས' && vowelLike(finalClass(c.original.split('་').filter(Boolean).pop() ?? ''))))) {
    return { type: 'grammar', subtype: 'missing_ergative', explanation: `The doer of a completed action takes the ergative here: write ${c.replacement.replace(/[།s]/g, '')}.` };
  }

  // 4. Ergative ས added to a vowel-final word.
  const oSyl = c.original.split('་').filter(Boolean), rSyl = c.replacement.split('་').filter(Boolean);
  if (rSyl.length >= 1 && oSyl.length >= 1 && rSyl[0] === oSyl[0] + 'ས' && vowelLike(finalClass(oSyl[0]))) {
    return { type: 'grammar', subtype: 'missing_ergative', explanation: `The doer of a completed action takes the ergative here: write ${oSyl[0]}ས.` };
  }

  // 5. Everything else.
  if (o === '' || r === '') return { type: 'grammar', subtype: r === '' ? 'extra_word' : 'missing_word', explanation: r === '' ? 'This word is not needed here.' : 'A word is missing here.' };
  return { type: 'spelling', subtype: 'spelling', explanation: `${c.replacement.replace(/[།\s]/g, '')} is the correct spelling.` };
}

const PARTICLE_FORMS = new Set(['གི', 'ཀྱི', 'གྱི', 'ཡི', 'གིས', 'ཀྱིས', 'གྱིས', 'ཡིས', 'ཏུ', 'དུ', 'སུ', 'རུ', 'ཀྱང', 'ཡང', 'ཅིང', 'ཞིང', 'ཤིང']);

/** A particle that only changed to agree with the word before it belongs to that word's correction. */
function mergeDependentParticles(original, list) {
  const out = [];
  for (const c of list) {
    const prev = out[out.length - 1];
    const isParticleSwap = PARTICLE_FORMS.has(strip(c.original)) && PARTICLE_FORMS.has(strip(c.replacement));
    if (prev && isParticleSwap && original.slice(prev.end, c.start) === '་' && !PARTICLE_FORMS.has(strip(prev.original))) {
      out[out.length - 1] = { start: prev.start, end: c.end, original: original.slice(prev.start, c.end), replacement: prev.replacement + '་' + c.replacement, context: prev.context };
    } else out.push(c);
  }
  return out;
}

export function analyze(original, fixed) {
  return mergeDependentParticles(original, diffCorrections(original, fixed)).map((c) => ({ ...c, ...classifyCorrection(c, original) }));
}

/** Learn plain -> honorific syllable pairs from reviewed errors ({wrong,right,explanation}). */
export function learnHonorifics(errors) {
  const seen = new Map();
  for (const e of errors) {
    const w = e.wrong.split('་').filter(Boolean), r = e.right.split('་').filter(Boolean);
    let p = 0;
    while (p < w.length && p < r.length && w[p] === r[p]) p++;
    let q = 0;
    while (q < w.length - p && q < r.length - p && w[w.length - 1 - q] === r[r.length - 1 - q]) q++;
    let wm = w.slice(p, w.length - q), rm = r.slice(p, r.length - q);
    while (wm.length && rm.length && PARTICLE_FORMS.has(wm[wm.length - 1]) && PARTICLE_FORMS.has(rm[rm.length - 1])) { wm = wm.slice(0, -1); rm = rm.slice(0, -1); }
    if (wm.length >= 1 && wm.length <= 3 && rm.length >= 1 && rm.length <= 3 && !seen.has(wm.join('་') + '>' + rm.join('་'))) seen.set(wm.join('་') + '>' + rm.join('་'), { plain: wm, honorific: rm, explanation: e.explanation });
  }
  return [...seen.values()];
}

/** Add the enclosing dictionary word to each correction: {word:{text,start,end}}. segmentFn = segmenter's segment(). */
export function attachWords(original, corrections, segmentFn) {
  const toks = segmentFn(original).filter((t) => t.isWord);
  return corrections.map((c) => {
    const hit = toks.filter((t) => t.end > c.start && t.start < Math.max(c.end, c.start + 1));
    if (!hit.length) return c;
    const start = Math.min(...hit.map((t) => t.start)), end = Math.max(...hit.map((t) => t.end));
    return { ...c, word: { text: original.slice(start, end), start, end } };
  });
}
