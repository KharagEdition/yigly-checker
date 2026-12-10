/**
 * Configuration repository - centralized app config management.
 *
 * Manages the `config/settings` document in Firestore, which serves as the
 * single source of truth for all runtime configuration.
 *
 * Config is cached in-memory for 5 minutes to reduce Firestore reads.
 */

import { mergeWordLimits, type WordLimitsConfig } from '../domain/plans';
import { mergeAllowance, type AllowanceConfig } from '../domain/allowance';
import { firestoreDb } from '../config/firebase';
import { env } from '../config/env';
import logger from '../utils/logger';
import {
  AppConfig,
  ConfigUpdate,
  DEFAULT_CONFIG,
  TokenLimitsConfig,
  TokenTierConfig,
  UserTier,
} from '../config/schema';

const CONFIG_COLLECTION = 'config';
const SETTINGS_DOC = 'settings';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ─── In-memory cache ────────────────────────────────────────────────────────────

interface ConfigCache {
  data: AppConfig;
  expiresAt: number;
}

let cache: ConfigCache | null = null;

function invalidateCache(): void {
  cache = null;
}

// ─── Validation ───────────────────────────────────────────────────────────────────

/**
 * Validation result
 */
export interface ConfigValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validate configuration updates.
 * Exported for testing and validation middleware.
 */
