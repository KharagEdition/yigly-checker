import { z } from 'zod';

export const grammarCheckSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'text is required')
    .max(5000, 'text must not exceed 5000 characters'),
  language: z.string().default('auto'),
});

export type GrammarCheckDto = z.infer<typeof grammarCheckSchema>;
