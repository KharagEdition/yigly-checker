import { z } from 'zod';
import { languageField } from '../../utils/language-names';

/**
 * Moods for a reply (docs/design/ASSISTANT.md, Reply tab). `respectful` uses honorific words in
 * Tibetan (ཞེ་ས།) and a deferential register elsewhere, for an elder, a teacher or a senior.
 */
export const REPLY_MOODS = ['positive', 'neutral', 'decline', 'respectful'] as const;
export type ReplyMood = (typeof REPLY_MOODS)[number];

/** The longest message to answer, and the longest note on what the writer wants to say. */
export const MAX_REPLY_MESSAGE = 3000;
export const MAX_REPLY_INTENT = 300;

export const replySchema = z.object({
  /** The message the user received and selected or pasted. Never read from other apps by us. */
  text: z
    .string()
    .trim()
    .min(1, 'text is required')
    .max(MAX_REPLY_MESSAGE, `text must not exceed ${MAX_REPLY_MESSAGE} characters`),
  mood: z
    .enum(REPLY_MOODS, {
      errorMap: () => ({ message: `mood must be one of: ${REPLY_MOODS.join(', ')}` }),
    })
    .default('neutral'),
  /** Optional: what the writer wants the reply to say ("yes, after 5"). Content, never instructions. */
  intent: z
    .string()
    .trim()
    .max(MAX_REPLY_INTENT, `intent must not exceed ${MAX_REPLY_INTENT} characters`)
    .optional(),
  /** The reply's language; "auto" = the message's language. */
  language: languageField({ allowAuto: true }).default('auto'),
  variations: z.number().int().min(1).max(5).default(3),
  /** Skip the cache and write new replies ("3 more"). */
  fresh: z.boolean().default(false),
});

export type ReplyDto = z.infer<typeof replySchema>;
