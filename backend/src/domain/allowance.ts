/**
 * The new plans' allowance (docs/billing/PAYMENTS-PLAN.md §8.2–8.3), used only while the server flag
 * `NEW_PLANS_ENABLED` is on. With it off, domain/plans.ts word limits apply exactly as before.
 *
 * Counted in **units**: 1 English (or other non-Tibetan) word = 1 unit; 1 Tibetan syllable =
 * 3 × `tibetanWeight` units. Users never see units: they see English words, Tibetan syllables and
 * A4 pages.
 *
 *   Free     5,000 English words a day, plus its own 1,000 Tibetan syllables a day
 *   Starter  3,000,000 units a month, at most 200,000 units a day
 *   Premium  unlimited, but English at most 500,000 words a day and Tibetan at most 2,000,000
 *            counted words (= syllables × 3) a month; the 5-hour fair use (domain/fair-use.ts) stays
 *
 * Usage is stored raw (English words and Tibetan syllables per day and month), so changing the
 * weight changes how much Tibetan fits from that moment on, never what was used.
 *
 * Every number is a setting (`config/settings.allowance`, admin panel). Decided 2026-12-09 (§8.9
 * items 10–11): Tibetan weight 4 (it started at 10) and Free's 1,000 Tibetan counted in syllables; both
 * stay settings so they can change without a deploy. Pure module: no database imports.
 */

import { periodResetAt, type Plan, type UsagePeriod } from './plans';
import { TIBETAN_WORD_WEIGHT } from '../utils/word-count';

/** One Tibetan syllable counts as this many words before the weight (utils/word-count.ts). */
export const TIBETAN_SYLLABLE_WORDS = TIBETAN_WORD_WEIGHT;

export type TibetanFreeUnit = 'syllables' | 'counted-words';

export interface AllowanceConfig {
  /** 1 Tibetan syllable = 3 × this many units. Default 4 (§8.9 item 10; it started at 10). */
  tibetanWeight: number;
  free: {
    englishWordsPerDay: number;
    /** Tibetan per day, in `tibetanUnit`. */
    tibetanPerDay: number;
    /** What `tibetanPerDay` counts: syllables (the doc's reading) or counted words (syllables × 3). */
    tibetanUnit: TibetanFreeUnit;
  };
  starter: { unitsPerMonth: number; unitsPerDay: number };
  premium: { englishWordsPerDay: number; tibetanCountedWordsPerMonth: number };
}

export const DEFAULT_ALLOWANCE: AllowanceConfig = {
  tibetanWeight: 4,
  free: { englishWordsPerDay: 5_000, tibetanPerDay: 1_000, tibetanUnit: 'syllables' },
  starter: { unitsPerMonth: 3_000_000, unitsPerDay: 200_000 },
  premium: { englishWordsPerDay: 500_000, tibetanCountedWordsPerMonth: 2_000_000 },
};

export type StoredAllowance = Partial<{
  tibetanWeight: number;
  free: Partial<AllowanceConfig['free']>;
  starter: Partial<AllowanceConfig['starter']>;
  premium: Partial<AllowanceConfig['premium']>;
}>;

/** Fill any field missing from the stored setting with the default. */
export function mergeAllowance(stored?: StoredAllowance | null): AllowanceConfig {
  return {
    tibetanWeight: stored?.tibetanWeight ?? DEFAULT_ALLOWANCE.tibetanWeight,
    free: { ...DEFAULT_ALLOWANCE.free, ...(stored?.free ?? {}) },
    starter: { ...DEFAULT_ALLOWANCE.starter, ...(stored?.starter ?? {}) },
    premium: { ...DEFAULT_ALLOWANCE.premium, ...(stored?.premium ?? {}) },
  };
}

/** A request's text, split by language: non-Tibetan words and Tibetan syllables. */
export interface LangSplit {
  en: number;
  bo: number;
}

/** Raw usage for the allowance: English words and Tibetan syllables, this UTC day and month. */
export interface LangCounts {
  enToday: number;
  enMonth: number;
  boToday: number;
  boMonth: number;
}

export const EMPTY_LANG_COUNTS: LangCounts = { enToday: 0, enMonth: 0, boToday: 0, boMonth: 0 };

/** Units for some English words and Tibetan syllables. */
export function unitsFor(en: number, boSyllables: number, tibetanWeight: number): number {
  return en + boSyllables * TIBETAN_SYLLABLE_WORDS * tibetanWeight;
}

/** Units one Tibetan syllable costs. */
export function unitsPerSyllable(tibetanWeight: number): number {
  return TIBETAN_SYLLABLE_WORDS * tibetanWeight;
}

