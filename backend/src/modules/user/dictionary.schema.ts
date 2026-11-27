import { z } from 'zod';

/** Most words one sync call may add, and most it may remove (plan §3.5). */
export const DICTIONARY_OPS_MAX = 100;
/** Raw length cap per item; validateWord applies the real word limits (40 / 64 characters). */
export const DICTIONARY_RAW_WORD_MAX = 200;

const wordList = z.array(z.string().max(DICTIONARY_RAW_WORD_MAX)).max(DICTIONARY_OPS_MAX).optional();

/** POST /v1/user/dictionary: words to add and to remove, at least one. Unknown fields are rejected. */
export const updateDictionarySchema = z
  .object({ add: wordList, remove: wordList })
  .strict()
  .refine((b) => (b.add?.length ?? 0) + (b.remove?.length ?? 0) > 0, {
    message: 'Send at least one word to add or remove.',
  });

export type UpdateDictionaryDto = z.infer<typeof updateDictionarySchema>;
