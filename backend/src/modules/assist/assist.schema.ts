import { z } from 'zod';
import { languageField } from '../../utils/language-names';
import { HONORIFIC_DIRECTIONS } from './honorific.prompt';

/**
 * The ✨ panel's More tab (docs/design/ASSISTANT.md, A2): one prompt per action.
 *   summary  — a long message in a few short lines
 *   continue — the next sentence(s), never the text itself
 *   explain  — a word or sentence explained simply, in the reader's language
 *   honorific — Tibetan plain <-> respectful (ཞེ་ས།); switched off until reviewed (AI_HONORIFIC_ENABLED)
 */
export const ASSIST_ACTIONS = ['summary', 'continue', 'explain', 'honorific'] as const;
export type AssistAction = (typeof ASSIST_ACTIONS)[number];

/** Actions that answer with up to `variations` options; the others always answer with one. */
export const MULTI_RESULT_ACTIONS: readonly AssistAction[] = ['continue'];

export const assistActionParam = z.object({
  action: z.enum(ASSIST_ACTIONS, {
    errorMap: () => ({ message: `action must be one of: ${ASSIST_ACTIONS.join(', ')}` }),
  }),
});

export const assistSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'text is required')
    .max(3000, 'text must not exceed 3000 characters'),
  /** The text's language; "auto" = detected. */
  language: languageField({ allowAuto: true }).default('auto'),
  /** Continue only: how many next sentences to offer (others always get one). */
  variations: z.number().int().min(1).max(3).default(3),
  /** Skip deduplication and write new results ("3 more"). */
  fresh: z.boolean().default(false),
  /** Explain only: the language of the explanation; "auto" = the text's language. Apps send the UI language. */
  explainIn: languageField({ allowAuto: true }).default('auto'),
  /** Honorific only: plain -> respectful, or back. */
  direction: z.enum(HONORIFIC_DIRECTIONS).default('to_honorific'),
});

export type AssistDto = z.infer<typeof assistSchema>;
