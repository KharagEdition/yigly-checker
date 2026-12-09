// ============================================
// API Types for YiglyChecker Backend
// Types matching actual backend API contracts
// ============================================

// --------------------------------------------
// Auth Types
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
  expiresIn: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface RefreshTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

// --------------------------------------------
// Grammar Types
// --------------------------------------------

export interface GrammarCheckRequest {
  text: string;
  language?: string; // default: "auto"
  /**
   * Selection assist (Premium): answer only for this part of `text`, as UTF-16 offsets into it.
   * Leave it out for a normal check (docs/engineering/SELECTION-ASSIST.md §3).
   */
  selection?: { start: number; end: number };
  /**
   * Opt-in (whole-text checks only, never with `selection`): when the AI is down the server may answer
   * with its rules only, marked `fallback: "rules"`. Left out, the server returns the error.
   */
  allowRulesFallback?: boolean;
  /**
   * Words of the user's personal dictionary that occur in `text` (wordsInText, at most 200): the AI
   * keeps them as written and the server drops any suggestion that changes them. Left out when none.
   */
  dictionary?: string[];
}

/**
 * GET/POST /v1/user/dictionary: the account's personal dictionary. Either the whole list
 * (`full: true`, `words`) or, when the request gave `since` and the server still has the changes, only
 * what changed since that version (`full: false`, `changes`). An older server sends `{ words, version }`
 * only: `words` present means the whole list, and no `limit` means keep the one already known.
 */
export interface DictionaryList {
  full?: boolean;
  /** The whole list (full answers). */
  words?: string[];
  /** What changed since the request's `since` (incremental answers): removes, then adds. */
  changes?: { add: string[]; remove: string[] };
  version: number;
  /** How many words the account's list has (may be over `limit` after the plan went down). */
  count?: number;
  /** The most words this account's plan allows (free 100, starter 5,000, premium 50,000). */
  limit?: number;
  /** POST only: words the server refused, and why (same codes as validateWord, or list_full). */
  rejected?: { word: string; problem: string }[];
}

export interface Correction {
  error_type: "spelling" | "grammar" | "punctuation" | "honorific" | "word_choice";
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
  error_type: Correction["error_type"];
  original: string;
  /** Replacements for the span, best first; empty = advice only. */
  options: string[];
  start_index: number;
  end_index: number;
  explanation: string;
}

/** v2 analyze response — superset of v1 (same corrections + engine + summary). */
export interface GrammarCheckResponse {
  original: string;
  corrected: string;
  isCorrect: boolean;
  language: string;
  honorificRegister?: string;
  corrections: Correction[];
  correctionGroups?: unknown[];
  suggestions: string[];
  /** Tibetan only: possible issues found by rules (shown in the "clarity" style). */
  possibleIssues?: PossibleIssue[];
  meta?: AiMeta;
  /** Which backend engine produced the result (v2 only). */
  engine?: "languagetool" | "llm+diff" | "rules";
  /** The AI was down: this is the rules-only answer (nothing charged). Shown like the instant check. */
  fallback?: "rules";
  /**
   * Set with `fallback: "rules"` when the rules answered because Premium's fair-use limit is reached
   * (not because the AI is down): AI is back at `resetAt`.
   */
  fairUse?: { limited: boolean; windowHours: number; resetAt: string | null; message?: string };
  /** Correction counts by error type (v2 only). */
  summary?: {
    total: number;
    byType: Record<Correction["error_type"], number>;
  };  /** A ranged check: the range actually used (the selection grown to whole words) and its corrected text. */
  selection?: { start: number; end: number; original: string; corrected: string };
}

// --------------------------------------------
// Tone Types
// --------------------------------------------

export type ToneType = "formal" | "simple" | "standard" | "friendly" | "longer" | "shorter" | "academic" | "funny";

export interface ToneAdjustRequest {
  text: string;
  tone: ToneType;
  language?: string;
  variations?: number;
  /** Skip the server's cache and write new versions ("3 more"). */
  fresh?: boolean;
}

// --------------------------------------------
// Humanize Types (Premium)
// --------------------------------------------

export type HumanizeVoice = "natural" | "scholar" | "storyteller" | "concise" | "custom";

export interface HumanizeRequest {
  text: string;
  voice: HumanizeVoice;
  /** Required for the custom voice: 50–1500 characters of the user's own writing. */
  voiceSample?: string;
  language?: string;
}

export interface HumanizeResponse {
  original: string;
  humanized: string;
  voice: HumanizeVoice;
  language: string;
  meta?: AiMeta;
}

export interface ToneAdjustResponse {
  original_text: string;
  tone: string;
  language: string;
  variations: string[];
  meta?: AiMeta;
}

