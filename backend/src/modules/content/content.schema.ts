import { z } from 'zod';

const SUPPORTED_STYLES = ['formal', 'simple', 'standard', 'academic', 'creative'] as const;

export const contentGenerateSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1, 'prompt is required')
    .max(1000, 'prompt must not exceed 1000 characters'),
  language: z.string().default('auto'),
  style: z.enum(SUPPORTED_STYLES).default('standard'),
  maxLength: z.number().int().min(50).max(3000).default(800),
});

export type ContentGenerateDto = z.infer<typeof contentGenerateSchema>;
