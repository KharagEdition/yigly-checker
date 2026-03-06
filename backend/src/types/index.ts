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

export type IssueType = 'spelling' | 'grammar' | 'punctuation' | 'honorific' | 'word_choice';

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

export interface GrammarAiResponse {
  original_text: string;
  language: string;
  is_correct: boolean;
  corrections: GrammarCorrectionAi[];
  fixed_text: string;
  suggestions: string[];
}

// ─── Tone ─────────────────────────────────────────────────────────────────────

export type ToneType = 'formal' | 'simple' | 'standard' | 'longer' | 'shorter' | 'academic' | 'funny';

export interface ToneAiResponse {
  original_text: string;
  tone: ToneType;
  language?: string;
  variations: string[];
}

// ─── Translation ──────────────────────────────────────────────────────────────

export interface TranslationAiResponse {
  original_text: string;
  translated_text: string;
  source_language: string;
  target_language: string;
}

// ─── AI Provider ─────────────────────────────────────────────────────────────

export interface AiMeta {
  model: string;
  provider: string;
  processingTimeMs: number;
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
  /** User tier for token-based quota system */
  tier?: UserTier;
  /** When the user was assigned this tier */
  tierSince?: string;
  /** When the tier expires (for temporary tier assignments) */
  tierExpiresAt?: string;
}

export interface FirestoreDocument {
  id?: string;
  title: string;
  content: string;
  preview: string;
  lastEdited: number;
  corrections: number;
  userId: string;
}
