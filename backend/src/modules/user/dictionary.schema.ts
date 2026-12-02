import { z } from 'zod';

/** Most words one sync call may add, and most it may remove (plan §3.5). */
export const DICTIONARY_OPS_MAX = 100;
/** Raw length cap per item; validateWord applies the real word limits (40 / 64 characters). */
export const DICTIONARY_RAW_WORD_MAX = 200;

const wordList = z.array(z.string().max(DICTIONARY_RAW_WORD_MAX)).max(DICTIONARY_OPS_MAX).optional();

/** The list version a device has: the answer then holds only what changed since (when the server still knows). */
const since = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/**
 * POST /v1/user/dictionary: words to add and to remove, at least one, and optionally the version the
 * device has (`since`). Unknown fields are rejected.
 */
export const updateDictionarySchema = z
  .object({ add: wordList, remove: wordList, since: since.optional() })
  .strict()
  .refine((b) => (b.add?.length ?? 0) + (b.remove?.length ?? 0) > 0, {
    message: 'Send at least one word to add or remove.',
  });

export type UpdateDictionaryDto = z.infer<typeof updateDictionarySchema>;

/** GET /v1/user/dictionary?since=N: the version the device has (digits only). Other parameters are ignored. */
export const getDictionaryQuerySchema = z.object({
  since: z.string().regex(/^\d{1,15}$/).transform(Number).optional(),
});
