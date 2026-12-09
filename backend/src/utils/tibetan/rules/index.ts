import type { TibetanRule } from './types';
import { LEGACY_RULES } from './legacy';
import { LATE_ORTH_RULES, ORTH_RULES } from './orthography';
import { PUNCT_RULES } from './punctuation';
import { CASE_RULES } from './case';
import { VERB_RULES } from './verbs';
import { ORDER_RULES } from './order';
import { HONORIFIC_RULES } from './honorifics';
import { NUMBER_RULES } from './numbers';
import { SENTENCE_RULES } from './sentence';
import { WORD_SPELLING_RULES } from './word-spelling';

/** Every rule, in priority order: when two findings overlap, the earlier rule wins. */
export const ALL_RULES: ReadonlyArray<TibetanRule> = [
  ...ORTH_RULES,
  ...PUNCT_RULES,
  ...LEGACY_RULES,
  ...NUMBER_RULES,
  ...CASE_RULES,
  ...VERB_RULES,
  ...HONORIFIC_RULES,
  ...ORDER_RULES,
  ...SENTENCE_RULES,
  ...LATE_ORTH_RULES,
  ...WORD_SPELLING_RULES,
];