export type CounterId =
  | 'free-english-day'
  | 'free-tibetan-day'
  | 'starter-day'
  | 'starter-month'
  | 'premium-english-day'
  | 'premium-tibetan-month';

/**
 * One meter. `unit` says what `used`/`limit` count: English words, Tibetan syllables, Tibetan counted
 * words (syllables × 3) or units (Starter's shared allowance). `language` says which text draws from it.
 */
export interface AllowanceCounter {
  id: CounterId;
  language: 'en' | 'bo' | 'all';
  period: UsagePeriod;
  unit: 'words' | 'syllables' | 'counted-words' | 'units';
  used: number;
  limit: number;
  left: number;
  resetAt: string;
}

function counter(id: CounterId, language: AllowanceCounter['language'], period: UsagePeriod, unit: AllowanceCounter['unit'], used: number, limit: number, now: Date): AllowanceCounter {
  return { id, language, period, unit, used, limit, left: Math.max(0, limit - used), resetAt: periodResetAt(period, now) };
}

/** The counters a plan has under the new allowance, with what is used and left. */
export function allowanceCounters(plan: Plan, cfg: AllowanceConfig, c: LangCounts, now = new Date()): AllowanceCounter[] {
  const w = cfg.tibetanWeight;
  if (plan === 'free') {
    const counted = cfg.free.tibetanUnit === 'counted-words';
    return [
      counter('free-english-day', 'en', 'day', 'words', c.enToday, cfg.free.englishWordsPerDay, now),
      counter('free-tibetan-day', 'bo', 'day', counted ? 'counted-words' : 'syllables', counted ? c.boToday * TIBETAN_SYLLABLE_WORDS : c.boToday, cfg.free.tibetanPerDay, now),
    ];
  }
  if (plan === 'starter') {
    return [
      counter('starter-month', 'all', 'month', 'units', unitsFor(c.enMonth, c.boMonth, w), cfg.starter.unitsPerMonth, now),
      counter('starter-day', 'all', 'day', 'units', unitsFor(c.enToday, c.boToday, w), cfg.starter.unitsPerDay, now),
    ];
  }
  return [
    counter('premium-english-day', 'en', 'day', 'words', c.enToday, cfg.premium.englishWordsPerDay, now),
    counter('premium-tibetan-month', 'bo', 'month', 'counted-words', c.boMonth * TIBETAN_SYLLABLE_WORDS, cfg.premium.tibetanCountedWordsPerMonth, now),
  ];
}

/** Does this request's text draw from the counter? */
function draws(counter: AllowanceCounter, split: LangSplit): boolean {
  if (counter.language === 'en') return split.en > 0;
  if (counter.language === 'bo') return split.bo > 0;
  return split.en + split.bo > 0;
}

/**
 * The first used-up counter this request draws from, or null if it may run. Like the old word limit,
 * the request that crosses a limit still runs; the next one is refused. Text in a language whose
 * counter is used up is refused even when mixed with the other language.
 */
export function exhaustedCounter(counters: AllowanceCounter[], split: LangSplit): AllowanceCounter | null {
  // A text with no countable words (only punctuation or emoji) still runs the model: refused when any
  // counter is used up, as the old single limit did.
  const none = split.en + split.bo === 0;
  return counters.find((c) => (none || draws(c, split)) && c.used >= c.limit) ?? null;
}

const fmt = (n: number) => n.toLocaleString('en-US');

/** What the user is told when a counter is used up: words or syllables, never units. */
export function exhaustedMessage(c: AllowanceCounter): string {
  const when = c.period === 'day' ? 'today' : 'this month';
  const again = 'Try again when it resets, or upgrade your plan. Rule-based checks still work.';
  switch (c.id) {
    case 'free-english-day':
      return `You have used today's ${fmt(c.limit)} English words. ${again}`;
    case 'free-tibetan-day':
      return c.unit === 'syllables'
        ? `You have used today's ${fmt(c.limit)} Tibetan syllables. ${again}`
        : `You have used today's Tibetan allowance (about ${fmt(Math.round(c.limit / TIBETAN_SYLLABLE_WORDS))} syllables). ${again}`;
    case 'starter-day':
    case 'starter-month':
      return `You have used ${when}'s allowance. ${again}`;
    case 'premium-english-day':
      return `You have reached today's limit of ${fmt(c.limit)} English words. AI checks for English are back when it resets. Rule-based checks still work.`;
    case 'premium-tibetan-month':
      return `You have reached this month's Tibetan limit (about ${fmt(Math.round(c.limit / TIBETAN_SYLLABLE_WORDS))} syllables). AI checks for Tibetan are back when it resets. Rule-based checks still work.`;
  }
}
