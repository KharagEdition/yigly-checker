import { z } from 'zod';
import { PLATFORMS } from '../../analytics/event-names';
import { MAX_LANGUAGE_LENGTH } from '../../utils/language-names';
import { FEEDBACK_FEATURES, FEEDBACK_ISSUES, FEEDBACK_RATINGS, FEEDBACK_STATUSES, SUGGESTION_STATUSES } from '../../domain/feedback';

const shortText = (max: number) => z.string().trim().min(1).max(max);

/**
 * Stored-size caps (security audit 2026-11-04, BE-7). The apps clip to the larger `accept` sizes
 * before sending, so those still validate; the server keeps the first `keep` characters, which is
 * plenty for a reviewer.
 */
export const FEEDBACK_TEXT_KEEP = 5_000;
export const FEEDBACK_SUGGESTIONS_KEEP = 50;
const SUGGESTION_TEXT_KEEP = 200;

/** Cut to `keep` UTF-16 units without leaving half a surrogate pair at the end. */
function clip(s: string, keep: number): string {
  if (s.length <= keep) return s;
  const cut = s.slice(0, keep);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}
const clippedText = (accept: number, keep: number) => z.string().max(accept).transform((s) => clip(s, keep));

export const feedbackSchema = z
  .object({
    feature: z.enum(FEEDBACK_FEATURES),
    /** The X-Request-ID response header of the AI result this is about. */
    requestId: shortText(64).optional(),
    rating: z.enum(FEEDBACK_RATINGS).optional(),
    issues: z.array(z.enum(FEEDBACK_ISSUES)).max(FEEDBACK_ISSUES.length).optional(),
    comment: shortText(2000).optional(),

    inputText: clippedText(10_000, FEEDBACK_TEXT_KEEP).optional(),
    outputText: clippedText(20_000, FEEDBACK_TEXT_KEEP).optional(),
    suggestion: z
      .object({
        original: clippedText(500, SUGGESTION_TEXT_KEEP).optional(),
        replacement: clippedText(500, SUGGESTION_TEXT_KEEP).optional(),
        type: z.string().max(40).optional(),
      })
      .strict()
      .optional(),
    /** What the user says the result should have been. */
    expectedText: clippedText(20_000, FEEDBACK_TEXT_KEEP).optional(),
    /** The whole check being reported: each suggestion and what the user did with it. */
    suggestions: z
      .array(
        z
          .object({
            original: clippedText(500, SUGGESTION_TEXT_KEEP).optional(),
            replacement: clippedText(500, SUGGESTION_TEXT_KEEP).optional(),
            type: z.string().max(40).optional(),
            status: z.enum(SUGGESTION_STATUSES).optional(),
          })
          .strict(),
      )
      .max(200)
      .transform((list) => list.slice(0, FEEDBACK_SUGGESTIONS_KEEP))
      .optional(),
    documentId: shortText(64).optional(),
    documentTitle: z.string().trim().max(200).optional(),

    /** As the app saw them in the response; the server's own record wins when it has one. */
    model: shortText(80).optional(),
    provider: shortText(40).optional(),
    /** Same cap as every language field: the longest supported value is 21 characters. */
    language: shortText(MAX_LANGUAGE_LENGTH).optional(),
    sourceLanguage: shortText(MAX_LANGUAGE_LENGTH).optional(),
    targetLanguage: shortText(MAX_LANGUAGE_LENGTH).optional(),
    tone: shortText(40).optional(),
    voice: shortText(40).optional(),

    platform: z.enum(PLATFORMS).exclude(['server']),
    anonId: shortText(64).optional(),
    appVersion: shortText(30).optional(),
    screen: shortText(60).optional(),
  })
  .strict()
  .refine((f) => f.rating || f.comment || (f.issues && f.issues.length > 0), {
    message: 'Send a rating, at least one issue, or a comment.',
  });

export type FeedbackDto = z.infer<typeof feedbackSchema>;

export const feedbackReviewSchema = z
  .object({
    status: z.enum(FEEDBACK_STATUSES),
    note: z.string().trim().max(2000).optional(),
  })
  .strict();
