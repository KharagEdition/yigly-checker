/**
 * Builds what every rule reads: the syllables of a text, their clause, and the protected spans.
 */
import { tokenize, type Token } from '../syllables';
import type { RuleContext, Syl } from './types';

const OPEN_QUOTES = '«“"‘༼';
const CLOSE_QUOTES = '»”"’༽';
/** Marks found only in Sanskrit transliteration and mantras: anusvara, visarga, long vowels, reversed letters, halanta. */
// eslint-disable-next-line no-misleading-character-class -- Tibetan vowel signs and subjoined letters are listed one code point at a time on purpose
const SANSKRIT_MARKS = /[ཱཾཿྂ-྄ཊ-ཎཥྚ-ྞྵ]/;

/** Spans inside quotation marks (the quoted speaker's words are not the writer's to correct). */
function quotedSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  let open = -1;
  let closer = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (open < 0) {
      const k = OPEN_QUOTES.indexOf(ch);
      if (k >= 0) { open = i; closer = CLOSE_QUOTES[k]; }
    } else if (ch === closer) {
      spans.push([open, i + 1]);
      open = -1;
    }
  }
  return spans;
}

export function buildContext(text: string): RuleContext {
  const toks: Token[] = tokenize(text);
  const quotes = quotedSpans(text);
  const syls: Syl[] = [];
  let clause = 0;
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k];
    if (tk.kind === 'shad' || (tk.kind === 'space' && /[\r\n]/.test(tk.t))) { clause++; continue; }
    if (tk.kind !== 'syl') continue;
    const nx = toks[k + 1];
    const sep: Syl['sep'] = !nx ? 'end' : nx.kind === 'tsheg' ? 'tsheg' : nx.kind === 'shad' ? 'shad' : nx.kind === 'space' ? 'space' : 'other';
    const guarded = quotes.some(([a, b]) => tk.s >= a && tk.e <= b) || SANSKRIT_MARKS.test(tk.t);
    syls.push({ t: tk.t, s: tk.s, e: tk.e, i: syls.length, sep, clause, clauseEnd: false, guarded });
  }
  // a tsheg straight before a shad ("ཡོད་།", "སོང་།") still ends the clause
  syls.forEach((sy, i) => {
    const nx = syls[i + 1];
    sy.clauseEnd = !nx || nx.clause !== sy.clause;
  });

  const linked = (a: Syl, b: Syl): boolean => a.clause === b.clause && a.sep === 'tsheg' && b.i === a.i + 1;
  const ctx: RuleContext = {
    text,
    syls,
    join: (i, j) => syls.slice(i, j + 1).map((x) => x.t).join('་'),
    wordAt: (i, w) => {
      const parts = w.split('་');
      for (let k = 0; k < parts.length; k++) {
        const sy = syls[i + k];
        if (!sy || sy.t !== parts[k]) return false;
        if (k > 0 && !linked(syls[i + k - 1], sy)) return false;
      }
      return true;
    },
    next: (i, n = 1) => {
      for (let k = 0; k < n; k++) if (!syls[i + k + 1] || !linked(syls[i + k], syls[i + k + 1])) return null;
      return syls[i + n] ?? null;
    },
    prev: (i, n = 1) => {
      for (let k = 0; k < n; k++) if (!syls[i - k - 1] || !linked(syls[i - k - 1], syls[i - k])) return null;
      return syls[i - n] ?? null;
    },
  };
  return ctx;
}
