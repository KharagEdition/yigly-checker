// Tibetan grammar engine prototype: syllable tokenizer, particle-agreement rules,
// syllable-aware diff and rule-based classification/explanations. No LLM, no dependencies.

const TSHEG = '་', TSHEG2 = '༌';
const SHADS = new Set(['།', '༎', '༏', '༐', '༑', '༒', '༔']);
const isTib = (ch) => ch >= 'ༀ' && ch <= '࿿';
const isDelim = (ch) => ch === TSHEG || ch === TSHEG2 || SHADS.has(ch);
const isBase = (ch) => ch >= 'ཀ' && ch <= 'ཬ';
const isSub = (ch) => ch >= 'ྐ' && ch <= 'ྼ';
const isVowelSign = (ch) => (ch >= 'ཱ' && ch <= 'ཾ') || ch === 'ྀ' || ch === 'ཱྀ';

/** Tile the text into tokens: syllables (runs of Tibetan letters), tsheg, shad, space, other. */
export function tokenize(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const start = i;
    if (/\s/.test(ch)) { while (i < text.length && /\s/.test(text[i])) i++; out.push({ t: text.slice(start, i), s: start, e: i, kind: 'space' }); }
    else if (ch === TSHEG || ch === TSHEG2) { i++; out.push({ t: ch, s: start, e: i, kind: 'tsheg' }); }
    else if (SHADS.has(ch)) { i++; out.push({ t: ch, s: start, e: i, kind: 'shad' }); }
    else if (isTib(ch)) { while (i < text.length && isTib(text[i]) && !isDelim(text[i])) i++; out.push({ t: text.slice(start, i), s: start, e: i, kind: 'syl' }); }
    else { i++; out.push({ t: ch, s: start, e: i, kind: 'other' }); }
  }
  return out;
}

/** The class of a syllable's final letter: one of ག ང ད ན བ མ འ ར ལ ས, or 'V' (vowel / root). */
export function finalClass(syl) {
  const chars = [...syl];
  const last = chars[chars.length - 1];
  if (!last) return null;
  if (isVowelSign(last) || isSub(last)) return 'V';
  if (!isBase(last)) return null;
  const bases = chars.filter(isBase).length;
  if (last === 'འ') return 'འ';
  if (!'གངདནབམརལས'.includes(last)) return 'V';
  if (bases === 1) return 'V'; // the only consonant is the root: the syllable ends in the inherent "a"
  return last;
}
export const vowelLike = (c) => c === 'V' || c === 'འ';

// ---- particle agreement tables (same rules the reviewed benchmark data uses) -----------
export const PARTICLES = {
  genitive: { forms: ['གི', 'ཀྱི', 'གྱི', 'ཡི'], joined: 'འི', name: 'genitive particle',
    pick: (c) => ('གང'.includes(c) ? 'གི' : 'དབས'.includes(c) ? 'ཀྱི' : 'ནམརལ'.includes(c) ? 'གྱི' : null) },
  ergative: { forms: ['གིས', 'ཀྱིས', 'གྱིས', 'ཡིས'], joined: 'ས', name: 'ergative particle',
    pick: (c) => ('གང'.includes(c) ? 'གིས' : 'དབས'.includes(c) ? 'ཀྱིས' : 'ནམརལ'.includes(c) ? 'གྱིས' : null) },
  ladon: { forms: ['ཏུ', 'དུ', 'སུ', 'རུ'], joined: 'ར', name: 'la-don',
    pick: (c) => ('གབ'.includes(c) ? 'ཏུ' : 'དངནམརལ'.includes(c) ? 'དུ' : c === 'ས' ? 'སུ' : null) },
  concessive: { forms: ['ཀྱང', 'ཡང', 'འང'], joined: null, name: 'concessive particle',
    pick: (c) => ('གདབས'.includes(c) ? 'ཀྱང' : 'ངནམརལ'.includes(c) ? 'ཡང' : null), vowelForm: 'ཡང' },
  connective: { forms: ['ཅིང', 'ཞིང', 'ཤིང'], joined: null, name: 'connective',
    pick: (c) => ('གདབ'.includes(c) ? 'ཅིང' : 'ངནམརལ'.includes(c) ? 'ཞིང' : c === 'ས' ? 'ཤིང' : null), vowelForm: 'ཞིང' },
};
export const FINAL = { // sentence-final statement particle and question particle by final letter
  statement: { ག: 'གོ', ང: 'ངོ', ད: 'དོ', ན: 'ནོ', བ: 'བོ', མ: 'མོ', ར: 'རོ', ལ: 'ལོ', ས: 'སོ', འ: 'ཝོ', V: 'འོ' },
  question: { ག: 'གམ', ང: 'ངམ', ད: 'དམ', ན: 'ནམ', བ: 'བམ', མ: 'མམ', ར: 'རམ', ལ: 'ལམ', ས: 'སམ', འ: 'འམ', V: 'འམ' },
};
const FINAL_FORMS = {
  statement: new Set(['གོ', 'ངོ', 'དོ', 'ནོ', 'བོ', 'མོ', 'རོ', 'ལོ', 'སོ', 'ཝོ', 'འོ', 'ཏོ']),
  question: new Set(['གམ', 'ངམ', 'དམ', 'ནམ', 'བམ', 'མམ', 'རམ', 'ལམ', 'སམ', 'འམ', 'ཏམ']),
};
const FINAL_NAMES = { statement: 'sentence-final particle', question: 'question particle' };

