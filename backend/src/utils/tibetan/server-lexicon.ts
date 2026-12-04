/**
 * Server only: lets the spelling rules (ORTH-20) rank their suggestions with the segmenter's dictionary.
 *
 * The rules bundle for the apps does not include this file (the dictionary is 600 KB). There ORTH-20 ranks by
 * syllable frequency alone; on the server, a suggestion that makes a dictionary word with the syllable before
 * or after it comes first. Measured on the Nanhai dev split (2026-12-04): right suggestion first for 47% of
 * injected typos without, 68% with.
 *
 * The pair set is built on the first lookup, which only happens when a text has a syllable that no dictionary
 * knows; most checks never load it.
 */
import { getDefaultModel, segment, wordKey } from './segmenter';
import { setPairLookup } from './rules/syllable-lexicon';
import { setWordChecker, WORD_SPELLING } from './rules/word-spelling';

let pairs: Set<string> | null = null;

function loadPairs(): Set<string> {
  if (pairs) return pairs;
  const out = new Set<string>();
  for (const w of getDefaultModel().cost.keys()) {
    const p = w.split('་');
    for (let i = 0; i + 1 < p.length; i++) out.add(`${p[i]}་${p[i + 1]}`);
  }
  pairs = out;
  return out;
}

export function enableDictionaryPairs(): void {
  setPairLookup((a, b) => loadPairs().has(`${a}་${b}`));
}

// ── ORTH-21: the word check ─────────────────────────────────────────────────────────────────────────────────

/** Cost of a guessed word (not in the dictionary), per syllable: between a rare word and an unknown syllable. */
const GUESS_COST_PER_SYLLABLE = 8;

const syllableCount = (t: string): number => t.split('་').filter((x) => /[ཀ-ྼ]/.test(x)).length || 1;

function scoreText(text: string, focusStart: number, focusEnd: number): { cost: number; clean: boolean } {
  const model = getDefaultModel();
  let cost = 0;
  let clean = true;
  for (const t of segment(text, { splitAffixes: true })) {
    const touches = t.start < focusEnd && focusStart < t.end;
    if (t.kind === 'unknown') { cost += model.unknownCost * syllableCount(t.text); if (touches) clean = false; continue; }
    if (t.kind !== 'word' && t.kind !== 'particle') continue;
    const key = wordKey(t.text);
    const c = model.cost.get(key) ?? model.affixCost.get(key);
    if (c === undefined) { cost += GUESS_COST_PER_SYLLABLE * syllableCount(t.text); if (touches) clean = false; continue; }
    cost += c;
  }
  return { cost, clean };
}

function unreadable(text: string, guessed: boolean): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const t of segment(text)) if (t.kind === 'unknown' || (guessed && t.kind === 'word' && !t.known)) out.push([t.start, t.end]);
  return out;
}

export function enableWordCheck(tune?: Partial<typeof WORD_SPELLING>): void {
  if (tune) Object.assign(WORD_SPELLING, tune);
  setWordChecker({ unreadable, score: scoreText });
}
