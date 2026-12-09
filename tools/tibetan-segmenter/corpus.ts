/**
 * Nanhai corpus loader (Esukhia, CC-BY-4.0). The corpus itself is NOT in this repo: pass its folder
 * (`.../Nanhai/CORPUS_TEXT_UTF8SIG`) to the scripts.
 *
 * Gold format: words separated by spaces, final tshegs removed, a fused particle marked with "-"
 * (རིག་པ-འི) or written as a token of its own (རིག་པ འི). We rebuild plain running text from it
 * (tsheg between words, particles fused back, no tsheg before a shad except after ང) and keep the
 * gold word spans as character offsets into that text.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface Span { s: number; e: number }
export interface GoldSentence {
  file: string;
  text: string;
  /** Gold words (Tibetan only), fused particle kept inside its host word. */
  words: Span[];
  /** Gold words with every fused particle as its own span. */
  wordsSplit: Span[];
  /** The gold form of each `wordsSplit` entry. Differs from the text only for མཐའི: host form མཐའ, text མཐ. */
  forms: string[];
}
export type Split = 'train' | 'dev' | 'test';

const isLetter = (c: number): boolean => (c >= 0x0f40 && c <= 0x0fbc) || c === 0x0f00;
const isTsheg = (c: number): boolean => c === 0x0f0b || c === 0x0f0c;
const SHAD = /^[།༎༏༐༑༔]+$/;
const AFFIX = /^(འི|འོ|འམ|འང|ར|ས)(?![ཀ-ྼ])/;

/** FNV-1a 32-bit of the file name: bucket 0 = test, 1 = dev, 2..9 = train. */
export function splitOf(fileName: string): Split {
  let h = 0x811c9dc5;
  for (let i = 0; i < fileName.length; i++) {
    h ^= fileName.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const b = h % 10;
  return b === 0 ? 'test' : b === 1 ? 'dev' : 'train';
}

/** Tibetan words inside [s,e): maximal runs of letters and tshegs, outer tshegs trimmed. */
export function tibetanSpans(text: string, s: number, e: number, out: Span[]): void {
  let i = s;
  while (i < e) {
    while (i < e && !isLetter(text.charCodeAt(i))) i++;
    if (i >= e) break;
    let j = i;
    let lastLetter = i;
    while (j < e && (isLetter(text.charCodeAt(j)) || isTsheg(text.charCodeAt(j)))) {
      if (isLetter(text.charCodeAt(j))) lastLetter = j;
      j++;
    }
    out.push({ s: i, e: lastLetter + 1 });
    i = j;
  }
}

const FUSED = new Set(['འི', 'འོ', 'འམ', 'འང', 'ར', 'ས']);

/** Last syllable of a word can carry a fused ར / ས as written: ends in a vowel sign or subjoined letter, or is one letter. */
function isOpen(word: string): boolean {
  const syl = word.slice(Math.max(word.lastIndexOf('་'), word.lastIndexOf('༌')) + 1);
  if (syl.length === 1) return true;
  const c = syl.charCodeAt(syl.length - 1);
  return (c >= 0x0f71 && c <= 0x0f84) || (c >= 0x0f8d && c <= 0x0fbc);
}
/** མཐའ དགའ བཀའ: the final འ is dropped when a particle is fused (མཐའི མཐར). */
function endsInSilentA(word: string): boolean {
  const syl = word.slice(Math.max(word.lastIndexOf('་'), word.lastIndexOf('༌')) + 1);
  return syl.length >= 2 && syl.endsWith('འ');
}

/**
 * One corpus file → sentences with the running text rebuilt and the gold word spans.
 *
 * A fused particle is written in two ways in the corpus: with a hyphen (ང-འི) or, in about four cases
 * out of ten, as a token of its own (ང འི). Both mean the text was ངའི, so both are fused back here.
 * A separate ར / ས is fused only where the spelling allows it (after an open syllable or a final འ).
 */
export function parseGoldFile(file: string, raw: string): GoldSentence[] {
  const toks = raw.replace(/\uFEFF/g, '').split(/\s+/).filter(Boolean);
  const out: GoldSentence[] = [];
  let text = '';
  let words: Span[] = [];
  let wordsSplit: Span[] = [];
  let forms: string[] = [];
  let prev = '';
  /** true when the last thing appended is a Tibetan word that ends where `text` ends */
  let canFuse = false;
  const flush = (): void => {
    if (words.length) out.push({ file, text, words, wordsSplit, forms });
    text = ''; words = []; wordsSplit = []; forms = []; prev = ''; canFuse = false;
  };
  /** Append a fused particle to the word that ends the text. */
  const fuse = (affix: string): void => {
    const w = words[words.length - 1];
    if (endsInSilentA(prev)) {
      text = text.slice(0, -1);
      prev = prev.slice(0, -1);
      wordsSplit[wordsSplit.length - 1].e--;
    }
    const at = text.length;
    text += affix;
    prev += affix;
    w.e = text.length;
    wordsSplit.push({ s: at, e: text.length });
    forms.push(affix);
  };
  for (const tk of toks) {
    if (SHAD.test(tk)) {
      if (!text) continue;
      if (prev && prev.endsWith('ང')) text += '་';
      text += tk;
      flush();
      continue;
    }
    if (canFuse && FUSED.has(tk) && (tk.length === 2 || isOpen(prev) || endsInSilentA(prev))) {
      fuse(tk);
      continue;
    }
    const pieces = tk.split('-');
    const first = pieces[0].charCodeAt(0);
    const last = prev.charCodeAt(prev.length - 1);
    if (prev) text += isLetter(last) && isLetter(first) ? '་' : isTsheg(last) || isTsheg(first) ? '' : ' ';
    const base = text.length;
    text += pieces[0];
    prev = pieces[0];
    const before = words.length;
    tibetanSpans(text, base, text.length, words);
    for (let w = before; w < words.length; w++) {
      wordsSplit.push({ s: words[w].s, e: words[w].e });
      forms.push(text.slice(words[w].s, words[w].e));
    }
    canFuse = words.length > before && words[words.length - 1].e === text.length;
    for (let p = 1; p < pieces.length; p++) {
      if (canFuse && AFFIX.test(pieces[p])) {
        const m = AFFIX.exec(pieces[p]) as RegExpExecArray;
        fuse(m[1]);
        const rest = pieces[p].slice(m[1].length);
        if (rest) {
          // something glued after the particle (འི་ལྗོངས, འི》): keep it as written
          const at = text.length;
          text += rest;
          prev += rest;
          const b2 = words.length;
          tibetanSpans(text, at, text.length, words);
          for (let w = b2; w < words.length; w++) {
            wordsSplit.push({ s: words[w].s, e: words[w].e });
            forms.push(text.slice(words[w].s, words[w].e));
          }
          canFuse = words.length > b2 && words[words.length - 1].e === text.length;
        }
      } else {
        const at = text.length;
        text += '-' + pieces[p];
        prev += '-' + pieces[p];
        const b2 = words.length;
        tibetanSpans(text, at, text.length, words);
        for (let w = b2; w < words.length; w++) {
          wordsSplit.push({ s: words[w].s, e: words[w].e });
          forms.push(text.slice(words[w].s, words[w].e));
        }
        canFuse = words.length > b2 && words[words.length - 1].e === text.length;
      }
    }
  }
  flush();
  return out;
}

export function loadSplit(dir: string, which: Split): GoldSentence[] {
  const out: GoldSentence[] = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.txt')).sort()) {
    if (splitOf(f) !== which) continue;
    for (const s of parseGoldFile(f, fs.readFileSync(path.join(dir, f), 'utf8'))) out.push(s);
  }
  return out;
}