// --------------------------------------------
// Translation Types
// --------------------------------------------

export interface TranslateRequest {
  text: string;
  sourceLang?: string; // default: "auto"
  targetLang: string;
}

/** Backend POST /v1/translation/translate → data. */
export interface TranslateResponse {
  original: string;
  translated: string;
  sourceLang: string;
  targetLang: string;
  notes?: string | null;
  meta?: AiMeta;
}

// --------------------------------------------
// Content Generation Types
// --------------------------------------------

export type ContentStyle = "formal" | "simple" | "standard" | "academic" | "creative";

export interface ContentGenerateRequest {
  prompt: string;
  language?: string;
  style?: ContentStyle;
  maxLength?: number;
}

/** The full text, after the stream from POST /v1/content/generate has finished. */
export interface ContentGenerateResponse {
  text: string;
  /** From the stream's `done` event. */
  meta?: AiMeta;
}

// --------------------------------------------
// Quota Types
// --------------------------------------------

export type Plan = "free" | "starter" | "premium";

/** Word usage for the current period (backend GET /v1/user/quota → quota.words). */
export interface WordUsage {
  unit: "words";
  period: "day" | "month";
  used: number;
  /** null = unlimited */
  limit: number | null;
  /** null = unlimited */
  remaining: number | null;
  /** Characters per request; null = no plan cap. */
  maxChars: number | null;
  resetAt: string;
  isExceeded: boolean;
  usedToday?: number;
  tibetanSyllableWeight?: number;
  /** Free plan: the shared daily allowance for Rewrite, Translate and Write. */
  extras?: { used: number; limit: number; remaining: number; isExceeded: boolean };
  /** Plans with unlimited words (Premium): AI is paused (rules only) while `limited`, back at `resetAt`. */
  fairUse?: { limited: boolean; windowHours: number; resetAt: string | null };
}

// --------------------------------------------
// Documents
// --------------------------------------------

/** A saved document as listed (no formatted content). */
export interface DocumentSummary {
  id: string;
  title: string;
  /** Plain text. */
  content: string;
  preview: string;
  /** Epoch milliseconds. */
  lastEdited: number;
  corrections: number;
}

export interface SavedDocument extends DocumentSummary {
  /** The web editor's formatted version (serialized TipTap JSON), if saved from the web. */
  richContent?: string;
}

export interface DocumentInput {
  title?: string;
  content?: string;
  richContent?: string;
}

/**
 * The new plans' meters (GET /v1/user/quota `allowance`), present only while the server's
 * NEW_PLANS_ENABLED is on. Users see words, syllables and pages, never units.
 */
export interface Allowance {
  plan: Plan;
  /** true: one allowance for both languages ("or"); false: each language has its own ("and"). */
  shared: boolean;
  /** The fullest counter, 0–100. */
  usedPercent: number;
  left: { englishWords: number; tibetanSyllables: number; a4Pages: { english: number; tibetan: number } };
  /** Each meter, with what it is worth in English words / Tibetan syllables (never show `units`). */
  counters?: AllowanceCounter[];
}

/** One of the allowance's meters (backend domain/allowance.ts). */
export interface AllowanceCounter {
  id: string;
  language: "en" | "bo" | "all";
  period: "day" | "month";
  unit: "words" | "syllables" | "counted-words" | "units";
  used: number;
  limit: number;
  left: number;
  resetAt: string;
  approxLeft: { englishWords?: number; tibetanSyllables?: number; a4Pages: { english?: number; tibetan?: number } };
}

export interface QuotaResponse {
  plan?: Plan;
  unlimited?: boolean;
  words?: WordUsage;
  allowance?: Allowance;
  /** Legacy fields (servers before the switch to words). */
  tier: "free" | "paid";
  used: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  limits: {
    dailyTokens: number;
    maxRequestTokens: number;
  };
  remaining: {
    dailyTokens: number;
  };
  resetAt: string;
  isExceeded: boolean;
}

// --------------------------------------------
// User Types
// --------------------------------------------

export interface User {
  uid: string;
  email: string;
  name: string;
  picture: string;
  tier: "free" | "paid";
}

// --------------------------------------------
// Auth State
// --------------------------------------------

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  accessToken: string | null;
  refreshToken: string | null;
}

// --------------------------------------------
// Error Types
// --------------------------------------------

export interface ApiError {
  code: string;
  message: string;
  statusCode: number;
}

// --------------------------------------------
// Me and profile (shared with the Android and iOS apps; see docs/design/PROFILE.md)
// --------------------------------------------

