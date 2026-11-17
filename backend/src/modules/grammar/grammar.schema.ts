import { z } from 'zod';
import { languageField } from '../../utils/language-names';

/**
 * The text is NOT trimmed here: the response's `original` and every offset refer to exactly the
 * text the client sent (audit API-1). The service trims a copy for the model (utils/sent-text.ts).
 * The limits are on the trimmed length, as before.
 */
export function sentTextField(maxChars: number, tooLong: string) {
  return z
    .string()
    // Bounds the work done before the trimmed check: whitespace padding can't be unlimited.
    .max(maxChars * 4, tooLong)
    .refine((s) => s.trim().length >= 1, 'text is required')
    .refine((s) => s.trim().length <= maxChars, tooLong);
}

export const grammarCheckSchema = z.object({
  text: sentTextField(5000, 'text must not exceed 5000 characters'),
  language: languageField({ allowAuto: true }).default('auto'),
});

export type GrammarCheckDto = z.infer<typeof grammarCheckSchema>;
