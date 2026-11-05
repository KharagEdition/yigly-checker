// ============================================
// Feedback on AI results and "Report a problem" (POST /v1/feedback).
// Same on web, Android and iOS: docs/design/FEEDBACK-AND-TRACKING.md, Part 1.
// ============================================

import { API_BASE_URL } from "./config";
import { getAccessToken } from "./auth";
import { APP_VERSION, getAnonId, getScreen } from "./analytics";
import type { FeedbackFeature, FeedbackIssue, FeedbackRequest, ReportedSuggestion } from "./api-types";

const MAX_INPUT = 10_000;
const MAX_OUTPUT = 20_000;
export const MAX_COMMENT = 2000;

/** The issue chips offered for each feature, in the order shown (table 1.3). */
export const ISSUES_BY_FEATURE: Record<FeedbackFeature, FeedbackIssue[]> = {
  grammar: ["wrong_correction", "missed_error", "changed_meaning", "bad_tibetan", "too_slow", "other"],
  tone: ["changed_meaning", "unnatural", "bad_tibetan", "wrong_language", "too_slow", "offensive", "other"],
  humanize: ["changed_meaning", "unnatural", "bad_tibetan", "wrong_language", "too_slow", "offensive", "other"],
  translation: ["wrong_translation", "changed_meaning", "unnatural", "bad_tibetan", "wrong_language", "too_slow", "offensive", "other"],
  content: ["unnatural", "bad_tibetan", "wrong_language", "too_slow", "offensive", "other"],
  keyboard: ["too_slow", "app_bug", "other"],
  general: ["too_slow", "app_bug", "other"],
};

/** Everything about one AI result that feedback on it needs (kept beside the result). */
export interface FeedbackTarget {
  feature: FeedbackFeature;
  requestId?: string;
  model?: string;
  provider?: string;
  inputText?: string;
  outputText?: string;
  language?: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  tone?: string;
  voice?: string;
  /** The document the text belongs to (the editor). */
  documentId?: string;
  documentTitle?: string;
  /** Full report on a check: every suggestion and what the user did with it. */
  suggestions?: ReportedSuggestion[];
}

/** Thrown when the server refuses (422 / 429) or can't be reached; the form stays open. */
export class FeedbackError extends Error {
  constructor(public readonly status: number) {
    super("Feedback not sent");
  }
}

type Body = Omit<FeedbackRequest, "platform" | "anonId" | "appVersion">;

function clip(text: string | undefined, max: number): string | undefined {
  if (text === undefined) return undefined;
  return text.length > max ? text.slice(0, max) : text;
}

/** Send one feedback record. Signed-out is allowed (the website's free tools). */
export async function sendFeedback(body: Body): Promise<string | null> {
  const payload: FeedbackRequest = {
    ...body,
    comment: body.comment?.trim() ? body.comment.trim().slice(0, MAX_COMMENT) : undefined,
    issues: body.issues?.length ? body.issues : undefined,
    inputText: clip(body.inputText || undefined, MAX_INPUT),
    outputText: clip(body.outputText || undefined, MAX_OUTPUT),
    expectedText: clip(body.expectedText?.trim() || undefined, MAX_OUTPUT),
    suggestions: body.suggestions?.length
      ? body.suggestions.slice(0, 200).map((s) => ({
          original: s.original?.slice(0, 500),
          replacement: s.replacement?.slice(0, 500),
          type: s.type?.slice(0, 40),
          status: s.status,
        }))
      : undefined,
    documentId: body.documentId?.slice(0, 64),
    documentTitle: body.documentTitle?.trim().slice(0, 200) || undefined,
    screen: (body.screen ?? getScreen())?.slice(0, 60),
    platform: "web",
    anonId: getAnonId(),
    appVersion: APP_VERSION,
  };
  // Drop empty optional strings: the server rejects "" for most fields.
  for (const k of Object.keys(payload) as (keyof FeedbackRequest)[]) {
    if (payload[k] === undefined || payload[k] === "") delete payload[k];
  }
  const token = getAccessToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/v1/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new FeedbackError(0);
  }
  if (!res.ok) throw new FeedbackError(res.status);
  const json = await res.json().catch(() => null);
  return json?.data?.id ?? null;
}

/** The parts of a profile that decide whether a rating may carry the user's text. */
type TextConsentProfile = { ageGroup?: string; consent?: { research?: boolean } } | null;

/**
 * Whether a bare rating (👍, or a 👎 whose form was closed) may include the text. Only for a
 * signed-in adult who turned on "Research on Tibetan writing"; null = signed out or not loaded.
 * The backend applies the same rule (DATA-2).
 */
export function ratingMayIncludeText(profile: TextConsentProfile): boolean {
  return !!profile && profile.ageGroup !== "under_18" && profile.consent?.research === true;
}

/** The fields for a bare rating: the target without the user's text unless the profile allows it. */
export function ratingFields(t: FeedbackTarget, profile: TextConsentProfile): Body {
  const fields = targetFields(t);
  if (ratingMayIncludeText(profile)) return fields;
  // The document title and the suggestions are the user's words too.
  return { ...fields, inputText: undefined, outputText: undefined, documentTitle: undefined, suggestions: undefined };
}

/** The fields of a target that go into the request. */
export function targetFields(t: FeedbackTarget): Body {
  return {
    feature: t.feature,
    requestId: t.requestId,
    model: t.model,
    provider: t.provider,
    inputText: t.inputText,
    outputText: t.outputText,
    language: t.language,
    sourceLanguage: t.sourceLanguage,
    targetLanguage: t.targetLanguage,
    tone: t.tone,
    voice: t.voice,
    documentId: t.documentId,
    documentTitle: t.documentTitle,
    suggestions: t.suggestions,
  };
}
