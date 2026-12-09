import { z } from 'zod';
import { languageField } from '../../utils/language-names';

export const SUPPORTED_TONES = ['formal', 'simple', 'standard', 'friendly', 'longer', 'shorter', 'academic', 'funny'] as const;

export const toneAdjustSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'text is required')
    .max(3000, 'text must not exceed 3000 characters'),
  tone: z.enum(SUPPORTED_TONES, {
    errorMap: () => ({ message: `tone must be one of: ${SUPPORTED_TONES.join(', ')}` }),
  }),
  language: languageField({ allowAuto: true }).default('auto'),
  variations: z.number().int().min(1).max(5).default(3),
  /** Skip the cache and write new versions ("3 more" in the apps). */
  fresh: z.boolean().default(false),
});

/** `fresh` is optional for internal callers (e.g. the free try). */
export type ToneAdjustDto = Omit<z.infer<typeof toneAdjustSchema>, 'fresh'> & { fresh?: boolean };
