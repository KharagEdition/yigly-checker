import { z } from 'zod';
import { languageField } from '../../utils/language-names';

export const translationSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'text is required')
    .max(3000, 'text must not exceed 3000 characters'),
  sourceLang: languageField({ allowAuto: true }).default('auto'),
  targetLang: languageField({ allowAuto: false }),
});

export type TranslationDto = z.infer<typeof translationSchema>;
