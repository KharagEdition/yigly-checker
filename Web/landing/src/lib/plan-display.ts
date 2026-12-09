// ============================================
// How plans and word usage are written for users.
// ============================================

import type { Allowance, Plan, WordUsage } from "./api-types";
import type { MessageKey } from "./i18n";
import { localNumber } from "./numbers";
import type { Locale } from "./i18n";

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

const PLAN_KEY: Record<Plan, MessageKey> = {
  free: "plan.free",
  starter: "plan.starter",
  premium: "plan.premium",
};

/** English plan names, for places without the interface language. */
export const PLAN_LABEL: Record<Plan, string> = {
  free: "Free",
  starter: "Starter",
  premium: "Premium",
};

export function planName(plan: Plan, t: T): string {
  return t(PLAN_KEY[plan]);
}

/** "1,700 words left today", "Unlimited words", or "Loading…" before the server answers. */
export function wordsLeftText(usage: WordUsage | null, t?: T, locale: Locale = "en"): string {
  if (!t) {
    if (!usage) return "Loading…";
    if (usage.limit === null) return "Unlimited words";
    return `${localNumber("en", usage.remaining ?? 0)} words left ${usage.period === "day" ? "today" : "this month"}`;
  }
  if (!usage) return t("plan.loading");
  if (usage.limit === null) return t("plan.unlimited");
  return t(usage.period === "day" ? "plan.leftToday" : "plan.leftMonth", { n: localNumber(locale, usage.remaining ?? 0) });
}

/** 0–1 share of the period's words used; 0 for unlimited. */
export function usedShare(usage: WordUsage | null): number {
  if (!usage || usage.limit === null || usage.limit === 0) return 0;
  return Math.min(1, usage.used / usage.limit);
}

/** A server meter we can draw: the fields this page reads are numbers (an older server sends none). */
export function validAllowance(a: Allowance | null | undefined): Allowance | null {
  if (!a || typeof a.usedPercent !== "number" || typeof a.left?.englishWords !== "number" || typeof a.left?.tibetanSyllables !== "number") return null;
  return a;
}

/** "≈ 3,800 English words and 600 Tibetan syllables left" (or "or" when one allowance serves both). */
export function allowanceLeftText(a: Allowance, t: T, locale: Locale = "en"): string {
  return t(a.shared ? "plan.allowanceLeftOr" : "plan.allowanceLeftAnd", {
    en: localNumber(locale, a.left.englishWords),
    bo: localNumber(locale, a.left.tibetanSyllables),
  });
}

/** 0–1 share used, from the fullest counter. */
export function allowanceShare(a: Allowance): number {
  return Math.min(1, Math.max(0, a.usedPercent / 100));
}