export interface Me {
  uid: string;
  email: string;
  name: string;
  picture?: string | null;
  plan?: Plan;
  tier: "free" | "paid";
  unlimited: boolean;
  /** ISO time the account was created. */
  memberSince?: string | null;
}

export type RewriteStyle = "simple" | "formal" | "standard" | "friendly" | "shorter" | "longer" | "academic" | "funny";

export interface ProfilePreferences {
  interfaceLanguage?: "en" | "bo";
  rewriteStyle?: RewriteStyle;
  translateTo?: string;
  autoCheck?: boolean;
  voiceSample?: string;
}

export interface Profile {
  ageGroup?: string;
  gender?: string;
  country?: string;
  region?: string;
  occupation?: string;
  tibetanLevel?: string;
  writesFor?: string[];
  heardFrom?: string;
  preferences?: ProfilePreferences;
  consent?: { analytics: boolean; marketing: boolean; research: boolean };
}

/** Any subset of the profile; preferences and consent merge field by field on the server. */
export type ProfilePatch = Omit<Partial<Profile>, "preferences" | "consent"> & {
  preferences?: Partial<ProfilePreferences>;
  consent?: Partial<NonNullable<Profile["consent"]>>;
};

// --------------------------------------------
// AI results: request id and model (docs/design/FEEDBACK-AND-TRACKING.md)
// --------------------------------------------

/** `data.meta` of an AI response: which model answered. */
export interface AiMeta {
  model?: string;
  provider?: string;
  processingTimeMs?: number;
  /** The server answered from its cache: the model gave this same answer 3 times. */
  cached?: boolean;
  /** Fingerprint of the prompt, model and rules behind the answer (keys the browser's own copy). */
  cacheVersion?: string;
}

/** Kept with every AI result so feedback can point at it. */
export interface AiCall {
  /** The UUID sent as X-Request-ID (the server stores the model under it). */
  requestId: string;
  meta?: AiMeta;
  /** Served from this browser's own copy of a confirmed result: no request was sent, nothing charged. */
  fromDevice?: boolean;
}

// --------------------------------------------
// Feedback (POST /v1/feedback)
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

export interface ReportedSuggestion {
  original?: string;
  replacement?: string;
  type?: string;
  status?: SuggestionStatus;
}

export interface FeedbackRequest {
  feature: FeedbackFeature;
  requestId?: string;
  /** Omitted for "Report a problem". */
  rating?: FeedbackRating;
  issues?: FeedbackIssue[];
  comment?: string;
  /** What the user sent (≤ 10 000 chars). */
  inputText?: string;
  /** What the user saw (≤ 20 000 chars). */
  outputText?: string;
  /** Grammar, feedback on one suggestion only. */
  suggestion?: { original?: string; replacement?: string; type?: string };
  /** What the user says the result should have been (≤ 20 000 chars). */
  expectedText?: string;
  /** Full report on a check: every suggestion and what the user did with it. */
  suggestions?: ReportedSuggestion[];
  /** The document the text belongs to, so a report can be traced back. */
  documentId?: string;
  documentTitle?: string;
  model?: string;
  provider?: string;
  language?: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  tone?: string;
  voice?: string;
  platform: "web";
  anonId?: string;
  appVersion?: string;
  screen?: string;
}

// --------------------------------------------
// Events (POST /v1/events). Names: backend/src/analytics/event-names.ts (CLIENT_EVENTS).
// --------------------------------------------

export type ClientEventName =
  | "app_opened"
  | "screen_viewed"
  | "cta_clicked"
  | "signup_started"
  | "onboarding_age_selected"
  | "profile_updated"
  | "check_requested"
  | "suggestion_shown"
  | "suggestion_accepted"
  | "suggestion_rejected"
  | "tone_selected"
  | "humanize_voice_selected"
  | "translate_pair_selected"
  | "text_copied"
  | "document_created"
  | "document_opened"
  | "document_exported"
  | "ui_language_changed"
  | "writing_language_selected"
  | "paywall_viewed"
  | "plan_selected"
  | "purchase_started"
  | "purchase_failed"
  | "free_try_used"
  | "free_try_limit_hit"
  | "feedback_prompt_shown"
  | "feedback_opened"
  | "feedback_dismissed"
  | "sign_in_method_selected"
  | "error_shown";

/** Flat values only; never the user's text. */
export type EventProps = Record<string, string | number | boolean | null | undefined>;

export interface ClientEvent {
  event: ClientEventName;
  ts: string;
  eventId: string;
  screen?: string;
  props?: Record<string, string | number | boolean | null>;
}

export interface EventBatch {
  platform: "web";
  anonId: string;
  sessionId: string;
  appVersion: string;
  osVersion?: string;
  deviceModel?: string;
  locale?: string;
  events: ClientEvent[];
}
