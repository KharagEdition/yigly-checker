import type { Plan, PlanLimits } from '../domain/plans';
import type { FairUseLimits } from '../domain/fair-use';
import type { StoredAllowance } from '../domain/allowance';
/**
 * Centralized application configuration schema.
 *
 * Stored in Firestore at: config/settings
 * Allows dynamic configuration without redeployment.
 */

export interface AppConfig {
  // AI Configuration
  ai: AiConfig;

  // User Limits
  limits: LimitsConfig;

  // Feature Flags
  features: FeaturesConfig;

  // Rate Limits
  rateLimits: RateLimitsConfig;

  // Token Limits (token-based quota system)
  tokenLimits: TokenLimitsConfig;

  // Word limits per plan (user-facing). Missing fields fall back to domain/plans.ts defaults.
  wordLimits?: Partial<Record<Plan, Partial<Omit<PlanLimits, 'fairUse'>> & { fairUse?: Partial<FairUseLimits> }>>;

  // The new plans' allowance (domain/allowance.ts), used while NEW_PLANS_ENABLED is on. Missing fields
  // fall back to its defaults.
  allowance?: StoredAllowance;

  // Version (for cache invalidation)
  version: number;

  // Metadata
  updatedAt: string;
  updatedBy: string; // UID or 'system'
}

export interface AiConfig {
  provider: 'gemini' | 'openai' | 'anthropic';
  model: string;
  maxTokens: number;
  temperature: number;
  topP: number;
  topK: number;
}

export interface LimitsConfig {
  userDailyQuota: number;
  userRateLimitPerWindow: number;
  maxConcurrentRequests: number;
  maxTextLength: number;
  maxPromptLength: number;
}

export interface FeaturesConfig {
  grammar: FeatureConfig;
  tone: FeatureConfig;
  translation: FeatureConfig;
  content: FeatureConfig;
}

export interface FeatureConfig {
  enabled: boolean;
  languages: string[]; // Empty array = all languages
  maxLength: number;
}

export interface RateLimitsConfig {
  windowMs: number;
  maxRequests: number;
  sseMaxRequests: number;
  userRateLimitMax: number;
}

export interface TokenLimitsConfig {
  // Kept for AI cost tracking and old clients; user-facing limits are in words (domain/plans.ts).
  tiers: {
    free: TokenTierConfig;
    paid: TokenTierConfig;
  };
  defaultTier: UserTier;
  tokenMultiplier: number; // Safety buffer for estimates
}

export interface TokenTierConfig {
  dailyTokens: number;
  maxRequestTokens: number;
}

export type UserTier = 'free' | 'paid';

/**
 * Default configuration values (fallbacks)
 */
export const DEFAULT_CONFIG: AppConfig = {
  ai: {
    provider: 'gemini',
    model: 'gemini-2.5-flash-lite',
    maxTokens: 8192,
    temperature: 0.7,
    topP: 0.9,
    topK: 40,
  },
  limits: {
    userDailyQuota: 50,
    userRateLimitPerWindow: 20,
    maxConcurrentRequests: 10,
    maxTextLength: 5000,
    maxPromptLength: 2000,
  },
  features: {
    grammar: { enabled: true, languages: [], maxLength: 5000 },
    tone: { enabled: true, languages: [], maxLength: 5000 },
    translation: { enabled: true, languages: [], maxLength: 5000 },
    content: { enabled: true, languages: [], maxLength: 2000 },
  },
  rateLimits: {
    windowMs: 60000,
    maxRequests: 60,
    sseMaxRequests: 5,
    userRateLimitMax: 20,
  },
  tokenLimits: {
    tiers: {
      free: { dailyTokens: 5000, maxRequestTokens: 5000 },
      paid: { dailyTokens: 999999999, maxRequestTokens: 65536 }, // Effectively unlimited
    },
    defaultTier: 'free',
    tokenMultiplier: 1.1,
  },
  version: 1,
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
};

/**
 * Config update payload (partial updates allowed)
 */
export type ConfigUpdate = Partial<Omit<AppConfig, 'version' | 'updatedAt' | 'updatedBy'>>;

/**
 * Validation result
 */
export interface ConfigValidationResult {
  valid: boolean;
  errors: string[];
}