// Auxiliary verbs after which གི/ཀྱི is the imperfective marker, not a genitive ("འགྲོ་གི་ཡོད").
const AUX = new Set(['ཡོད', 'རེད', 'ཡིན', 'མེད', 'འདུག', 'མིན', 'ཡོདཔ', 'མ', 'མི']); // གི་མ་རེད, གི་མི་འདུག

/**
 * Words that look like a particle but are not. Kept deliberately small: a lexicon (see the segmenter
 * research) would replace this list. (kind, previous syllable, the token, next syllable, at sentence end)
 */
function isLexicalException(kind, prev, tok, nextSyl, atEnd) {
  if (kind === 'genitive' && tok === 'ཡི' && typeof nextSyl === 'string' && nextSyl.startsWith('གེ')) return true; // ཡི་གེ letter
  if (kind === 'ergative' && atEnd) return true; // བྱེད་པ་གྱིས། imperative
  if (kind === 'ladon') {
    if (tok === 'ཏུ' && prev === 'ཤིན') return true; // ཤིན་ཏུ very
    if (tok === 'སུ' && ['ཡིན', 'ཡོད', 'རེད', 'ཡང', 'ཀྱང', 'ཞིག', 'གིས', 'གྱིས', 'ཀྱིས', 'ལ', 'ལའང', 'ལས', 'ཡོང', 'འདུག', 'མ', 'མི', 'ཆ'].includes(nextSyl)) return true; // སུ who
    if (tok === 'དུ' && ['བ', 'མ', 'མའི'].includes(nextSyl)) return true; // དུ་བ smoke, དུ་མ many
  }
  if (kind === 'concessive' && prev === 'འོན') return true; // འོན་ཀྱང however
  if (kind === 'concessive' && tok === 'ཡང' && ['བསྐྱར', 'ན', 'ཡང', 'དག', 'སྤེལ'].includes(nextSyl)) return true;
  if (kind === 'connective' && (tok === 'ཤིང' || tok === 'ཞིང')) {
    if (['ཁ', 'ཏོག', 'པ', 'ཁང', 'ལས', 'ཚལ', 'སྡོང', 'རྟ', 'ཁམས', 'མཁན', 'གཞི'].includes(nextSyl)) return true; // ཞིང་ཁ field, ཤིང་ཏོག fruit ...
    if (['ལྗོན', 'ལྕུག', 'ཤིང'].includes(prev)) return true; // ལྗོན་ཤིང tree
  }
  return false;
}

/** Correct form of a particle after a syllable of final class c. */
function correctParticle(kind, c) {
  const P = PARTICLES[kind];
  if (vowelLike(c)) {
    if (P.joined) return { form: P.joined, joined: true };
    return { form: P.vowelForm, joined: false };
  }
  const f = P.pick(c);
  return f ? { form: f, joined: false } : null;
}

let LEXICON = null; // Map word -> frequency (the segmenter dictionary); optional
export function setLexicon(map) { LEXICON = map; }
const inWord = (prev, tok, nextSyl) => !!LEXICON && (LEXICON.has(prev + '་' + tok) || (nextSyl != null && LEXICON.has(tok + '་' + nextSyl)));

/**
 * Find particle-agreement mistakes by rule. Returns [{start,end,found,suggest,kind,subtype,anchor,cls}]
 * with offsets into `text`.
 */
