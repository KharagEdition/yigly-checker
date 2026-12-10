/**
 * Access model — roles, groups, per-user limit overrides and the rule that turns them
 * into one effective set of limits. Pure types and functions: no database imports, so
 * the same rules work on Firestore today and Postgres later (see docs/architecture/DATA-MODEL.md).
 *
 * Resolution order (first one that sets a field wins):
 *   user override  →  group limits  →  tier limits from config/settings
 * The same order applies to word limits (wordsPerPeriod, maxChars) on top of the plan.
 * Roles admin and owner are never limited.
 */

import type { UserTier } from '../types';
import {
  DEFAULT_WORD_LIMITS,
  higherPlan,
  planFromTier,
  type Plan,
  type PlanLimits,
  type StoredTier,
} from './plans';

/**
 * `analyst` sees the analytics dashboard (aggregates only) and nothing else: it cannot change
 * users, cannot read typed text and gets no extra features or limits.
 */
export const USER_ROLES = ['user', 'tester', 'support', 'analyst', 'admin', 'owner'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Roles that may sign in to the analytics dashboard (`/v1/admin/analytics/*`). */
export const ANALYTICS_STAFF_ROLES = ['analyst', 'admin', 'owner'] as const;
export type AnalyticsStaffRole = (typeof ANALYTICS_STAFF_ROLES)[number];
/** Roles that may read one user's decrypted text (with a reason, audited) or see risk subjects. */
export const TEXT_READER_ROLES: readonly AnalyticsStaffRole[] = ['admin', 'owner'];

export function isAnalyticsStaff(role: unknown): role is AnalyticsStaffRole {
  return typeof role === 'string' && (ANALYTICS_STAFF_ROLES as readonly string[]).includes(role);
}

export function canReadUserText(role: unknown): boolean {
  return isAnalyticsStaff(role) && TEXT_READER_ROLES.includes(role);
}


/** Roles that get paid-tier features (e.g. the Humanizer) without a subscription. */
const PAID_FEATURE_ROLES: readonly UserRole[] = ['tester', 'admin', 'owner'];
/** Roles that are never limited. */
const UNLIMITED_ROLES: readonly UserRole[] = ['admin', 'owner'];

/** Stored and used as "no limit". Matches the paid tier's historical value. */
export const UNLIMITED_TOKENS = 999_999_999;
/** Largest single request an unlimited account may send. */
export const UNLIMITED_REQUEST_TOKENS = 65_536;

/**
 * A set of limits. A missing field means "not set here — look at the next layer".
 * `null` means "unlimited".
 */
export interface LimitSet {
  tokensPerDay?: number | null;
  maxRequestTokens?: number | null;
  /** Words per the plan's period (day or month). */
  wordsPerPeriod?: number | null;
  /** Characters per request. */
  maxChars?: number | null;
}

export interface GroupDoc {
  id: string;
  name: string;
  description?: string;
  /** Limits for every member (overrides the tier). */
  limits?: LimitSet;
  /** Members get this tier's features and limits if it is higher than their own. */
  tier?: StoredTier;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LimitOverrideDoc {
  userId: string;
  limits: LimitSet;
  reason: string;
  setBy: string;
  /** ISO. After this time the override is ignored. */
  expiresAt?: string;
  createdAt: string;
}

export interface TierLimits {
  dailyTokens: number;
  maxRequestTokens: number;
}

export interface ResolvedAccess {
  role: UserRole;
  groupId: string | null;
  /** Feature tier: 'paid' unlocks Premium features (Humanizer). Starter is 'free' here. */
  tier: UserTier;
  /** The plan the user is on, for word limits and display. */
  plan: Plan;
  /** Effective word limits (plan → group → override); unlimited roles get no limits. */
  words: PlanLimits;
  /** Effective limits; UNLIMITED_* when unlimited. */
  limits: TierLimits;
  unlimited: boolean;
  /** Which layer decided the daily limit — shown in the admin API for debugging. */
  source: 'role' | 'override' | 'group' | 'tier';
  /**
   * True when an override or group sets `wordsPerPeriod`: that admin-set word limit keeps applying
   * (over the plan's period) even with the new plans' allowance on (domain/allowance.ts).
   */
  wordsOverridden?: boolean;
}

export interface ResolveInput {
  role?: UserRole;
  groupId?: string | null;
  /** The user's own tier (already expiry-checked), or the default tier. */
  userTier: StoredTier;
  group?: GroupDoc | null;
  override?: LimitOverrideDoc | null;
  /** Limits of the effective tier, from config/settings. */
  tierLimitsFor: (tier: UserTier) => TierLimits;
  /** Word limits of a plan, from config/settings (defaults if omitted). */
  planLimitsFor?: (plan: Plan) => PlanLimits;
  now?: Date;
}

function pick(
  field: keyof LimitSet,
  layers: Array<{ limits?: LimitSet; source: ResolvedAccess['source'] } | null>,
): { value: number | null; source: ResolvedAccess['source'] } | null {
  for (const layer of layers) {
    const v = layer?.limits?.[field];
    if (v !== undefined) return { value: v, source: layer!.source };
  }
  return null;
}

export function resolveAccess(input: ResolveInput): ResolvedAccess {
  const now = input.now ?? new Date();
  const role: UserRole = input.role ?? 'user';
  const group = input.group ?? null;

  let plan = higherPlan(planFromTier(input.userTier), planFromTier(group?.tier));
  if (PAID_FEATURE_ROLES.includes(role)) plan = 'premium';
  const tier: UserTier = plan === 'premium' ? 'paid' : 'free';
  const planLimits = (input.planLimitsFor ?? ((p: Plan) => DEFAULT_WORD_LIMITS[p]))(plan);

  if (UNLIMITED_ROLES.includes(role)) {
    return {
      role,
      groupId: input.groupId ?? null,
      tier,
      plan,
      words: { period: planLimits.period, words: null, maxChars: null },
      limits: { dailyTokens: UNLIMITED_TOKENS, maxRequestTokens: UNLIMITED_REQUEST_TOKENS },
      unlimited: true,
      source: 'role',
    };
  }

  const overrideActive =
    input.override && (!input.override.expiresAt || new Date(input.override.expiresAt) > now);

  const layers = [
    overrideActive ? { limits: input.override!.limits, source: 'override' as const } : null,
    group?.limits ? { limits: group.limits, source: 'group' as const } : null,
  ];

  const base = input.tierLimitsFor(tier);
  const daily = pick('tokensPerDay', layers);
  const perRequest = pick('maxRequestTokens', layers);

  const dailyTokens = daily ? (daily.value === null ? UNLIMITED_TOKENS : daily.value) : base.dailyTokens;
  const maxRequestTokens = perRequest
    ? perRequest.value === null
      ? UNLIMITED_REQUEST_TOKENS
      : perRequest.value
    : base.maxRequestTokens;

  const wordsPick = pick('wordsPerPeriod', layers);
  const charsPick = pick('maxChars', layers);
  const words: PlanLimits = {
    ...planLimits,
    words: wordsPick ? wordsPick.value : planLimits.words,
    maxChars: charsPick ? charsPick.value : planLimits.maxChars,
  };

  return {
    role,
    groupId: input.groupId ?? null,
    tier,
    plan,
    words,
    limits: { dailyTokens, maxRequestTokens },
    unlimited: dailyTokens >= UNLIMITED_TOKENS,
    source: daily?.source ?? 'tier',
    ...(wordsPick ? { wordsOverridden: true } : {}),
  };
}
