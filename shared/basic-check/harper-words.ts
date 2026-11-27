// The user's personal dictionary in Harper's word list (plan docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.3).
//
// Harper's spelling lints are off today (BASIC_KINDS), so what keeps a dictionary word from being
// changed is basicCheck's filter (withDictionary). This matters once Spelling is turned on: Harper must
// then know the user's words as it knows the Himalayan list.
//
// harper.js 3.2 can add words (importWords) and clear every added word (clearWords), but cannot remove
// one word. So a removal clears the added words and imports the Himalayan list and the user's words
// again (about 5,600 words; well under a second, and only when the list loses a word).

import { validateWord } from "./dictionary";
import { himalayanWords } from "./words";

/** The part of harper.js's LocalLinter / WorkerLinter this needs. */
export interface HarperWordList {
  importWords(words: string[]): Promise<void>;
  clearWords(): Promise<void>;
}

/**
 * The words to give Harper for these dictionary entries: the English ones only (Harper never reads
 * Tibetan), each with its possessive, because Harper does not accept "Samye's" just because "Samye"
 * is known (as himalayanWords does). Invalid entries are skipped.
 */
export function harperWordsFor(entries: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of entries) {
    const check = validateWord(raw);
    if (!check.ok || check.script !== "latin") continue;
    out.add(check.word);
    out.add(`${check.word}'s`);
    out.add(`${check.word}’s`);
  }
  return [...out];
}

/**
 * Brings `harper`'s added words from the dictionary `previous` to `words`. Call it after the linter's
 * setup (the Himalayan list already imported) with `previous` = [] for the first list, then on every
 * change with the list it had. Added words only: one importWords. A word removed: clearWords, then the
 * Himalayan list and all of `words` again (harper.js has no way to remove one word).
 */
export async function importDictionaryWords(harper: HarperWordList, words: readonly string[], previous: readonly string[] = []): Promise<void> {
  const now = new Set(harperWordsFor(words));
  const before = new Set(harperWordsFor(previous));
  if ([...before].some((w) => !now.has(w))) {
    await harper.clearWords();
    await harper.importWords([...himalayanWords(), ...now]);
    return;
  }
  const added = [...now].filter((w) => !before.has(w));
  if (added.length) await harper.importWords(added);
}
