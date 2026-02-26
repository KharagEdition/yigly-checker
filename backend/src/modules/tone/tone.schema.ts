import { z } from 'zod';

const SUPPORTED_TONES = ['formal', 'simple', 'standard', 'longer', 'shorter', 'academic', 'funny'] as const;

export const toneAdjustSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'text is required')
    .max(3000, 'text must not exceed 3000 characters'),
  tone: z.enum(SUPPORTED_TONES, {
    errorMap: () => ({ message: `tone must be one of: ${SUPPORTED_TONES.join(', ')}` }),
  }),
  language: z.string().default('auto'),
  variations: z.number().int().min(1).max(5).default(3),
});

export type ToneAdjustDto = z.infer<typeof toneAdjustSchema>;
