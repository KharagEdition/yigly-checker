/**
 * ORTH-21 (server only): a typo that gives a real syllable but no real word (བཀྲ་ཤེས for བཀྲ་ཤིས).
 *
 * ORTH-07 and ORTH-20 look at one syllable. Here the words around it decide: the segmenter (on the server,
 * set with setWordChecker) finds the stretch it cannot read as dictionary words; if changing ONE syllable there
 * by one key press makes the whole stretch dictionary words and much more likely, that is a card. Never a change.
 *
 * The apps' rules bundle has no segmenter dictionary, so the rule says nothing there.
 */
import { looksForeign } from './orthography';
import { isStandardSyllable } from './syllable-structure';
import { attestedClass, isKnownPair, oneEditAway } from './syllable-lexicon';
import type { RuleContext, RuleFinding, Syl, TibetanRule } from './types';

export interface WordChecker {
  /** Spans [start, end) of `text` that are not dictionary words: unknown syllables and guessed words. */
  unreadable(text: string, guessed: boolean): Array<[number, number]>;
  /**
   * How unlikely `text` is as a sequence of words (lower is better), and whether the words that touch
   * text[focusStart, focusEnd) are all dictionary words.
   */
  score(text: string, focusStart: number, focusEnd: number): { cost: number; clean: boolean };
}

let checker: WordChecker | null = null;
export function setWordChecker(c: WordChecker | null): void {
  checker = c;
}

/**
 * Tuned on the dev split of the spelling injection test (2026-12-04), letter typos that make a non-word:
 *   only unknown syllables, gain 6: right card 25.7% → 29.8%, false alarms +0.10 per 1,000 words (chosen);
 *   also guessed words, gain 6, class ≤ 6: right card 36.6%, false alarms +0.84 per 1,000 words (too noisy);
 *   guessed words with gain 10–18 find no more than unknown syllables alone.
 */
export const WORD_SPELLING = {
  /** The candidate must make the stretch cheaper by at least this much (in −ln probability). */
  minGain: 6,
  /** A syllable more common than this is not touched: a typo rarely gives a very common syllable, a particle never needs this rule. */
  maxTypedClass: 15,
  /** Also look inside guessed words (a run the segmenter joined but no list has), not only unknown syllables. */
  guessed: false,
};
/** Only a candidate syllable at least this common is tried. */
const MIN_CLASS = 2;
/** Look at most this many unreadable stretches per text (long texts must stay fast). */
const MAX_SPOTS = 40;

const TSHEG = '་';

/** The tsheg-linked syllables around `sy` in its clause, up to `n` each way. */
function windowOf(ctx: RuleContext, sy: Syl, n: number): Syl[] {
  const out: Syl[] = [sy];
  for (let k = 1; k <= n; k++) { const p = ctx.prev(sy.i, k); if (!p) break; out.unshift(p); }
  for (let k = 1; k <= n; k++) { const x = ctx.next(sy.i, k); if (!x) break; out.push(x); }
  return out;
}

/** The window as text, with one syllable swapped, and where that syllable stands in it. */
function join(syls: Syl[], target: Syl, swap?: string): { text: string; at: number; end: number } {
  let text = '';
  let at = 0;
  let end = 0;
  syls.forEach((x, k) => {
    if (k) text += TSHEG;
    if (x.i === target.i) { at = text.length; text += swap ?? x.t; end = text.length; } else text += x.t;
  });
  return { text, at, end };
}

const wordSpelling: TibetanRule = {
  id: 'ORTH-21',
  group: 'orth',
  detect: (ctx) => {
    if (!checker) return [];
    const out: RuleFinding[] = [];
    const spots = checker.unreadable(ctx.text, WORD_SPELLING.guessed).slice(0, MAX_SPOTS);
    const done = new Set<number>();
    for (const [a, b] of spots) {
      const inside = ctx.syls.filter((s) => s.s < b && a < s.e);
      if (!inside.length || inside.some((s) => s.guarded)) continue;
      let best: { sy: Syl; options: Array<[string, number]> } | null = null;
      for (const sy of inside) {
        if (done.has(sy.i) || attestedClass(sy.t) > WORD_SPELLING.maxTypedClass) continue;
        const win = windowOf(ctx, sy, 2);
        // WHY: a mantra, Sanskrit or a transliterated name nearby (པདྨེ next to ཎི) is not a typo of a Tibetan word
        if (win.some((x) => x.guarded || looksForeign(x.t))) continue;
        const w0 = join(win, sy);
        const base = checker.score(w0.text, w0.at, w0.end);
        const options: Array<[string, number]> = [];
        for (const c of oneEditAway(sy.t)) {
          if (attestedClass(c) < MIN_CLASS) continue;
          const w1 = join(win, sy, c);
          const r = checker.score(w1.text, w1.at, w1.end);
          if (r.clean && base.cost - r.cost >= WORD_SPELLING.minGain) options.push([c, base.cost - r.cost]);
        }
        if (!options.length) continue;
        options.sort((x, y) => y[1] - x[1]);
        if (!best || options[0][1] > best.options[0][1]) best = { sy, options };
      }
      if (!best) continue;
      done.add(best.sy.i);
      const opts = best.options.slice(0, 3).map(([c]) => c);
      out.push({
        ruleId: 'ORTH-21', action: 'flag', start: best.sy.s, end: best.sy.e, replacement: opts[0], options: opts,
        type: 'spelling', subtype: 'spelling',
        explanation: `With ${best.sy.t} these syllables make no known word. Did you mean ${opts[0]}?`,
      });
    }
    return out;
  },
};

