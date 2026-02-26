import { z } from 'zod';

export const translationSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'text is required')
    .max(3000, 'text must not exceed 3000 characters'),
  sourceLang: z.string().default('auto'),
  targetLang: z.string().min(2, 'targetLang is required'),
});

export type TranslationDto = z.infer<typeof translationSchema>;
