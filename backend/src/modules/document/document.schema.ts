import { z } from 'zod';

/**
 * A document id as Firestore generates it (20 characters) or as older clients made them.
 * Rejects '/', '.', '..' and anything that would turn `.doc(id)` into a deeper path, and
 * Firestore's reserved `__…__` ids.
 */
export const documentIdSchema = z.string().regex(/^(?!__.*__$)[A-Za-z0-9_-]{1,128}$/);

/** Formatted document from the web editor (TipTap JSON, serialized). `content` stays plain text for the apps. */
const richContent = z.string().max(400_000, 'richContent must not exceed 400,000 characters');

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
  richContent: richContent.optional(),
});

export const updateDocumentSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    content: z.string().max(50000).optional(),
    richContent: richContent.optional(),
  })
  .refine((data) => data.title !== undefined || data.content !== undefined || data.richContent !== undefined, {
    message: 'At least one field (title, content or richContent) must be provided',
  });

export const incrementCorrectionsSchema = z.object({
  count: z.number().int().min(1, 'count must be at least 1').default(1),
});

export type CreateDocumentDto = z.infer<typeof createDocumentSchema>;
export type UpdateDocumentDto = z.infer<typeof updateDocumentSchema>;
export type IncrementCorrectionsDto = z.infer<typeof incrementCorrectionsSchema>;
