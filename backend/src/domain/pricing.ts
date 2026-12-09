/**
 * Website prices by country (docs/billing/PAYMENTS-PLAN.md §8.5, decided 2026-12-09). One table, read
 * by the public `GET /v1/pricing` for the website's pricing page. Prices are set by hand per currency
 * (₹88 = $1 was the guide), never converted live. Shown per month; tax is added at checkout (§8.7).
 *
 * What a buyer pays is decided by the country of the card or bank at checkout, not by the country used
 * here (a VPN changes the price shown, not the price paid). Pure module: no database imports.
 */
import {
  A4_ENGLISH_WORDS,
  A4_TIBETAN_SYLLABLES,
  TIBETAN_SYLLABLE_WORDS,
  unitsPerSyllable,
  type AllowanceConfig,
} from './allowance';

export type PriceTier = '1' | '2' | '3' | 'middle';
export type Billing = 'monthly' | 'quarterly' | 'yearly';
export type PaidPlan = 'starter' | 'premium';

/** Months each way of paying covers, and its discount on the monthly price (§8.9: 20% and 50%). */
export const BILLING: Record<Billing, { months: 1 | 3 | 12; discountPercent: number }> = {
  monthly: { months: 1, discountPercent: 0 },
  quarterly: { months: 3, discountPercent: 20 },
  yearly: { months: 12, discountPercent: 50 },
};

/** A price in the currency's minor unit (cents, paise): per month, and the total charged. */
export interface Price {
  perMonth: number;
  total: number;
}

export interface TierPrices {
  currency: 'USD' | 'INR';
  plans: Record<PaidPlan, Record<Billing, Price>>;
}

const p = (perMonth: number, months: number, total = perMonth * months): Price => ({ perMonth, total });

/** The table in §8.5, exactly. Yearly India totals are rounded by hand (₹899, ₹2,099). */
export const PRICE_TABLE: Record<PriceTier, TierPrices> = {
  '1': {
    currency: 'USD',
    plans: {
      starter: { monthly: p(400, 1), quarterly: p(320, 3), yearly: p(200, 12) },
      premium: { monthly: p(1000, 1), quarterly: p(800, 3), yearly: p(500, 12) },
    },
  },
  '2': {
    currency: 'INR',
    plans: {
      starter: { monthly: p(14900, 1), quarterly: p(11900, 3), yearly: p(7500, 12, 89900) },
      premium: { monthly: p(34900, 1), quarterly: p(27900, 3), yearly: p(17500, 12, 209900) },
    },
  },
  '3': {
    currency: 'USD',
    plans: {
      starter: { monthly: p(150, 1), quarterly: p(120, 3), yearly: p(75, 12) },
      premium: { monthly: p(350, 1), quarterly: p(280, 3), yearly: p(175, 12) },
    },
  },
  middle: {
    currency: 'USD',
    plans: {
      starter: { monthly: p(200, 1), quarterly: p(160, 3), yearly: p(100, 12) },
      premium: { monthly: p(500, 1), quarterly: p(400, 3), yearly: p(250, 12) },
    },
  },
};

const EU = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'];
const GULF = ['AE', 'SA', 'QA', 'KW', 'BH', 'OM'];

/**
 * Countries by tier (ISO 3166-1 alpha-2). Everyone not listed is in the middle tier. Tier 3 lists only
 * the countries §8.5 names; "other lower-income countries" are not chosen yet (owner to decide).
 */
export const TIER_COUNTRIES: Record<Exclude<PriceTier, 'middle'>, readonly string[]> = {
  '1': ['US', 'CA', 'GB', ...EU, 'CH', 'AU', 'NZ', 'JP', 'TW', 'HK', 'SG', 'KR', ...GULF, 'CN'],
  '2': ['IN'],
  '3': ['NP', 'BT', 'BD', 'LK', 'MN'],
};

const BY_COUNTRY = new Map<string, PriceTier>(
  (Object.entries(TIER_COUNTRIES) as Array<[PriceTier, readonly string[]]>).flatMap(([tier, cs]) => cs.map((c) => [c, tier] as const)),
);

/** Codes a CDN sends for "unknown" (XX) and Tor (T1): no country. */
const NOT_A_COUNTRY = new Set(['XX', 'T1']);

/** A two-letter country code, upper-cased, or null when it is not one. */
export function normalizeCountry(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(v) && !NOT_A_COUNTRY.has(v) ? v : null;
}

export function tierForCountry(country: string | null): PriceTier {
  return (country && BY_COUNTRY.get(country)) || 'middle';
}

/**
 * What each plan holds, in what users see (§8.2–8.3): English words, Tibetan syllables and A4 pages.
 * Starter's one allowance is shown both ways ("3 M English words or 100,000 Tibetan syllables").
 */
export function planSizes(cfg: AllowanceConfig) {
  const pages = (words: number, syllables: number) => ({
    english: Math.floor(words / A4_ENGLISH_WORDS),
    tibetan: Math.floor(syllables / A4_TIBETAN_SYLLABLES),
  });
  const freeSyl = cfg.free.tibetanUnit === 'syllables' ? cfg.free.tibetanPerDay : Math.floor(cfg.free.tibetanPerDay / TIBETAN_SYLLABLE_WORDS);
  const perSyl = unitsPerSyllable(cfg.tibetanWeight);
  const starterMonthSyl = Math.floor(cfg.starter.unitsPerMonth / perSyl);
  const premiumMonthSyl = Math.round(cfg.premium.tibetanCountedWordsPerMonth / TIBETAN_SYLLABLE_WORDS);
  return {
    free: {
      period: 'day' as const,
      shared: false,
      englishWords: cfg.free.englishWordsPerDay,
      tibetanSyllables: freeSyl,
      a4Pages: pages(cfg.free.englishWordsPerDay, freeSyl),
    },
    starter: {
      period: 'month' as const,
      shared: true,
      englishWords: cfg.starter.unitsPerMonth,
      tibetanSyllables: starterMonthSyl,
      a4Pages: pages(cfg.starter.unitsPerMonth, starterMonthSyl),
      perDay: { englishWords: cfg.starter.unitsPerDay, tibetanSyllables: Math.floor(cfg.starter.unitsPerDay / perSyl) },
    },
    premium: {
      shared: false,
      unlimited: true,
      englishWordsPerDay: cfg.premium.englishWordsPerDay,
      tibetanSyllablesPerMonth: premiumMonthSyl,
      a4Pages: { englishPerDay: Math.floor(cfg.premium.englishWordsPerDay / A4_ENGLISH_WORDS), tibetanPerMonth: Math.floor(premiumMonthSyl / A4_TIBETAN_SYLLABLES) },
    },
  };
}

export type CountrySource = 'query' | 'header' | 'ip' | 'none';

/** The public pricing answer: no user data, the same for everyone in a country. */
export function pricingFor(country: string | null, source: CountrySource, cfg: AllowanceConfig) {
  const tier = tierForCountry(country);
  const { currency, plans } = PRICE_TABLE[tier];
  return {
    country,
    countrySource: source,
    tier,
    currency,
    /** Prices are in the currency's minor unit (cents, paise). */
    minorUnit: 100,
    taxIncluded: false,
    billing: BILLING,
    plans,
    sizes: planSizes(cfg),
  };
}
