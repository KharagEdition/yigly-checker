// ============================================
// How plans and word usage are written for users.
// ============================================

import type { Plan, WordUsage } from "./api-types";
import { formatNumber } from "./words";

export const PLAN_LABEL: Record<Plan, string> = {
  free: "Free",
  starter: "Starter",
  premium: "Premium",
};

const PERIOD: Record<WordUsage["period"], string> = { day: "today", month: "this month" };

/** "1,700 words left today", "Unlimited words", or "Loading…" before the server answers. */
export function wordsLeftText(usage: WordUsage | null): string {
  if (!usage) return "Loading…";
  if (usage.limit === null) return "Unlimited words";
  return `${formatNumber(usage.remaining ?? 0)} words left ${PERIOD[usage.period]}`;
}

/** 0–1 share of the period's words used; 0 for unlimited. */
export function usedShare(usage: WordUsage | null): number {
  if (!usage || usage.limit === null || usage.limit === 0) return 0;
  return Math.min(1, usage.used / usage.limit);
}