export function validateConfig(config: ConfigUpdate): ConfigValidationResult {
  const errors: string[] = [];

  // Validate AI config
  if (config.ai) {
    const { provider, model, maxTokens, temperature, topP, topK } = config.ai;

    if (provider && !['gemini', 'openai', 'anthropic'].includes(provider)) {
      errors.push(`Invalid AI provider: ${provider}`);
    }

    if (model && typeof model !== 'string') {
      errors.push('AI model must be a string');
    }

    if (maxTokens !== undefined && (typeof maxTokens !== 'number' || maxTokens < 1)) {
      errors.push('AI maxTokens must be a positive number');
    }

    if (temperature !== undefined && (typeof temperature !== 'number' || temperature < 0 || temperature > 2)) {
      errors.push('AI temperature must be between 0 and 2');
    }

    if (topP !== undefined && (typeof topP !== 'number' || topP < 0 || topP > 1)) {
      errors.push('AI topP must be between 0 and 1');
    }

    if (topK !== undefined && (typeof topK !== 'number' || topK < 0)) {
      errors.push('AI topK must be a non-negative number');
    }
  }

  // Validate limits
  if (config.limits) {
    const { userDailyQuota, userRateLimitPerWindow, maxConcurrentRequests, maxTextLength, maxPromptLength } = config.limits;

    if (userDailyQuota !== undefined && (typeof userDailyQuota !== 'number' || userDailyQuota < 1)) {
      errors.push('userDailyQuota must be a positive number');
    }

    if (userRateLimitPerWindow !== undefined && (typeof userRateLimitPerWindow !== 'number' || userRateLimitPerWindow < 1)) {
      errors.push('userRateLimitPerWindow must be a positive number');
    }

    if (maxConcurrentRequests !== undefined && (typeof maxConcurrentRequests !== 'number' || maxConcurrentRequests < 1)) {
      errors.push('maxConcurrentRequests must be a positive number');
    }

    if (maxTextLength !== undefined && (typeof maxTextLength !== 'number' || maxTextLength < 1)) {
      errors.push('maxTextLength must be a positive number');
    }

    if (maxPromptLength !== undefined && (typeof maxPromptLength !== 'number' || maxPromptLength < 1)) {
      errors.push('maxPromptLength must be a positive number');
    }
  }

  // Validate features
  if (config.features) {
    const { grammar, tone, translation, content } = config.features;

    for (const [featureName, feature] of Object.entries({ grammar, tone, translation, content })) {
      if (!feature) continue;

      if (typeof feature.enabled !== 'boolean') {
        errors.push(`${featureName}.enabled must be a boolean`);
      }

      if (feature.maxLength !== undefined && (typeof feature.maxLength !== 'number' || feature.maxLength < 1)) {
        errors.push(`${featureName}.maxLength must be a positive number`);
      }

      if (feature.languages && !Array.isArray(feature.languages)) {
        errors.push(`${featureName}.languages must be an array`);
      }
    }
  }

  // Validate rate limits
  if (config.rateLimits) {
    const { windowMs, maxRequests, sseMaxRequests, userRateLimitMax } = config.rateLimits;

    if (windowMs !== undefined && (typeof windowMs !== 'number' || windowMs < 1000)) {
      errors.push('rateLimits.windowMs must be at least 1000ms');
    }

    if (maxRequests !== undefined && (typeof maxRequests !== 'number' || maxRequests < 1)) {
      errors.push('rateLimits.maxRequests must be a positive number');
    }

    if (sseMaxRequests !== undefined && (typeof sseMaxRequests !== 'number' || sseMaxRequests < 1)) {
      errors.push('rateLimits.sseMaxRequests must be a positive number');
    }

    if (userRateLimitMax !== undefined && (typeof userRateLimitMax !== 'number' || userRateLimitMax < 1)) {
      errors.push('rateLimits.userRateLimitMax must be a positive number');
    }
  }

  // Validate token limits
  if (config.tokenLimits) {
    const { tiers, defaultTier, tokenMultiplier } = config.tokenLimits;

    if (defaultTier && !['free', 'paid'].includes(defaultTier)) {
      errors.push(`Invalid defaultTier: ${defaultTier}`);
    }

    if (tokenMultiplier !== undefined && (typeof tokenMultiplier !== 'number' || tokenMultiplier < 1)) {
      errors.push('tokenLimits.tokenMultiplier must be a number >= 1');
    }

    if (tiers) {
      if (tiers.free) {
        const { dailyTokens, maxRequestTokens } = tiers.free;
        if (dailyTokens !== undefined && (typeof dailyTokens !== 'number' || dailyTokens < 1)) {
          errors.push('tokenLimits.tiers.free.dailyTokens must be a positive number');
        }
        if (maxRequestTokens !== undefined && (typeof maxRequestTokens !== 'number' || maxRequestTokens < 1)) {
          errors.push('tokenLimits.tiers.free.maxRequestTokens must be a positive number');
        }
      }

      if (tiers.paid) {
        const { dailyTokens, maxRequestTokens } = tiers.paid;
        if (dailyTokens !== undefined && (typeof dailyTokens !== 'number' || dailyTokens < 1)) {
          errors.push('tokenLimits.tiers.paid.dailyTokens must be a positive number');
        }
        if (maxRequestTokens !== undefined && (typeof maxRequestTokens !== 'number' || maxRequestTokens < 1)) {
          errors.push('tokenLimits.tiers.paid.maxRequestTokens must be a positive number');
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

// ─── Defaults from .env ───────────────────────────────────────────────────────────

/**
 * Create default config from environment variables.
 */
function createDefaultConfig(): AppConfig {
  return {
    ai: {
      provider: env.AI_PROVIDER,
      model: env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL :
             env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL :
             env.ANTHROPIC_MODEL,
      maxTokens: 8192,
      temperature: 0.7,
      topP: 0.9,
      topK: 40,
    },
    limits: {
      userDailyQuota: parseInt(env.USER_DAILY_QUOTA, 10) || 50,
      userRateLimitPerWindow: parseInt(env.USER_RATE_LIMIT_MAX, 10) || 20,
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
      windowMs: parseInt(env.RATE_LIMIT_WINDOW_MS, 10) || 60000,
      maxRequests: parseInt(env.RATE_LIMIT_MAX_REQUESTS, 10) || 60,
      sseMaxRequests: parseInt(env.SSE_RATE_LIMIT_MAX, 10) || 5,
      userRateLimitMax: parseInt(env.USER_RATE_LIMIT_MAX, 10) || 20,
    },
    tokenLimits: {
      tiers: {
        free: { dailyTokens: 500, maxRequestTokens: 500 },
        paid: { dailyTokens: 999999999, maxRequestTokens: 65536 }, // Effectively unlimited
      },
      defaultTier: 'free',
      tokenMultiplier: 1.1,
    },
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  };
}

// ─── Repository ───────────────────────────────────────────────────────────────────

export const configRepository = {
  /**
   * Initialize configuration - creates default config if not exists.
   * Also ensures tokenLimits field exists for backward compatibility.
   * Should be called once on server startup.
   */
  async initialize(): Promise<void> {
    const docRef = firestoreDb.collection(CONFIG_COLLECTION).doc(SETTINGS_DOC);
    const doc = await docRef.get();

    if (!doc.exists) {
      logger.info('Initializing default configuration in Firestore');
      const defaultConfig = createDefaultConfig();
      await docRef.set(defaultConfig);
      logger.info('Default configuration created', { version: defaultConfig.version });
    } else {
      const data = doc.data();
      // Ensure tokenLimits exists for backward compatibility
      if (!data?.tokenLimits) {
        logger.info('Adding tokenLimits to existing configuration');
        await docRef.set(
          { tokenLimits: DEFAULT_CONFIG.tokenLimits },
          { merge: true }
        );
      } else {
        logger.info('Configuration already exists, skipping initialization');
      }
    }
  },

  /**
   * Get current configuration (cached for 5 minutes).
   */
  async get(): Promise<AppConfig> {
    const now = Date.now();

    // Return cached if still valid
    if (cache && cache.expiresAt > now) {
      return cache.data;
    }

    // Fetch from Firestore
    const doc = await firestoreDb.collection(CONFIG_COLLECTION).doc(SETTINGS_DOC).get();

    if (!doc.exists) {
      // Fallback to defaults if document missing
      const defaultConfig = createDefaultConfig();
      cache = { data: defaultConfig, expiresAt: now + CACHE_TTL_MS };
      return defaultConfig;
    }

    const data = doc.data() as AppConfig;
    cache = { data, expiresAt: now + CACHE_TTL_MS };
    return data;
  },

  /**
   * Update configuration (admin only).
   */
  async update(updates: ConfigUpdate, updatedBy: string = 'admin'): Promise<AppConfig> {
    // Validate updates
    const validation = validateConfig(updates);
    if (!validation.valid) {
      throw new Error(`Invalid configuration: ${validation.errors.join(', ')}`);
    }

    // Increment version
    const currentConfig = await this.get();
    const newVersion = (currentConfig.version || 0) + 1;

    // Prepare update
    const updateData: Partial<AppConfig> = {
      ...updates,
      version: newVersion,
      updatedAt: new Date().toISOString(),
      updatedBy,
    };

    // Update Firestore
    await firestoreDb
      .collection(CONFIG_COLLECTION)
      .doc(SETTINGS_DOC)
      .set(updateData, { merge: true });

    // Invalidate cache
    invalidateCache();

    logger.info('Configuration updated', {
      version: newVersion,
      updatedBy,
      changes: Object.keys(updates),
    });

    return this.get();
  },

  /**
   * Reset configuration to defaults.
   */
  async reset(updatedBy: string = 'admin'): Promise<AppConfig> {
    const defaultConfig = createDefaultConfig();
    defaultConfig.updatedBy = updatedBy;
    defaultConfig.updatedAt = new Date().toISOString();

    await firestoreDb
      .collection(CONFIG_COLLECTION)
      .doc(SETTINGS_DOC)
      .set(defaultConfig);

    invalidateCache();

    logger.info('Configuration reset to defaults', { updatedBy });

    return defaultConfig;
  },

  /**
   * Invalidate cache (call after external changes).
   */
  invalidate(): void {
    invalidateCache();
    logger.info('Configuration cache invalidated');
  },

  // ─── Legacy compatibility getters (for backward compatibility) ───────────────

  /**
   * Legacy: Get user daily quota (deprecated - use get() instead)
   */
  async getUserDailyQuota(): Promise<number> {
    const config = await this.get();
    return config.limits.userDailyQuota;
  },

  /**
   * Legacy: Get AI budget limit (deprecated - use get() instead)
   */
  async getAiBudgetLimitUsd(): Promise<number> {
    // Default AI budget limit
    return 10.00;
  },

  /**
   * Get token limits configuration.
   */
  async getTokenLimits(): Promise<TokenLimitsConfig> {
    const config = await this.get();
    // Fallback to default config if tokenLimits is not set in Firestore
    return config.tokenLimits ?? DEFAULT_CONFIG.tokenLimits;
  },

  /**
   * Get token limits for a specific tier.
   */
  async getTokenLimitsForTier(tier: UserTier): Promise<TokenTierConfig> {
    const config = await this.get();
    // Fallback to default config if tokenLimits is not set in Firestore
    const tokenLimits = config.tokenLimits ?? DEFAULT_CONFIG.tokenLimits;
    return tokenLimits.tiers[tier];
  },

  /** Word limits per plan, with defaults for anything not set in Firestore. */
  async getWordLimits(): Promise<WordLimitsConfig> {
    const config = await this.get();
    return mergeWordLimits(config.wordLimits);
  },

  /** The new plans' allowance (used while NEW_PLANS_ENABLED is on), with defaults for anything not set. */
  async getAllowance(): Promise<AllowanceConfig> {
    const config = await this.get();
    return mergeAllowance(config.allowance);
  },

  /**
   * Get the default user tier.
   */
  async getDefaultTier(): Promise<UserTier> {
    const config = await this.get();
    // Fallback to default config if tokenLimits is not set in Firestore
    const tokenLimits = config.tokenLimits ?? DEFAULT_CONFIG.tokenLimits;
    return tokenLimits.defaultTier;
  },

  /**
   * Get the token multiplier for estimates.
   */
  async getTokenMultiplier(): Promise<number> {
    const config = await this.get();
    // Fallback to default config if tokenLimits is not set in Firestore
    const tokenLimits = config.tokenLimits ?? DEFAULT_CONFIG.tokenLimits;
    return tokenLimits.tokenMultiplier;
  },
};

/**
 * Legacy compatibility function - will be deprecated
 */
export async function getUserDailyQuota(): Promise<number> {
  return configRepository.getUserDailyQuota();
}
