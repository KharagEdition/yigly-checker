import { z } from 'zod';
import { languageField } from '../../utils/language-names';
import { isValidSelection } from '../../utils/selection-range';
import { GRAMMAR_MODES } from './grammar.prompt';

/**
 * The text is NOT trimmed here: the response's `original` and every offset refer to exactly the
 * text the client sent (audit API-1). The service trims a copy for the model (utils/sent-text.ts).
 * The limits are on the trimmed length, as before.
 */
export function sentTextField(maxChars: number, tooLong: string) {
  return z
    .string()
    // Bounds the work done before the trimmed check: whitespace padding can't be unlimited.
    .max(maxChars * 4, tooLong)
    .refine((s) => s.trim().length >= 1, 'text is required')
    .refine((s) => s.trim().length <= maxChars, tooLong);
}

export const grammarCheckSchema = z.object({
  text: sentTextField(5000, 'text must not exceed 5000 characters'),
  language: languageField({ allowAuto: true }).default('auto'),
  /**
   * `grammar` (default, every plan): fix errors only. `clarity` (Premium): fix errors and make the text
   * clearer; English only, other languages get the grammar check. The router refuses `clarity` for
   * non-Premium users before this schema runs (grammar.router.ts).
   */
  mode: z.enum(GRAMMAR_MODES).default('grammar'),
});

/**
 * `/check-v2` only: an optional selected range (selection assist, Premium). UTF-16 offsets into
 * `text` exactly as sent (not trimmed): integers with 0 <= start < end <= text.length, and at least
 * one character in the range that is not whitespace. The field is left out for a normal check;
 * `null` is not accepted. The router refuses any body that has the field for non-Premium users
 * BEFORE this schema runs (grammar.router.ts), so a malformed range never skips the gate.
 */
export const grammarCheckV2Schema = grammarCheckSchema
  .extend({
    selection: z
      .object({ start: z.number().int().min(0), end: z.number().int().min(1) })
      .strict()
      .optional(),
    /**
     * `true`: the client reads `fallback: 'rules'`, so when the AI is down it may get the rules-only
     * answer (200, `fallback: 'rules'`, words refunded) instead of the AI error. Left out or `false`:
     * the AI error, as before. Only clients that show a rules answer as such send it
     * (grammar-v2.controller.ts canFallBack).
     */
    allowRulesFallback: z.boolean().optional(),
  })
  .superRefine((body, ctx) => {
    if (body.selection === undefined) return;
    if (!isValidSelection(body.text, body.selection)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['selection'],
        message: 'selection must have 0 <= start < end <= text length (UTF-16 offsets into text)',
      });
      return;
    }
    if (body.text.slice(body.selection.start, body.selection.end).trim() === '') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['selection'], message: 'selection must contain text' });
    }
  });

export type GrammarCheckDto = z.infer<typeof grammarCheckSchema>;
export type GrammarCheckV2Dto = z.infer<typeof grammarCheckV2Schema>;