export interface Score { tp: number; nGold: number; nPred: number; sentOk: number; sents: number }
export const newScore = (): Score => ({ tp: 0, nGold: 0, nPred: 0, sentOk: 0, sents: 0 });

/** Word-level scoring: a predicted word is right when the same span is a gold word. */
export function addScore(sc: Score, gold: Span[], pred: Span[]): boolean {
  const g = new Set(gold.map((x) => x.s * 100000 + x.e));
  let tp = 0;
  for (const p of pred) if (g.has(p.s * 100000 + p.e)) tp++;
  sc.tp += tp; sc.nGold += gold.length; sc.nPred += pred.length; sc.sents++;
  const ok = tp === gold.length && tp === pred.length;
  if (ok) sc.sentOk++;
  return ok;
}
export function prf(sc: Score): { p: number; r: number; f1: number; sent: number } {
  const p = sc.tp / (sc.nPred || 1);
  const r = sc.tp / (sc.nGold || 1);
  return { p, r, f1: (2 * p * r) / (p + r || 1), sent: sc.sentOk / (sc.sents || 1) };
}

/**
 * "Particles normalised" scoring. The corpus files were segmented by different people: some write
 * ནང་ལ / ཡིན་ན / བྱས་ནས as one word, most write two. To take that noise out, every span (gold and
 * predicted alike) is cut before a final syllable that is a case or clause particle.
 */
const FINAL_PARTICLES = new Set('གི ཀྱི གྱི ཡི གིས ཀྱིས གྱིས ཡིས སུ རུ ཏུ དུ ན ལ ནས ལས ཀྱང ཡང འང ནི དང ཏེ སྟེ དེ'.split(' ').slice(0, -1));
export function normaliseParticles(text: string, spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const sp of spans) {
    let e = sp.e;
    const tail: Span[] = [];
    for (;;) {
      let i = e - 1;
      while (i > sp.s && !isTsheg(text.charCodeAt(i))) i--;
      if (i <= sp.s) break;
      if (!FINAL_PARTICLES.has(text.slice(i + 1, e))) break;
      tail.push({ s: i + 1, e });
      e = i;
      while (e > sp.s && isTsheg(text.charCodeAt(e - 1))) e--;
    }
    out.push({ s: sp.s, e });
    for (let k = tail.length - 1; k >= 0; k--) out.push(tail[k]);
  }
  return out;
}
