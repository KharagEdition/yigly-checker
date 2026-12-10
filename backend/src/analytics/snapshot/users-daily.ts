/**
 * Daily snapshot of every account into BigQuery `analytics.users_daily` (plan §4.1, §10 step 10):
 * one row per user per day with plan, role, profile answers, consent, sign-up context and words used.
 * The dashboard reads this table instead of Firestore.
 *
 * Consent rule D3 (same as events, analytics/user-context.ts): when the user has no profile, is
 * under 18, or turned analytics off, the row is still written (so totals are right) but with
 * nothing that could single the person out, also across days: no uid, no dates, no group, no
 * sign-in provider, no profile answers, role only as user/staff, words only as a bucket (WORD_BUCKETS,
 * the bucket's lower bound). What is left: plan, role bucket, consent flags, word bucket.
 * `toUsersDailyRow` is pure and unit-tested.
 */
import type { TableField } from '@google-cloud/bigquery';
import { allowsPersonalData, type ProfileDoc } from '../../domain/profile';
import { planFromTier, type Plan, type PlanLimits, type StoredTier, type WordLimitsConfig } from '../../domain/plans';
import type { UsageCounts } from '../../repositories/word-usage.repository';
import { hasActiveGrant, type PremiumGrants } from '../../domain/premium-grants';

export const USERS_DAILY_TABLE = 'users_daily';

export const USERS_DAILY_SCHEMA: TableField[] = [
  { name: 'day', type: 'DATE', mode: 'REQUIRED', description: 'Snapshot day (UTC)' },
  { name: 'snapshot_at', type: 'TIMESTAMP', mode: 'REQUIRED' },
  { name: 'uid', type: 'STRING', description: 'Null without analytics consent (D3)' },
  { name: 'consent_ok', type: 'BOOL', mode: 'REQUIRED', description: 'Adult with a profile and analytics consent on' },
  { name: 'created_day', type: 'DATE', description: 'Consent only' },
  { name: 'created_at', type: 'TIMESTAMP', description: 'Consent only' },
  { name: 'last_seen_day', type: 'DATE', description: 'Consent only' },
  { name: 'last_seen_at', type: 'TIMESTAMP', description: 'Consent only' },
  { name: 'tier', type: 'STRING', description: 'Stored tier after expiry (free | starter | premium | paid)' },
  { name: 'plan', type: 'STRING', description: 'free | starter | premium' },
  { name: 'role', type: 'STRING', description: 'Without consent only user | staff' },
  { name: 'group_id', type: 'STRING' },
  { name: 'sign_in_provider', type: 'STRING' },
  { name: 'has_profile', type: 'BOOL' },
  { name: 'age_group', type: 'STRING' },
  { name: 'gender', type: 'STRING' },
  { name: 'country_stated', type: 'STRING' },
  { name: 'region_stated', type: 'STRING' },
  { name: 'occupation', type: 'STRING' },
  { name: 'tibetan_level', type: 'STRING' },
  { name: 'writes_for', type: 'STRING', mode: 'REPEATED' },
  { name: 'heard_from', type: 'STRING' },
  { name: 'consent_analytics', type: 'BOOL' },
  { name: 'consent_marketing', type: 'BOOL' },
  { name: 'consent_research', type: 'BOOL' },
  { name: 'signup_platform', type: 'STRING', description: 'From the user record (sign-up context, plan step 2), consent only' },
  { name: 'signup_ip_country', type: 'STRING', description: 'Consent only' },
  { name: 'words_today', type: 'INT64', description: 'Without consent: bucket lower bound (0, 1, 100, 1000, …)' },
  { name: 'words_month', type: 'INT64', description: 'Without consent: bucket lower bound' },
  { name: 'word_period', type: 'STRING', description: 'day | month: which counter the plan limits' },
  { name: 'word_limit', type: 'INT64', description: "The plan's word limit for its period; null = unlimited (groups/overrides not applied)" },
];

/** The fields of users/{uid} the snapshot reads. Sign-up context fields come from plan step 2. */
export interface SnapshotUser {
  uid: string;
  createdAt?: { toDate(): Date } | string | null;
  lastSeenAt?: { toDate(): Date } | string | null;
  tier?: StoredTier | string;
  tierExpiresAt?: string;
  /** Premium from a Play purchase or a referral reward (domain/premium-grants.ts). */
  premiumGrants?: PremiumGrants;
  role?: string;
  groupId?: string;
  signInProvider?: string;
  signupPlatform?: string;
  signupIpCountry?: string;
}

