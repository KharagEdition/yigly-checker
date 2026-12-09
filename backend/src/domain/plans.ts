/**
 * Plans — what each paid level allows, in words (see utils/word-count.ts).
 *
 *   Free     5,000 words a day (of which at most 200 for Rewrite, Translate and Write),
 *            500 characters per request
 *   Starter  200,000 words a month,   2,000 characters per request
 *   Premium  no word limit, no per-request cap beyond each endpoint's own maximum. Fair use (not shown as a
 *            number): 25,000 AI words per rolling 5 hours and 300,000 per 24 hours, then rule-based
 *            grammar only until the window rolls on (domain/fair-use.ts)
 *
 * Defaults live here; `config/settings.wordLimits` in Firestore can override any field
 * without a redeploy. Pure module: no database imports.
 *
 * The new plans (docs/billing/PAYMENTS-PLAN.md §8) replace the word limits above with a units
 * allowance per language (domain/allowance.ts) while `NEW_PLANS_ENABLED` is on. Characters per request,
 * the plans themselves and Premium's fair use still come from here.
 */

import type { FairUseLimits } from './fair-use';
import { DICTIONARY_WORDS_BY_PLAN } from '../utils/basic-check/dictionary';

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
  /**
   * @deprecated Replaced by `fairUse` (2026-11-26) and ignored. Still accepted from stored configs and
   * the admin panel so saving an older config does not fail.
   */
  fairUseWordsPerDay?: number;
  /** Fair use on unlimited plans: rolling AI-word caps, then rules only (domain/fair-use.ts). */
  fairUse?: FairUseLimits;
  /** Cap per period for the extra tools (tone, translation, content, reply, assist), within `words`. Unset = no separate cap. */
  extrasWords?: number;
}

/** Tasks that count against `extrasWords`. Grammar (and Humanize, Premium-only) do not. */
export const EXTRA_TASKS = ['tone', 'translation', 'content', 'reply', 'assist'] as const;

export type WordLimitsConfig = Record<Plan, PlanLimits>;

export const DEFAULT_WORD_LIMITS: WordLimitsConfig = {
  free: { period: 'day', words: 5_000, maxChars: 500, extrasWords: 200 },
  starter: { period: 'month', words: 200_000, maxChars: 2_000 },
  premium: {
    period: 'month',
    words: null,
    maxChars: null,
    // About 50 papers per 5 hours (owner, 2026-11-26).
    fairUse: { windowHours: 5, aiWordsPerWindow: 25_000, aiWordsPer24h: 300_000, mode: 'rules-only' },
  },
};

type StoredPlanLimits = Partial<Omit<PlanLimits, 'fairUse'>> & { fairUse?: Partial<FairUseLimits> };

/** Fill any field missing from a stored config with the default. */
export function mergeWordLimits(stored?: Partial<Record<Plan, StoredPlanLimits>> | null): WordLimitsConfig {
  const out = {} as WordLimitsConfig;
  for (const plan of PLANS) {
    const fromStore = stored?.[plan] ?? {};
    const merged = { ...DEFAULT_WORD_LIMITS[plan], ...fromStore } as PlanLimits;
    // fairUse is merged field by field, so the admin panel can change one number. A stored fairUse
    // on a plan without a default (Free, Starter) needs all its required fields to take effect.
    const fairUse = { ...DEFAULT_WORD_LIMITS[plan].fairUse, ...(fromStore.fairUse ?? {}) };
    if (isCompleteFairUse(fairUse)) merged.fairUse = fairUse;
    else delete merged.fairUse;
    out[plan] = merged;
  }
  return out;
}

function isCompleteFairUse(f: Partial<FairUseLimits>): f is FairUseLimits {
  return typeof f.windowHours === 'number' && typeof f.aiWordsPerWindow === 'number' && (f.mode === 'rules-only' || f.mode === 'block');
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

/**
 * Words a user's personal dictionary may hold on a plan: Free 100, Starter 5,000, Premium 50,000
 * (owner decision 2026-12-02; Premium is the plan with unlimited words). Roles that get Premium
 * (tester, admin, owner) and group members whose group gives a higher plan get that plan's number.
 * Group and per-user word limits do not change it.
 */
export function dictionaryWordLimit(plan: Plan): number {
  return DICTIONARY_WORDS_BY_PLAN[plan];
}
