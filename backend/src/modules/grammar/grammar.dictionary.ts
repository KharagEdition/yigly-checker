/**
 * The personal dictionary in the server's checks (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.3):
 * which of the words a request sent count. The filter (filterAnswer) runs on every answer in
 * grammar-v2.service.ts keepDictionaryWords. The words are not sent to the model and are not part of
 * the cache key (owner decision 2026-11-27: no extra prompt tokens, and every user shares the cached
 * answer for a text); the filter alone keeps them.
 *
 * The words are user data: they are never logged and never stored by the check.
 */

import { findWords, validateWord } from '../../utils/basic-check/dictionary';

/**
 * The entries of `raw` that count for `text`: valid (validateWord, in their normal form), occurring in
 * `text`, each once, sorted. Invalid entries and words not in the text are dropped silently, so the
 * filter looks only at the words that matter for this text.
 */
export function dictionaryWords(text: string, raw: readonly string[] | undefined): string[] {
  if (!raw?.length) return [];
  const valid = new Set<string>();
  for (const entry of raw) {
    const check = validateWord(entry);
    if (check.ok) valid.add(check.word);
  }
  if (!valid.size) return [];
  const found = new Set(findWords(text, [...valid]).map((m) => m.word));
  return [...found].sort();
}