export interface UsersDailyRow {
  day: string;
  snapshot_at: string;
  uid: string | null;
  consent_ok: boolean;
  created_day: string | null;
  created_at: string | null;
  last_seen_day: string | null;
  last_seen_at: string | null;
  tier: string;
  plan: Plan;
  role: string;
  group_id: string | null;
  sign_in_provider: string | null;
  has_profile: boolean;
  age_group: string | null;
  gender: string | null;
  country_stated: string | null;
  region_stated: string | null;
  occupation: string | null;
  tibetan_level: string | null;
  writes_for: string[];
  heard_from: string | null;
  consent_analytics: boolean | null;
  consent_marketing: boolean | null;
  consent_research: boolean | null;
  signup_platform: string | null;
  signup_ip_country: string | null;
  words_today: number;
  words_month: number;
  word_period: PlanLimits['period'];
  word_limit: number | null;
}

const UNLIMITED_ROLES = new Set(['admin', 'owner']);

/** Lower bounds of the word buckets used without consent: 0, 1–99, 100–999, 1k–9 999, … */
export const WORD_BUCKETS = [0, 1, 100, 1_000, 10_000, 100_000] as const;

export function wordBucket(words: number): number {
  let b = 0;
  for (const lower of WORD_BUCKETS) if (words >= lower) b = lower;
  return b;
}
const PREMIUM_ROLES = new Set(['tester', 'admin', 'owner']);

function toIso(v: SnapshotUser['createdAt']): string | null {
  if (!v) return null;
  const d = typeof v === 'string' ? new Date(v) : v.toDate();
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Short codes only: anything long or odd is dropped rather than copied into analytics. */
function code(v: unknown, max = 40): string | null {
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : null;
}

export interface UsersDailyInput {
  user: SnapshotUser;
  profile: ProfileDoc | null;
  usage: UsageCounts | null;
  defaultTier: string;
  wordLimits: WordLimitsConfig;
  now: Date;
}

export function toUsersDailyRow({ user, profile, usage, defaultTier, wordLimits, now }: UsersDailyInput): UsersDailyRow {
  const consent = allowsPersonalData(profile);
  const createdAt = toIso(user.createdAt);
  const lastSeenAt = toIso(user.lastSeenAt);
  const expired = Boolean(user.tierExpiresAt && new Date(user.tierExpiresAt) < now);
  const tier = (expired ? defaultTier : user.tier) || defaultTier;
  const role = code(user.role) ?? 'user';
  const plan: Plan = PREMIUM_ROLES.has(role) || hasActiveGrant(user.premiumGrants, now) ? 'premium' : planFromTier(tier);
  const limits = wordLimits[plan];
  const p = consent ? profile : null;

  const wordsToday = usage?.today ?? 0;
  const wordsMonth = usage?.thisMonth ?? 0;

  return {
    day: now.toISOString().slice(0, 10),
    snapshot_at: now.toISOString(),
    uid: consent ? user.uid : null,
    consent_ok: consent,
    created_day: consent ? (createdAt?.slice(0, 10) ?? null) : null,
    created_at: consent ? createdAt : null,
    last_seen_day: consent ? (lastSeenAt?.slice(0, 10) ?? null) : null,
    last_seen_at: consent ? lastSeenAt : null,
    tier,
    plan,
    role: consent ? role : role === 'user' ? 'user' : 'staff',
    group_id: consent ? code(user.groupId, 64) : null,
    sign_in_provider: consent ? code(user.signInProvider) : null,
    has_profile: Boolean(profile),
    age_group: code(p?.ageGroup),
    gender: code(p?.gender),
    country_stated: code(p?.country),
    region_stated: code(p?.region, 80),
    occupation: code(p?.occupation),
    tibetan_level: code(p?.tibetanLevel),
    writes_for: (p?.writesFor ?? []).map((w) => code(w)).filter((w): w is string => w !== null).slice(0, 10),
    heard_from: code(p?.heardFrom),
    consent_analytics: profile ? profile.consent?.analytics !== false : null,
    consent_marketing: profile ? profile.consent?.marketing === true : null,
    consent_research: profile ? profile.consent?.research === true : null,
    signup_platform: consent ? code(user.signupPlatform) : null,
    signup_ip_country: consent ? code(user.signupIpCountry, 2) : null,
    words_today: consent ? wordsToday : wordBucket(wordsToday),
    words_month: consent ? wordsMonth : wordBucket(wordsMonth),
    word_period: limits.period,
    word_limit: UNLIMITED_ROLES.has(role) ? null : limits.words,
  };
}
