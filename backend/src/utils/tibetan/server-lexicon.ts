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
import { getDefaultModel } from './segmenter';
import { setPairLookup } from './rules/syllable-lexicon';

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