/**
 * ORTH-22 (server only): a typo inside a compound that leaves two short real words (དགེ་རྒལ for དགེ་རྒན,
 * བཀྲ་ཤེས for བཀྲ་ཤིས). The segmenter reads those as words, so ORTH-21 never looks there. Here a syllable that makes
 * no dictionary pair with either neighbour is tried: a one-key-press candidate that does make a pair, and makes
 * the stretch much more likely, is a card.
 */
/*
 * Tuned on the dev split of the spelling injection test (2026-12-04), letter typos that make a non-word, on top of
 * ORTH-20 + ORTH-21 (right card 37.4%, false alarms 4.01 per 1,000 words):
 *   gain 12, any class: 44.5%, +0.73 false alarms (too noisy)    gain 12, class ≤ 5: 42.5%, +0.18
 *   gain 14, class ≤ 8: 41.1%, +0.06 (chosen)                     gain 16+: ≤ 39.1%
 */
export const BROKEN_COMPOUND = {
  enabled: true,
  /** The candidate must make the stretch cheaper by at least this much (in −ln probability). */
  minGain: 14,
  /** A syllable more common than this is not touched (particles, very common words). */
  maxTypedClass: 8,
  /** Only a candidate at least this common is tried. */
  minCandidateClass: 2,
};
const JOINED_PARTICLE = /(?:འི|འོ|འམ|འང)$/;
/**
 * Do the two differ only by a final ས / ད / ར (བཀྲམས / བཀྲམ, སྟེངས / སྟེང, མོར / མོ)? That is tense or a joined
 * particle, a grammar choice the other rules handle, not a broken word.
 */
const suffixOnly = (a: string, b: string): boolean => {
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.length === short.length + 1 && long.startsWith(short) && 'སདར'.includes(long[long.length - 1]);
};
/** Look at most this many syllables per text. */
const MAX_COMPOUND_SPOTS = 400;

const brokenCompound: TibetanRule = {
  id: 'ORTH-22',
  group: 'orth',
  detect: (ctx) => {
    if (!checker || !BROKEN_COMPOUND.enabled) return [];
    const out: RuleFinding[] = [];
    let looked = 0;
    for (const sy of ctx.syls) {
      if (sy.guarded || !isStandardSyllable(sy.t)) continue;
      const prev = ctx.prev(sy.i);
      const next = ctx.next(sy.i);
      if (!prev && !next) continue;
      // already inside a dictionary word: nothing broken here
      if ((prev && isKnownPair(prev.t, sy.t)) || (next && isKnownPair(sy.t, next.t))) continue;
      // WHY: a joined particle (ནང་པའི, མཐའི) hides the stem from the pair lookup; it is not a broken compound
      if (JOINED_PARTICLE.test(sy.t)) continue;
      const cls = attestedClass(sy.t);
      if (cls < 0 || cls > BROKEN_COMPOUND.maxTypedClass) continue; // unknown syllables are ORTH-20 / ORTH-21's
      if (++looked > MAX_COMPOUND_SPOTS) break;
      const cands = [...oneEditAway(sy.t)].filter(
        (c) =>
          !suffixOnly(sy.t, c) &&
          ((prev && isKnownPair(prev.t, c)) || (next && isKnownPair(c, next.t))) &&
          attestedClass(c) >= BROKEN_COMPOUND.minCandidateClass,
      );
      if (!cands.length) continue;
      const win = windowOf(ctx, sy, 2);
      if (win.some((x) => x.guarded || looksForeign(x.t))) continue;
      const w0 = join(win, sy);
      const base = checker.score(w0.text, w0.at, w0.end);
      const options: Array<[string, number]> = [];
      for (const c of cands) {
        const w1 = join(win, sy, c);
        const r = checker.score(w1.text, w1.at, w1.end);
        if (r.clean && base.cost - r.cost >= BROKEN_COMPOUND.minGain) options.push([c, base.cost - r.cost]);
      }
      if (!options.length) continue;
      options.sort((x, y) => y[1] - x[1]);
      const opts = options.slice(0, 3).map(([c]) => c);
      out.push({
        ruleId: 'ORTH-22', action: 'flag', start: sy.s, end: sy.e, replacement: opts[0], options: opts,
        type: 'spelling', subtype: 'spelling',
        explanation: `${sy.t} makes no known word with the syllables next to it. Did you mean ${opts[0]}?`,
      });
    }
    return out;
  },
};

export const WORD_SPELLING_RULES: TibetanRule[] = [wordSpelling, brokenCompound];
