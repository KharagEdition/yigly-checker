import { z } from 'zod';
import { languageField } from '../../utils/language-names';

export const grammarCheckSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'text is required')
    .max(5000, 'text must not exceed 5000 characters'),
  language: languageField({ allowAuto: true }).default('auto'),
});

export type GrammarCheckDto = z.infer<typeof grammarCheckSchema>;
