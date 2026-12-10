// ============================================
// The new plans on the website (docs/billing/PAYMENTS-PLAN.md §8), behind the web flag
// NEXT_PUBLIC_NEW_PLANS_ENABLED ("true" turns it on; the server's NEW_PLANS_ENABLED must be on too,
// or GET /v1/pricing answers 404 and the page keeps today's plans).
// ============================================

import { API_BASE_URL } from "./config";
import { localDigits } from "./numbers";
import type { Locale } from "./i18n";

/** Read on each call so tests can switch it; Next.js inlines the value at build time. */
export function newPlansEnabled(): boolean {
  return process.env.NEXT_PUBLIC_NEW_PLANS_ENABLED?.trim() === "true";
}

export type Billing = "monthly" | "quarterly" | "yearly";
export const BILLINGS: readonly Billing[] = ["monthly", "quarterly", "yearly"];

export interface Price {
  /** In the currency's minor unit (cents, paise). */
  perMonth: number;
  total: number;
}

/** GET /v1/pricing `data` (backend/src/domain/pricing.ts pricingFor). */
export interface Pricing {
  country: string | null;
  tier: "1" | "2" | "3" | "middle";
  currency: string;
  minorUnit: number;
  taxIncluded: boolean;
  billing: Record<Billing, { months: number; discountPercent: number }>;
  plans: Record<"starter" | "premium", Record<Billing, Price>>;
  sizes: {
    free: { englishWords: number; tibetanSyllables: number; a4Pages: { english: number; tibetan: number } };
    starter: {
      englishWords: number;
      tibetanSyllables: number;
      a4Pages: { english: number; tibetan: number };
      perDay: { englishWords: number; tibetanSyllables: number };
    };
    premium: { englishWordsPerDay: number; tibetanSyllablesPerMonth: number; a4Pages: { englishPerDay: number; tibetanPerMonth: number } };
  };
}

function isPricing(v: unknown): v is Pricing {
  const p = v as Pricing | null;
  return (
    !!p &&
    typeof p.currency === "string" &&
    /^[A-Z]{3}$/.test(p.currency) &&
    typeof p.minorUnit === "number" &&
    !!p.plans?.starter?.monthly &&
    !!p.plans?.premium?.yearly &&
    !!p.sizes?.free &&
    !!p.sizes?.starter &&
    !!p.sizes?.premium
  );
}

/** The prices for the visitor's country (decided by the server), or null if they can't be had. */
export async function fetchPricing(signal?: AbortSignal): Promise<Pricing | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/pricing`, { signal, credentials: "omit" });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: unknown };
    return isPricing(body?.data) ? body.data : null;
  } catch {
    return null;
  }
}

/** "$4", "$3.20", "₹149": whole amounts without decimals; Tibetan digits in Tibetan mode. */
export function formatMoney(minor: number, currency: string, minorUnit: number, locale: Locale): string {
  const amount = minor / minorUnit;
  const whole = Number.isInteger(amount);
  const s = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return locale === "bo" ? localDigits(locale, s.replace(/,/g, "")) : s;
}
