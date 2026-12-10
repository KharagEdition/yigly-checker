/**
 * Word counting for plan limits.
 *
 * Users see and pay in words, not AI tokens. Rules:
 *   - Non-Tibetan text: one word per whitespace-separated run that contains a letter or digit.
 *   - Tibetan text: one word per syllable (split on tsheg ་, shad ། and spaces), counted
 *     TIBETAN_WORD_WEIGHT times, because Tibetan costs the AI about that much more per syllable.
 */

/** How many words one Tibetan syllable counts as. */
export const TIBETAN_WORD_WEIGHT = 3;

const TIBETAN_RUN = /[ༀ-࿿]+/g;
/** Tibetan punctuation and separators that end a syllable (tsheg, shad, double shad, etc.). */
const TIBETAN_BREAK = /[་-༔༴༺-༽\s]+/;
/** A Tibetan letter, vowel sign or digit — a syllable must contain one. */
const TIBETAN_LETTER = /[༠-༳ཀ-ྼ]/;
const OTHER_WORD = /[\p{L}\p{N}]/u;

export interface WordCount {
  /** Words charged: other words + Tibetan syllables × weight. */
  billable: number;
  /** Non-Tibetan words. */
  words: number;
  /** Tibetan syllables (before weighting). */
  tibetanSyllables: number;
}

export function countWords(text: string): WordCount {
  if (!text) return { billable: 0, words: 0, tibetanSyllables: 0 };

  let tibetanSyllables = 0;
  for (const run of text.match(TIBETAN_RUN) ?? []) {
    for (const piece of run.split(TIBETAN_BREAK)) {
      if (TIBETAN_LETTER.test(piece)) tibetanSyllables++;
    }
  }

  const words = text
    .replace(TIBETAN_RUN, ' ')
    .split(/\s+/)
    .filter((w) => OTHER_WORD.test(w)).length;

  return { billable: words + tibetanSyllables * TIBETAN_WORD_WEIGHT, words, tibetanSyllables };
}

export function billableWords(text: string): number {
  return countWords(text).billable;
}

/**
 * Units for the new plans' allowance (docs/billing/PAYMENTS-PLAN.md §8.2): 1 non-Tibetan word = 1,
 * 1 Tibetan syllable = TIBETAN_WORD_WEIGHT (3) × `tibetanWeight` (a server setting, domain/allowance.ts).
 */
export function countUnits(text: string, tibetanWeight: number): number {
  const c = countWords(text);
  return c.words + c.tibetanSyllables * TIBETAN_WORD_WEIGHT * tibetanWeight;
}
