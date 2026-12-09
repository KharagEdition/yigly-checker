// Types of the backend endpoints the extension calls. Copied from Web/landing/src/lib/api-types.ts
// (only the endpoints below) and checked field by field against backend/src/modules/** on
// 2026-11-17. Fixed drift: the server sends no `expiresIn` (login, refresh) and no `original_text`
// (tone; it is `original`), and refresh returns only `accessToken`.

// --------------------------------------------
// Envelope and errors (backend/src/middleware/error.middleware.ts)
// --------------------------------------------

/** Every success: `{ success: true, data }`. */
export interface ApiSuccess<T> {
  success: true;
  data: T;
}

/** Every failure: `{ success: false, error: { code, message, statusCode, request_id, details? } }`. */
export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    statusCode: number;
    request_id?: string;
    /** For example `TEXT_TOO_LONG_FOR_PLAN`: `{ maxChars, length, plan }`. */
    details?: Record<string, unknown>;
  };
}

/** `details` of a `TEXT_TOO_LONG_FOR_PLAN` (413) error. */
export interface TextTooLongDetails {
  maxChars: number;
  length: number;
  plan: Plan;
}

// --------------------------------------------
// Auth: POST /v1/auth/login, POST /v1/auth/refresh
// --------------------------------------------

export interface LoginRequest {
  firebaseToken: string;
  fcmToken?: string;
  /** Name typed at email sign-up (the first token may not carry it). */
  name?: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    uid: string;
    email: string;
    name: string;
    picture: string;
  };
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

/** The refresh token is not rotated: only a new access token comes back. */
export interface RefreshTokenResponse {
  accessToken: string;
}

// --------------------------------------------
// Grammar: POST /v1/grammar/check-v2
// --------------------------------------------

export type ErrorType = "spelling" | "grammar" | "punctuation" | "honorific" | "word_choice";

export interface GrammarCheckRequest {
  /** Trimmed by the server; 1 to 5000 characters (and the plan's `maxChars`). */
  text: string;
  /** Default "auto". */
  language?: string;
  /**
   * Selection assist (Premium; any value of this field is gated: 403 PREMIUM_REQUIRED): only the
   * fixes inside this range are returned. UTF-16 offsets into `text` exactly as sent. Leave it out
   * for a normal check (`null` is refused). docs/engineering/SELECTION-ASSIST.md §3.
   */
  selection?: { start: number; end: number };
  /**
   * Opt-in (whole-text checks only, never with `selection`): when the AI is down the server may
   * answer with its rules only, marked `fallback: "rules"`. Clients that leave it out get the error.
   */
  allowRulesFallback?: boolean;
}

/** Offsets are UTF-16 units into `original` of the response (trimmed, NFC). */
export interface Correction {
  error_type: ErrorType;
  original: string;
  replacement: string;
  start_index: number;
  end_index: number;
  explanation: string;
  confidence: number;
  group_id?: string;
}

/** A place a Tibetan rule is unsure about: nothing was changed; the user picks an option or keeps the text. */
export interface PossibleIssue {
  rule_id: string;
  error_type: ErrorType;
  original: string;
  /** Replacements for the span, best first; empty = advice only. */
  options: string[];
  start_index: number;
  end_index: number;
  explanation: string;
}

export interface CorrectionGroup {
  group_id: string;
  pattern: string;
  instance_count: number;
  avg_confidence: number;
  correction_ids: string[];
}

