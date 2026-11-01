/**
 * Access model — roles, groups, per-user limit overrides and the rule that turns them
 * into one effective set of limits. Pure types and functions: no database imports, so
 * the same rules work on Firestore today and Postgres later (see docs/architecture/DATA-MODEL.md).
 *
 * Resolution order (first one that sets a field wins):
 *   user override  →  group limits  →  tier limits from config/settings
 * Roles admin and owner are never limited.
 */

import type { UserTier } from '../types';

export const USER_ROLES = ['user', 'tester', 'support', 'admin', 'owner'] as const;
export type UserRole = (typeof USER_ROLES)[number];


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
}

export interface GroupDoc {
  id: string;
  name: string;
  description?: string;
  /** Limits for every member (overrides the tier). */
  limits?: LimitSet;
  /** Members get this tier's features and limits if it is higher than their own. */
  tier?: UserTier;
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
  tier: UserTier;
  /** Effective limits; UNLIMITED_* when unlimited. */
  limits: TierLimits;
  unlimited: boolean;
  /** Which layer decided the daily limit — shown in the admin API for debugging. */
  source: 'role' | 'override' | 'group' | 'tier';
}

export interface ResolveInput {
  role?: UserRole;
  groupId?: string | null;
  /** The user's own tier (already expiry-checked), or the default tier. */
  userTier: UserTier;
  group?: GroupDoc | null;
  override?: LimitOverrideDoc | null;
  /** Limits of the effective tier, from config/settings. */
  tierLimitsFor: (tier: UserTier) => TierLimits;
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

  const tier: UserTier =
    input.userTier === 'paid' || group?.tier === 'paid' || PAID_FEATURE_ROLES.includes(role)
      ? 'paid'
      : 'free';

  if (UNLIMITED_ROLES.includes(role)) {
    return {
      role,
      groupId: input.groupId ?? null,
      tier,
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

  return {
    role,
    groupId: input.groupId ?? null,
    tier,
    limits: { dailyTokens, maxRequestTokens },
    unlimited: dailyTokens >= UNLIMITED_TOKENS,
    source: daily?.source ?? 'tier',
  };
}
