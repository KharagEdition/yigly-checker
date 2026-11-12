import { z } from 'zod';
import { languageField } from '../../utils/language-names';

/** Free-try requests are short: enough to see the tool work, cheap to serve. */
export const TRY_MAX_CHARS = 300;

const text = z
  .string()
  .trim()
  .min(1, 'text is required')
  .max(TRY_MAX_CHARS, `free try is limited to ${TRY_MAX_CHARS} characters — sign in for longer text`);

export const tryGrammarSchema = z.object({
  text,
  language: languageField({ allowAuto: true }).default('auto'),
});

export const tryTranslateSchema = z.object({
  text,
  sourceLang: languageField({ allowAuto: true }).default('auto'),
  targetLang: languageField({ allowAuto: false }),
});

/** The tones the public tool pages use (honorific converter, paraphraser). */
export const TRY_TONES = ['formal', 'standard', 'simple'] as const;

export const tryToneSchema = z.object({
  text,
  tone: z.enum(TRY_TONES).default('formal'),
});

export type TryGrammarDto = z.infer<typeof tryGrammarSchema>;
export type TryTranslateDto = z.infer<typeof tryTranslateSchema>;
export type TryToneDto = z.infer<typeof tryToneSchema>;
