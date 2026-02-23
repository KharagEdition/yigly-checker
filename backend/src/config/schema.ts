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
