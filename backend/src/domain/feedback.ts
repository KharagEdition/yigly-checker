/**
 * User feedback on an AI result (thumbs up / down, what went wrong, a comment) or on the
 * app in general. One record holds everything a reviewer needs on one row: the text the
 * user gave, the text the model returned, which model and provider answered, the
 * languages, and the user's verdict.
 *
 * Text is stored only when the user reported a problem and their profile allows it (not under
 * 18, analytics consent on), and only for FEEDBACK_TEXT_RETENTION_DAYS. See feedback.router.ts.
 */

/** Days the text of a feedback record is kept; the verdict is kept until the account is deleted. */
export const FEEDBACK_TEXT_RETENTION_DAYS = 180;

/** The fields of a feedback record that can hold the user's text; the retention job nulls them. */
export const FEEDBACK_TEXT_FIELDS = [
  'inputText',
  'outputText',
  'comment',
  'suggestion',
  'expectedText',
  'suggestions',
  'documentTitle',
] as const;

/** What the feedback is about. `general` = the app, not one result. */
export const FEEDBACK_FEATURES = [
  'grammar',
  'tone',
  'translation',
  'humanize',
  'content',
  'reply',
  'assist',
  'keyboard',
  'general',
] as const;
export type FeedbackFeature = (typeof FEEDBACK_FEATURES)[number];

export const FEEDBACK_RATINGS = ['up', 'down'] as const;
export type FeedbackRating = (typeof FEEDBACK_RATINGS)[number];

/** Checkbox reasons offered after a thumbs down (or on the "Report a problem" form). */
export const FEEDBACK_ISSUES = [
  'wrong_correction', // flagged something that was right, or "fixed" it wrongly
  'missed_error', // left a mistake in
  'wrong_translation',
  'changed_meaning',
  'unnatural', // grammatical but not how people write
  'bad_tibetan', // spelling, grammar particles or script problems in Tibetan output
  'wrong_language', // answered in the wrong language
  'too_slow',
  'offensive',
  'app_bug', // something in the app did not work
  'other',
] as const;
export type FeedbackIssue = (typeof FEEDBACK_ISSUES)[number];

/** Review workflow, set by admins. */
export const FEEDBACK_STATUSES = ['new', 'reviewed', 'fixed', 'wont_fix'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

/** What happened to a suggestion before the user reported. */
export const SUGGESTION_STATUSES = ['pending', 'accepted', 'dismissed'] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];

export interface ReportedSuggestion {
  original: string | null;
  replacement: string | null;
  type: string | null;
  status: SuggestionStatus | null;
}

export interface FeedbackDoc {
  id: string;
  createdAt: string;
  /** Empty for signed-out visitors (website free tools). */
  uid: string | null;
  anonId: string | null;
  platform: 'web' | 'android' | 'ios';
  appVersion: string | null;
  screen: string | null;

  feature: FeedbackFeature;
  /** X-Request-ID of the AI response this is about; joins to the `api_request` event. */
  requestId: string | null;
  rating: FeedbackRating | null;
  issues: FeedbackIssue[];
  comment: string | null;

  /** What the user sent to the model, and what came back (as the user saw it). */
  inputText: string | null;
  outputText: string | null;
  /** For feedback on one grammar suggestion. */
  suggestion: { original: string | null; replacement: string | null; type: string | null } | null;
  /** What the user says the result should have been. */
  expectedText: string | null;
  /** Every suggestion of the check being reported, with what the user did with it. */
  suggestions: ReportedSuggestion[] | null;
  /** The document the text belongs to (editor and apps), so a report can be traced back. */
  documentId: string | null;
  documentTitle: string | null;

  /** From the server's record of the request when it has one; otherwise as the app reported it. */
  model: string | null;
  provider: string | null;
  language: string | null;
  sourceLanguage: string | null;
  targetLanguage: string | null;
  tone: string | null;
  voice: string | null;

  status: FeedbackStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  /** When the text fields are stripped (ISO); null when no text was kept. Older records lack it. */
  textExpiresAt?: string | null;
}
