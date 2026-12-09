import type { StoredTier } from '../domain/plans';
// ─── Auth ─────────────────────────────────────────────────────────────────────

export interface JwtPayload {
  uid: string;
  email: string;
  name: string;
  picture: string;
  iat?: number;
  exp?: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AuthUser {
  uid: string;
  email: string;
  name: string;
  picture: string;
}

// ─── Grammar ─────────────────────────────────────────────────────────────────

/** `clarity` appears only in a clarity-mode check (grammar `mode: "clarity"`, Premium, English). */
export type IssueType = 'spelling' | 'grammar' | 'punctuation' | 'honorific' | 'word_choice' | 'clarity';

export interface GrammarCorrection {
  error_type: IssueType;
  original: string;
  replacement: string;
  start_index: number;
  end_index: number;
  explanation: string;
  confidence: number;        // 0-1 confidence score
  group_id?: string;         // For grouping identical errors
}

/**
 * A possible issue found by a Tibetan rule: correct text can look the same, so nothing is changed.
 * The client shows it in the "clarity" style with the options; choosing one replaces the span.
 */
export interface PossibleIssue {
  /** Catalogue id of the rule, e.g. 'CASE-15'. */
  rule_id: string;
  error_type: IssueType;
  original: string;
  /** One to three replacements for the span, best first (may be empty: advice only). */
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

export interface GrammarCorrectionAi {
  error_type: IssueType;
  original: string;
  replacement: string;
  start_index: number;
  end_index: number;
  explanation: string;
  confidence?: number;       // AI may not always provide this
  group_id?: string;         // AI may not always provide this
}

/**
 * Token-optimized grammar response from the model.
 *
 * The model now returns ONLY `fixed_text` (+ honorific_register). The
 * per-error `corrections[]` array is reconstructed server-side by diffing the
 * original text against `fixed_text` (see utils/grammar-diff.ts), which removes
 * the largest output-token cost in the grammar feature.
 */
export interface GrammarAiResponse {
  fixed_text: string;
  /** Tibetan honorific register; cannot be derived from a diff. */
  honorific_register?: string;
  /** @deprecated Removed from prompt — derived from diff (corrections.length === 0). */
  is_correct?: boolean;
  /** @deprecated Removed from prompt — corrections are now computed server-side. */
  corrections?: GrammarCorrectionAi[];
  /** @deprecated Removed from prompt to save tokens. */
  original_text?: string;
  /** @deprecated Removed from prompt — use detectedLang instead. */
  language?: string;
  /** @deprecated Removed from prompt to save output tokens. */
  suggestions?: string[];
}

// ─── Tone ─────────────────────────────────────────────────────────────────────

export type ToneType = 'formal' | 'simple' | 'standard' | 'friendly' | 'longer' | 'shorter' | 'academic' | 'funny';

export interface ToneAiResponse {
  /** @deprecated Removed from prompt — use sanitizedText instead */
  original_text?: string;
  /** @deprecated Removed from prompt — use dto.tone instead */
  tone?: ToneType;
  /** @deprecated Removed from prompt — detect server-side */
  language?: string;
  variations: string[];
}

// ─── Translation ──────────────────────────────────────────────────────────────

export interface TranslationAiResponse {
  /** @deprecated Removed from prompt — use sanitizedText instead */
  original_text?: string;
  translated_text: string;
  /** @deprecated Removed from prompt — use sourceLang instead */
  source_language?: string;
  /** @deprecated Removed from prompt — use dto.targetLang instead */
  target_language?: string;
  notes?: string | null;
}

// ─── AI Provider ─────────────────────────────────────────────────────────────

export interface AiMeta {
  model: string;
  provider: string;
  processingTimeMs: number;
  /** The answer came from the cache: a confirmed answer (the model gave it CONFIRMATIONS_NEEDED times). */
  cached?: boolean;
  /** Fingerprint of the prompt, model and rules behind this answer; a client keys its own copy by it. */
  cacheVersion?: string;
  inputTokens?: number;
  outputTokens?: number;
}

// ─── API Response ─────────────────────────────────────────────────────────────

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
    statusCode: number;
    request_id?: string;
    stack?: string;
    details?: Record<string, unknown>;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

// ─── Quota ────────────────────────────────────────────────────────────────────

export interface QuotaStatus {
  used: number;
  limit: number;
  remaining: number;
  /** ISO-8601 UTC midnight of the next day — when the quota resets. */
  resetAt: string;
  isExceeded: boolean;
  period: 'daily';
}

// ─── Token Quota ───────────────────────────────────────────────────────────────

export type UserTier = 'free' | 'paid';

export interface TokenQuotaStatus {
  tier: UserTier;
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

export interface TokenReservation {
  reservationId: string;
  uid: string;
  estimatedTokens: number;
  dateKey: string;
  timestamp: number;
}

// ─── Firestore Models ─────────────────────────────────────────────────────────

/** Stored at  ai_usage/{provider}  — one document per AI provider. */
export interface AiUsageRecord {
  /** Cumulative USD spend cap — editable from the admin API without a redeploy. */
  budgetLimitUsd: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  /** Running total spent — compare against budgetLimitUsd to see remaining headroom. */
  budgetConsumedUsd: number;
  totalRequests: number;
  /** Last model name recorded for this provider (informational). */
  model?: string;
  /** Set on every recordUsage() call; absent until first AI call completes. */
  updatedAt?: FirebaseFirestore.Timestamp;
}

export interface FirestoreUser {
  uid: string;
  email: string;
  name: string;
  photoUrl: string;
  fcmToken?: string;
  createdAt: FirebaseFirestore.Timestamp;
  lastSeenAt: FirebaseFirestore.Timestamp;
  /** Plan: free | starter | premium ('paid' is the old name for premium). */
  tier?: StoredTier;
  /** When the user was assigned this tier */
  tierSince?: string;
  /** False until an email+password user opens the verification link (Google users are verified). */
  emailVerified?: boolean;
  /** Firebase sign-in provider of the last login: google.com, password, apple.com, … */
  signInProvider?: string;
  /** Sign-up context, written once when the account is created (analytics plan §5). */
  signupPlatform?: string;
  signupAppVersion?: string;
  /** ISO country of the sign-up request's IP (DB-IP Lite); not the IP itself. */
  signupIpCountry?: string;
  /** When the tier expires (for temporary tier assignments) */
  tierExpiresAt?: string;
  /** Premium from a Play purchase or a referral reward, apart from `tier` (domain/premium-grants.ts). */
  premiumGrants?: import('../domain/premium-grants').PremiumGrants;
  /** What the user may do. Absent on older accounts = 'user'. */
  role?: import('../domain/access').UserRole;
  /** Group the user belongs to (limits and tier come from the group). */
  groupId?: string;
  /** Changes on sign-out; refresh tokens issued with another value are refused. Absent = ''. */
  tokenGen?: string;
  schemaVersion?: number;
}

export interface FirestoreDocument {
  id?: string;
  title: string;
  content: string;
  preview: string;
  lastEdited: number;
  corrections: number;
  userId: string;
  /** Formatted version from the web editor (serialized TipTap JSON). Optional; `content` is the plain text. */
  richContent?: string;
  /** Whitespace-separated words in `content`, kept for /v1/user/stats. Missing on older documents. */
  wordCount?: number;
}
