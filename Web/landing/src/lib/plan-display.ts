// ============================================
// How plans and word usage are written for users.
// ============================================

import type { Plan, WordUsage } from "./api-types";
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
