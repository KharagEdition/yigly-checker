import { z } from 'zod';
import { USER_ROLES } from '../../domain/access';
import { STORED_TIERS } from '../../domain/plans';
import { MAX_WINDOW_HOURS } from '../../domain/fair-use';
import { MAX_LANGUAGE_LENGTH } from '../../utils/language-names';

/** A limit is a positive whole number, or null for "unlimited". */
const limitValue = z.number().int().positive().nullable();

export const limitSetSchema = z
  .object({
    tokensPerDay: limitValue.optional(),
    maxRequestTokens: limitValue.optional(),
    wordsPerPeriod: limitValue.optional(),
    maxChars: limitValue.optional(),
  })
  .strict();

const groupId = z
  .string()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'lowercase letters, numbers and dashes only');

export const createGroupSchema = z.object({
  id: groupId,
  name: z.string().min(1).max(80),
  description: z.string().max(300).optional(),
  limits: limitSetSchema.optional(),
  tier: z.enum(['free', 'starter', 'premium', 'paid']).optional(),
});

export const updateGroupSchema = z
  .object({
    name: z.string().min(1).max(80).optional(),
    description: z.string().max(300).optional(),
    limits: limitSetSchema.optional(),
    tier: z.enum(['free', 'starter', 'premium', 'paid']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update.' });

export const addMembersSchema = z
  .object({
    uids: z.array(z.string().min(1)).max(100).optional(),
    emails: z.array(z.string().email()).max(100).optional(),
  })
  .refine((v) => (v.uids?.length ?? 0) + (v.emails?.length ?? 0) > 0, {
    message: 'Provide at least one uid or email.',
  });

export const updateUserAccessSchema = z
  .object({
    role: z.enum(USER_ROLES).optional(),
    /** null removes the user from their group */
    groupId: groupId.nullable().optional(),
    reason: z.string().max(300).optional(),
  })
  .refine((v) => v.role !== undefined || v.groupId !== undefined, { message: 'Provide role or groupId.' });

export const setLimitOverrideSchema = z.object({
  limits: limitSetSchema.refine((v) => Object.keys(v).length > 0, { message: 'Set at least one limit.' }),
  reason: z.string().min(3).max(300),
  /** ISO date-time; after this the override is ignored. */
  expiresAt: z.string().datetime().optional(),
});

// ─── PATCH /admin/users/:uid/tier ──────────────────────────────────────────────

export const setTierSchema = z.object({
  tier: z.enum(STORED_TIERS),
  /** ISO date-time; a value that is not a date would never expire. */
  expiresAt: z.string().datetime().optional(),
});

// ─── PATCH /admin/config ───────────────────────────────────────────────────────
// Mirrors AppConfig (config/schema.ts). Every level is partial (Firestore merges the update)
// and strict, so a typo or an unknown key is refused instead of being stored.

const positiveInt = z.number().int().positive();

const featureSchema = z
  .object({
    enabled: z.boolean(),
    languages: z.array(z.string().min(1).max(MAX_LANGUAGE_LENGTH)).max(50),
    maxLength: positiveInt,
  })
  .partial()
  .strict();

const tokenTierSchema = z.object({ dailyTokens: positiveInt, maxRequestTokens: positiveInt }).partial().strict();

/** Fair use on unlimited plans (domain/fair-use.ts). Any field may be sent alone. */
const fairUseSchema = z
  .object({
    windowHours: z.number().int().min(1).max(MAX_WINDOW_HOURS),
    aiWordsPerWindow: positiveInt,
    /** null switches the 24-hour cap off. */
    aiWordsPer24h: positiveInt.nullable(),
    mode: z.enum(['rules-only', 'block']),
  })
  .partial()
  .strict();

const planLimitsSchema = z
  .object({
    period: z.enum(['day', 'month']),
    words: positiveInt.nullable(),
    maxChars: positiveInt.nullable(),
    /** @deprecated Ignored since fairUse (2026-11-26); accepted so older saves still validate. */
    fairUseWordsPerDay: positiveInt,
    fairUse: fairUseSchema,
    extrasWords: z.number().int().min(0),
  })
  .partial()
  .strict();

/** The new plans' allowance (domain/allowance.ts). Any field may be sent alone. */
const allowanceSchema = z
  .object({
    /** 1 Tibetan syllable = 3 × this many units (default 4). Whole numbers, so units stay whole. */
    tibetanWeight: z.number().int().min(1).max(100),
    free: z
      .object({
        englishWordsPerDay: z.number().int().min(0),
        tibetanPerDay: z.number().int().min(0),
        tibetanUnit: z.enum(['syllables', 'counted-words']),
      })
      .partial()
      .strict(),
    starter: z.object({ unitsPerMonth: z.number().int().min(0), unitsPerDay: z.number().int().min(0) }).partial().strict(),
    premium: z
      .object({ englishWordsPerDay: z.number().int().min(0), tibetanCountedWordsPerMonth: z.number().int().min(0) })
      .partial()
      .strict(),
  })
  .partial()
  .strict();

export const configUpdateSchema = z
  .object({
    ai: z
      .object({
        provider: z.enum(['gemini', 'openai', 'anthropic']),
        model: z.string().min(1).max(100),
        maxTokens: positiveInt,
        temperature: z.number().min(0).max(2),
        topP: z.number().min(0).max(1),
        topK: z.number().int().min(0),
      })
      .partial()
      .strict(),
    limits: z
      .object({
        userDailyQuota: positiveInt,
        userRateLimitPerWindow: positiveInt,
        maxConcurrentRequests: positiveInt,
        maxTextLength: positiveInt,
        maxPromptLength: positiveInt,
      })
      .partial()
      .strict(),
    features: z
      .object({ grammar: featureSchema, tone: featureSchema, translation: featureSchema, content: featureSchema })
      .partial()
      .strict(),
    rateLimits: z
      .object({
        windowMs: z.number().int().min(1000),
        maxRequests: positiveInt,
        sseMaxRequests: positiveInt,
        userRateLimitMax: positiveInt,
      })
      .partial()
      .strict(),
    tokenLimits: z
      .object({
        tiers: z.object({ free: tokenTierSchema, paid: tokenTierSchema }).partial().strict(),
        defaultTier: z.enum(['free', 'paid']),
        tokenMultiplier: z.number().min(1),
      })
      .partial()
      .strict(),
    wordLimits: z
      .object({ free: planLimitsSchema, starter: planLimitsSchema, premium: planLimitsSchema })
      .partial()
      .strict(),
    allowance: allowanceSchema,
  })
  .partial()
  .strict();
