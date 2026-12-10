// Harness stand-in for src/contexts/AuthContext: a signed-in user, no Firebase, no backend sign-in.
import React from "react";
import type { Allowance, QuotaResponse, WordUsage } from "@/lib/api-types";

const params = new URLSearchParams(location.search);
const plan = (params.get("plan") ?? "free") as "free" | "starter" | "premium";
const reset = new Date("2026-12-01T00:00:00Z").toISOString();
const wordUsage: WordUsage =
  plan === "premium"
    ? { unit: "words", period: "month", used: 12400, limit: null, remaining: null, maxChars: 5000, resetAt: reset, isExceeded: false }
    : plan === "starter"
      ? { unit: "words", period: "month", used: 40000, limit: 200000, remaining: 160000, maxChars: 2000, resetAt: reset, isExceeded: false }
      : { unit: "words", period: "day", used: 1200, limit: 5000, remaining: 3800, maxChars: 500, resetAt: reset, isExceeded: false, extras: { used: 50, limit: 200, remaining: 150, isExceeded: false } };

// ?quota= one of the top bar usage cases (the usage popover and AI tools notice, PR usage-header):
//   ai-out (Free, AI words used up) · paused (Premium fair-use pause) · admin (unlimited, no fair use)
//   new-free · new-starter · new-premium (NEW_PLANS_ENABLED on: quota.allowance with counters)
const quotaCase = params.get("quota");
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const nextDay = (() => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
})();
const nextMonth = (() => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
})();
if (wordUsage.period === "day") wordUsage.resetAt = nextDay;
else wordUsage.resetAt = nextMonth;
if (plan === "premium") wordUsage.fairUse = { limited: false, windowHours: 5, resetAt: null };
if (quotaCase === "ai-out" && wordUsage.extras) {
  Object.assign(wordUsage, { used: 330, remaining: 4670 });
  wordUsage.extras = { used: 200, limit: 200, remaining: 0, isExceeded: true };
}
if (quotaCase === "paused") wordUsage.fairUse = { limited: true, windowHours: 5, resetAt: inHours(2.2) };
if (quotaCase === "admin") delete wordUsage.fairUse;
const counter = (c: Record<string, unknown>) => ({ used: 0, limit: 0, left: 0, resetAt: nextDay, approxLeft: { a4Pages: {} }, ...c });
const allowances: Record<string, Allowance> = {
  "new-free": {
    plan: "free", shared: false, usedPercent: 40, left: { englishWords: 3000, tibetanSyllables: 600, a4Pages: { english: 6, tibetan: 2 } },
    counters: [
      counter({ id: "free-english-day", language: "en", period: "day", unit: "words", used: 2000, limit: 5000, left: 3000, approxLeft: { englishWords: 3000, a4Pages: {} } }),
      counter({ id: "free-tibetan-day", language: "bo", period: "day", unit: "syllables", used: 400, limit: 1000, left: 600, approxLeft: { tibetanSyllables: 600, a4Pages: {} } }),
    ],
  } as Allowance,
  "new-starter": {
    plan: "starter", shared: true, usedPercent: 50, left: { englishWords: 100000, tibetanSyllables: 8333, a4Pages: { english: 200, tibetan: 27 } },
    counters: [
      counter({ id: "starter-month", language: "all", period: "month", unit: "units", used: 1000000, limit: 3000000, left: 2000000, resetAt: nextMonth, approxLeft: { englishWords: 2000000, tibetanSyllables: 166666, a4Pages: {} } }),
      counter({ id: "starter-day", language: "all", period: "day", unit: "units", used: 100000, limit: 200000, left: 100000, approxLeft: { englishWords: 100000, tibetanSyllables: 8333, a4Pages: {} } }),
    ],
  } as Allowance,
  "new-premium": {
    plan: "premium", shared: false, usedPercent: 12, left: { englishWords: 490000, tibetanSyllables: 590000, a4Pages: { english: 980, tibetan: 1966 } },
    counters: [
      counter({ id: "premium-english-day", language: "en", period: "day", unit: "words", used: 10000, limit: 500000, left: 490000, approxLeft: { englishWords: 490000, a4Pages: {} } }),
      counter({ id: "premium-tibetan-month", language: "bo", period: "month", unit: "counted-words", used: 230000, limit: 2000000, left: 1770000, resetAt: nextMonth, approxLeft: { tibetanSyllables: 590000, a4Pages: {} } }),
    ],
  } as Allowance,
};
const allowance = quotaCase ? allowances[quotaCase] : undefined;
if (allowance) delete wordUsage.extras;
const quota = {
  plan,
  unlimited: wordUsage.limit === null,
  words: wordUsage,
  ...(allowance ? { allowance } : {}),
} as unknown as QuotaResponse;

const value = {
  user: { uid: "harness-user", email: "tenzin@example.com", name: "Tenzin Dolma", picture: "", tier: plan === "premium" ? "paid" : "free" },
  isAuthenticated: true,
  isLoading: false,
  isSigningIn: false,
  accessToken: `${plan}-token`,
  refreshToken: null,
  quota,
  hasQuotaRemaining: true,
  tier: plan === "premium" ? "paid" : "free",
  plan,
  wordUsage,
  signIn: async () => {},
  signOut: async () => {},
  refreshQuota: async () => {},
  noteWordsUsed: () => {},
};

export const AuthContext = React.createContext(value);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useAuth(): any {
  return value;
}