/** `data.meta` of an AI response: which model answered. */
export interface AiMeta {
  model: string;
  provider: string;
  processingTimeMs: number;
  /** The server answered from its cache. */
  cached?: boolean;
  /** Fingerprint of the prompt, model and rules behind the answer. */
  cacheVersion?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface GrammarCheckResponse {
  /** The text the offsets refer to: the request's text, trimmed and NFC-normalised. */
  original: string;
  corrected: string;
  isCorrect: boolean;
  language: string;
  honorificRegister: string;
  corrections: Correction[];
  correctionGroups?: CorrectionGroup[];
  /** Tibetan only: possible issues found by rules. */
  possibleIssues?: PossibleIssue[];
  suggestions: string[];
  meta: AiMeta;
  engine: "languagetool" | "llm+diff" | "rules";
  /** The AI was down: this is the rules-only answer (nothing charged). Shown like the basic check. */
  fallback?: "rules";
  /**
   * With `fallback: "rules"` when the rules answered because Premium's fair-use limit is reached
   * (not because the AI is down): AI is back at `resetAt`.
   */
  fairUse?: { limited: boolean; windowHours: number; resetAt: string | null; message?: string };
  summary: {
    total: number;
    byType: Record<ErrorType, number>;
  };
  /**
   * Only on a ranged check: the range actually used (the requested one grown to whole words), as
   * offsets into `original`; `corrected` is that part with the returned fixes applied.
   */
  selection?: GrammarSelection;
}

export interface GrammarSelection {
  start: number;
  end: number;
  original: string;
  corrected: string;
}

// --------------------------------------------
// Tone: POST /v1/tone/adjust
// --------------------------------------------

export type ToneType = "formal" | "simple" | "standard" | "friendly" | "longer" | "shorter" | "academic" | "funny";

export interface ToneAdjustRequest {
  /** Trimmed by the server; 1 to 3000 characters. */
  text: string;
  tone: ToneType;
  language?: string;
  /** 1 to 5, default 3. */
  variations?: number;
  /** Skip the server's cache and write new versions ("3 more"). */
  fresh?: boolean;
}

export interface ToneAdjustResponse {
  original: string;
  tone: string;
  language: string;
  variations: string[];
  meta: AiMeta;
}

// --------------------------------------------
// Translation: POST /v1/translation/translate
// --------------------------------------------

export interface TranslateRequest {
  /** Trimmed by the server; 1 to 3000 characters. */
  text: string;
  /** Default "auto". */
  sourceLang?: string;
  targetLang: string;
}

export interface TranslateResponse {
  original: string;
  translated: string;
  sourceLang: string;
  targetLang: string;
  notes: string | null;
  meta: AiMeta;
}

// --------------------------------------------
// Humanize: POST /v1/humanize (Premium: 403 PREMIUM_REQUIRED otherwise)
// --------------------------------------------

/** `custom` needs `voiceSample`; the extension does not offer it. */
export type HumanizeVoice = "natural" | "scholar" | "storyteller" | "concise" | "custom";

export interface HumanizeRequest {
  /** Trimmed by the server; 1 to 3000 characters. */
  text: string;
  /** Default "natural". */
  voice?: HumanizeVoice;
  /** 50 to 1500 characters; required when voice is "custom". */
  voiceSample?: string;
  /** Default "auto". */
  language?: string;
}

export interface HumanizeResponse {
  original: string;
  humanized: string;
  voice: string;
  language: string;
  meta: AiMeta;
}

// --------------------------------------------
// User: GET /v1/user/quota, GET /v1/user/me
// --------------------------------------------

export type Plan = "free" | "starter" | "premium";
export type UserTier = "free" | "paid";
export type UserRole = "user" | "tester" | "support" | "admin" | "owner";

/** `quota.words`: word usage for the current period. */
export interface WordUsage {
  unit: "words";
  plan: Plan;
  period: "day" | "month";
  used: number;
  /** null = unlimited. */
  limit: number | null;
  /** null = unlimited. */
  remaining: number | null;
  /** Characters per request; null = no plan cap. */
  maxChars: number | null;
  resetAt: string;
  isExceeded: boolean;
  usedToday: number;
  /** Free plan: the shared allowance for Rewrite, Translate and Write. */
  extras?: { used: number; limit: number; remaining: number; isExceeded: boolean };
  tibetanSyllableWeight: number;
}

/** One counter of the new plans' allowance (`quota.allowance.counters`). */
export interface AllowanceCounter {
  id: string;
  language: "en" | "bo" | "all";
  period: "day" | "month";
  unit: string;
  used: number;
  limit: number;
  left: number;
  resetAt: string;
  approxLeft: number;
}

/**
 * `quota.allowance`: the new plans' meter. Sent only while the server's new-plans flag is on (never
 * for admins); absent means the words line stays as before. Users see words and syllables, never units.
 */
export interface Allowance {
  plan: Plan;
  /** True (Starter): one allowance serves both languages ("or"); false: separate ones ("and"). */
  shared: boolean;
  /** 0–100, from the fullest counter: the one bar. */
  usedPercent: number;
  left: { englishWords: number; tibetanSyllables: number; a4Pages: { english: number; tibetan: number } };
  counters: AllowanceCounter[];
}

export interface Quota {
  plan: Plan;
  unlimited: boolean;
  words: WordUsage;
  /** The new plans' meter; only while the server flag is on. */
  allowance?: Allowance;
  /** Legacy fields (apps from before words), same numbers under the old names. */
  tier: UserTier;
  used: { inputTokens: number; outputTokens: number; totalTokens: number };
  limits: { dailyTokens: number; maxRequestTokens: number };
  remaining: { dailyTokens: number };
  resetAt: string;
  isExceeded: boolean;
}

/** GET /v1/user/quota → data. */
export interface QuotaResponse {
  quota: Quota;
}

/** GET /v1/user/me → data. */
export interface Me {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  groupId: string | null;
  tier: UserTier;
  plan: Plan;
  unlimited: boolean;
  picture: string | null;
  /** ISO time the account was created. */
  memberSince: string | null;
  emailVerified: boolean;
  signInProvider: string | null;
  needsOnboarding: boolean;
}

// --------------------------------------------
// Feedback: POST /v1/feedback (backend/src/modules/feedback/feedback.schema.ts)
// --------------------------------------------

export type FeedbackFeature = "grammar" | "tone" | "translation" | "humanize" | "content" | "keyboard" | "general";
export type FeedbackRating = "up" | "down";
export type FeedbackIssue =
  | "wrong_correction"
  | "missed_error"
  | "wrong_translation"
  | "changed_meaning"
  | "unnatural"
  | "bad_tibetan"
  | "wrong_language"
  | "too_slow"
  | "offensive"
  | "app_bug"
  | "other";
export type SuggestionStatus = "pending" | "accepted" | "dismissed";
/** The server accepts these platforms only (no "extension" value exists yet). */
export type FeedbackPlatform = "web" | "android" | "ios";

export interface ReportedSuggestion {
  original?: string;
  replacement?: string;
  type?: string;
  status?: SuggestionStatus;
}

/** Strict on the server: unknown keys are refused. Needs a rating, an issue or a comment. */
export interface FeedbackRequest {
  feature: FeedbackFeature;
  requestId?: string;
  rating?: FeedbackRating;
  issues?: FeedbackIssue[];
  /** 1 to 2000 characters. */
  comment?: string;
  /** ≤ 10 000 characters. */
  inputText?: string;
  /** ≤ 20 000 characters. */
  outputText?: string;
  suggestion?: { original?: string; replacement?: string; type?: string };
  /** ≤ 20 000 characters. */
  expectedText?: string;
  /** ≤ 200 entries. */
  suggestions?: ReportedSuggestion[];
  documentId?: string;
  documentTitle?: string;
  model?: string;
  provider?: string;
  language?: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  tone?: string;
  voice?: string;
  platform: FeedbackPlatform;
  anonId?: string;
  appVersion?: string;
  screen?: string;
}

/** POST /v1/feedback → data (201). */
export interface FeedbackResponse {
  id: string;
  textStored: boolean;
}
