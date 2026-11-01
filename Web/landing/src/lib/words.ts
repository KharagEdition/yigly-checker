// ============================================
// Words — the unit users see and pay in.
// Same rule as the backend (backend/src/utils/word-count.ts):
// other languages count words; each Tibetan syllable counts as 3 words.
// ============================================

export const TIBETAN_WORD_WEIGHT = 3;

const TIBETAN_RUN = /[ༀ-࿿]+/g;
const TIBETAN_BREAK = /[་-༔༴༺-༽\s]+/;
const TIBETAN_LETTER = /[༠-༳ཀ-ྼ]/;
const OTHER_WORD = /[\p{L}\p{N}]/u;
export const TIBETAN_CHAR = /[ༀ-࿿]/;

export interface WordCount {
  /** Words charged: other words + Tibetan syllables × 3. */
  billable: number;
  /** Non-Tibetan words. */
  words: number;
  tibetanSyllables: number;
}

export function countWords(text: string): WordCount {
  if (!text) return { billable: 0, words: 0, tibetanSyllables: 0 };
  let tibetanSyllables = 0;
  for (const run of text.match(TIBETAN_RUN) ?? []) {
    for (const piece of run.split(TIBETAN_BREAK)) if (TIBETAN_LETTER.test(piece)) tibetanSyllables++;
  }
  const words = text
    .replace(TIBETAN_RUN, " ")
    .split(/\s+/)
    .filter((w) => OTHER_WORD.test(w)).length;
  return { billable: words + tibetanSyllables * TIBETAN_WORD_WEIGHT, words, tibetanSyllables };
}

/** "1,250" */
export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

/** What a user sees for a text's length: "120 words" or "40 syllables". */
export function describeLength(text: string): string {
  const c = countWords(text);
  const parts: string[] = [];
  if (c.words || !c.tibetanSyllables) parts.push(`${formatNumber(c.words)} ${c.words === 1 ? "word" : "words"}`);
  if (c.tibetanSyllables) parts.push(`${formatNumber(c.tibetanSyllables)} ${c.tibetanSyllables === 1 ? "syllable" : "syllables"}`);
  return parts.join(" · ");
}
