/**
 * Plans — what each paid level allows, in words (see utils/word-count.ts).
 *
 *   Free     5,000 words a day (of which at most 200 for Rewrite, Translate and Write),
 *            500 characters per request
 *   Starter  200,000 words a month,   2,000 characters per request
 *   Premium  no word limit (a hidden fair-use cap per day), no per-request cap beyond each endpoint's own maximum
 *
 * Defaults live here; `config/settings.wordLimits` in Firestore can override any field
 * without a redeploy. Pure module: no database imports.
 */

export const PLANS = ['free', 'starter', 'premium'] as const;
export type Plan = (typeof PLANS)[number];

/** Values a user document's `tier` field may hold. 'paid' is the old name for Premium. */
export const STORED_TIERS = ['free', 'starter', 'premium', 'paid'] as const;
export type StoredTier = (typeof STORED_TIERS)[number];

export type UsagePeriod = 'day' | 'month';

export interface PlanLimits {
  period: UsagePeriod;
  /** Words per period; null = no limit. */
  words: number | null;
  /** Characters per request; null = only the endpoint's own maximum applies. */
  maxChars: number | null;
  /** Abuse guard for unlimited plans: words per day. Not shown to users. */
  fairUseWordsPerDay?: number;
  /** Cap per period for the extra tools (tone, translation, content), within `words`. Unset = no separate cap. */
  extrasWords?: number;
}

/** Tasks that count against `extrasWords`. Grammar (and Humanize, Premium-only) do not. */
export const EXTRA_TASKS = ['tone', 'translation', 'content'] as const;

export type WordLimitsConfig = Record<Plan, PlanLimits>;

export const DEFAULT_WORD_LIMITS: WordLimitsConfig = {
  free: { period: 'day', words: 5_000, maxChars: 500, extrasWords: 200 },
  starter: { period: 'month', words: 200_000, maxChars: 2_000 },
  premium: { period: 'month', words: null, maxChars: null, fairUseWordsPerDay: 100_000 },
};

/** Fill any field missing from a stored config with the default. */
export function mergeWordLimits(stored?: Partial<Record<Plan, Partial<PlanLimits>>> | null): WordLimitsConfig {
  const out = {} as WordLimitsConfig;
  for (const plan of PLANS) out[plan] = { ...DEFAULT_WORD_LIMITS[plan], ...(stored?.[plan] ?? {}) };
  return out;
}

export function planFromTier(tier: string | null | undefined): Plan {
  if (tier === 'premium' || tier === 'paid') return 'premium';
  if (tier === 'starter') return 'starter';
  return 'free';
}

const RANK: Record<Plan, number> = { free: 0, starter: 1, premium: 2 };

export function higherPlan(a: Plan, b: Plan): Plan {
  return RANK[a] >= RANK[b] ? a : b;
}

/** UTC key for the period a moment falls in: "2026-11-02" (day) or "2026-11" (month). */
export function periodKey(period: UsagePeriod, now = new Date()): string {
  const iso = now.toISOString();
  return period === 'day' ? iso.slice(0, 10) : iso.slice(0, 7);
}

/** ISO time the current period ends (next UTC midnight or first of next month). */
export function periodResetAt(period: UsagePeriod, now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  return (period === 'day' ? new Date(Date.UTC(y, m, d + 1)) : new Date(Date.UTC(y, m + 1, 1))).toISOString();
}
