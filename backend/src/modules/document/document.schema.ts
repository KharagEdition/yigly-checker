import { z } from 'zod';

export const createDocumentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'title is required')
    .max(200, 'title must not exceed 200 characters'),
  content: z
    .string()
    .max(50000, 'content must not exceed 50,000 characters')
    .default(''),
});

export const updateDocumentSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    content: z.string().max(50000).optional(),
  })
  .refine((data) => data.title !== undefined || data.content !== undefined, {
    message: 'At least one field (title or content) must be provided',
  });

export const incrementCorrectionsSchema = z.object({
  count: z.number().int().min(1, 'count must be at least 1').default(1),
});

export type CreateDocumentDto = z.infer<typeof createDocumentSchema>;
export type UpdateDocumentDto = z.infer<typeof updateDocumentSchema>;
export type IncrementCorrectionsDto = z.infer<typeof incrementCorrectionsSchema>;
