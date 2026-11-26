/**
 * The personal dictionary in the server's checks (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.3):
 * which of the words a request sent count, the prompt line that asks the model to keep them, and the
 * cache key part. The filter that guarantees it (filterAnswer) runs on every answer in
 * grammar-v2.service.ts keepDictionaryWords; the prompt line is only a hint.
 *
 * The words are user data: they are never logged (only counts would be), and only a hash of them is
 * in the shared cache key.
 */

import crypto from 'crypto';
import { findWords, validateWord } from '../../utils/basic-check/dictionary';

/**
 * The entries of `raw` that count for `text`: valid (validateWord, in their normal form), occurring in
 * `text`, each once, sorted. Invalid entries and words not in the text are dropped silently, so the
 * prompt and the cache key depend only on the words that matter for this text, in any order.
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

/**
 * Put before the human message when there are words (never in the system prompt, whose prefix is kept
 * stable for the provider's prompt cache). `{dictionary}` is a template variable: the words are a value,
 * never part of the template, so a brace in them could not become a variable. Without words the prompt
 * is byte-for-byte what it was.
 */
export const DICTIONARY_HINT_TEMPLATE = `The writer's own names and terms, keep them exactly as written, they are not errors: {dictionary}\n\n`;

/** The value of `{dictionary}`: a quoted list. Entries hold only letters, digits and ' ’ . - (validateWord): no quote, space or brace. */
export function dictionaryPromptValue(words: readonly string[]): string {
  return words.map((w) => `"${w}"`).join(', ');
}

/**
 * The cache key part for these words (sorted, from dictionaryWords): a hash, never the words. It also
 * covers the hint's wording, so a changed hint never reuses an answer given under the old one.
 * Undefined without words, so the key of a request without words is what it was.
 */
export function dictionaryCacheParam(words: readonly string[]): string | undefined {
  if (!words.length) return undefined;
  // Entries have no whitespace (validateWord), so joining with a newline is unambiguous.
  return crypto.createHash('sha256').update([DICTIONARY_HINT_TEMPLATE, ...words].join('\n')).digest('hex').slice(0, 32);
}