export function detectParticleErrors(text) {
  const toks = tokenize(text);
  const issues = [];
  for (let i = 0; i < toks.length; i++) {
    const tk = toks[i];
    if (tk.kind !== 'syl') continue;
    const prevTsheg = toks[i - 1], prevSyl = toks[i - 2];
    if (!(prevTsheg?.kind === 'tsheg' && prevSyl?.kind === 'syl')) continue;
    const next = toks[i + 1], next2 = toks[i + 2];
    const cls = finalClass(prevSyl.t);
    if (!cls) continue;

    const nextSyl = next?.kind === 'tsheg' && next2?.kind === 'syl' ? next2.t : null;
    for (const [kind, P] of Object.entries(PARTICLES)) {
      if (!P.forms.includes(tk.t)) continue;
      const want = correctParticle(kind, cls);
      if (!want) continue;
      if (isLexicalException(kind, prevSyl.t, tk.t, nextSyl, !next || next.kind === 'shad' || next.kind === 'space')) break;
      if (inWord(prevSyl.t, tk.t, nextSyl)) break;
      if (want.joined) {
        const accepted = (kind === 'genitive' && (tk.t === 'ཡི' || AUX.has(nextSyl))) || (kind === 'ergative' && tk.t === 'ཡིས') || (kind === 'ladon' && tk.t === 'རུ');
        if (accepted) break;
        issues.push({ start: prevTsheg.s, end: tk.e, found: prevTsheg.t + tk.t, suggest: want.form, joinedTo: prevSyl.t, kind, subtype: `${kind}_allomorph`, anchor: prevSyl, cls });
      } else if (tk.t !== want.form) {
        if (kind === 'concessive' && vowelLike(cls) && tk.t === 'འང') break;
        issues.push({ start: tk.s, end: tk.e, found: tk.t, suggest: want.form, kind, subtype: `${kind}_allomorph`, anchor: prevSyl, cls, risky: kind === 'connective' && tk.t !== 'ཅིང' });
      }
      break;
    }
    const sentenceEnd = !next || next.kind === 'shad' || next.kind === 'space' || (next.kind === 'tsheg' && (next2?.kind === 'shad' || !next2));
    if (sentenceEnd) {
      for (const k of ['statement', 'question']) {
        if (!FINAL_FORMS[k].has(tk.t)) continue;
        const want = FINAL[k][cls];
        if (want && tk.t !== want && !(vowelLike(cls) && (tk.t === 'འོ' || tk.t === 'ཝོ' || tk.t === 'འམ'))) {
          issues.push({ start: tk.s, end: tk.e, found: tk.t, suggest: want, kind: k, subtype: 'final_particle', anchor: prevSyl, cls, risky: ['མོ', 'བོ', 'བམ', 'མམ'].includes(tk.t) || ['མོ', 'བོ', 'བམ', 'མམ'].includes(want) });
        }
      }
    }
  }
  return issues;
}

export function explainParticle(issue) {
  const cls = vowelLike(issue.cls) ? 'a syllable ending in a vowel (or འ)' : `a final ${issue.cls}`;
  if (issue.subtype === 'final_particle') {
    return `After ${cls} the ${FINAL_NAMES[issue.kind]} is ${issue.suggest}, not ${issue.found.replace(/་/g, '')}.`;
  }
  const P = PARTICLES[issue.kind];
  const where = vowelLike(issue.cls) && P.joined ? ` joined to the syllable (${issue.joinedTo}${issue.suggest})` : '';
  const wrong = issue.found.replace(/་/g, '');
  return `After ${cls} the ${P.name} is ${issue.suggest}${where}, not ${wrong}.`;
}

// ============================================================================================
// Rule fixes: what can be repaired without a model (used as a safety net on the model's output)
// ============================================================================================
/** Apply the particle-agreement rules and the shad/tsheg rules. Returns {text, applied}. */
export function applyRuleFixes(text, { particles = true, shad = true, endShad = false } = {}) {
  let out = text;
  const applied = [];
  if (particles) {
    const issues = detectParticleErrors(out).filter((i) => !i.risky).sort((a, b) => b.start - a.start);
    for (const i of issues) { out = out.slice(0, i.start) + i.suggest + out.slice(i.end); applied.push(i.subtype); }
  }
  if (shad) {
    // a tsheg before a shad is wrong, except after a final ང
    out = out.replace(/([^་s])་།/g, (m, p1) => { if (p1 === 'ང') return m; applied.push('shad_tsheg'); return p1 + '།'; });
    // ...and a shad right after ང needs its tsheg
    out = out.replace(/ང།/g, () => { applied.push('shad_tsheg'); return 'ང་།'; });
  }
  if (endShad && /[ཀ-ྼ]$/.test(out.trimEnd())) {
    const t = out.trimEnd();
    out = t + (t.endsWith('ང') ? '་།' : '།') + out.slice(t.length);
    applied.push('shad_tsheg');
  }
  return { text: out, applied };
}
