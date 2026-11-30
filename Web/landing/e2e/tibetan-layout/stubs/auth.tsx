// Harness stand-in for src/contexts/AuthContext: a signed-in user, no Firebase, no backend sign-in.
import React from "react";
import type { WordUsage } from "@/lib/api-types";

const params = new URLSearchParams(location.search);
const plan = (params.get("plan") ?? "free") as "free" | "starter" | "premium";
const reset = new Date("2026-12-01T00:00:00Z").toISOString();
const wordUsage: WordUsage =
  plan === "premium"
    ? { unit: "words", period: "month", used: 12400, limit: null, remaining: null, maxChars: 5000, resetAt: reset, isExceeded: false }
    : plan === "starter"
      ? { unit: "words", period: "month", used: 40000, limit: 200000, remaining: 160000, maxChars: 2000, resetAt: reset, isExceeded: false }
      : { unit: "words", period: "day", used: 1200, limit: 5000, remaining: 3800, maxChars: 500, resetAt: reset, isExceeded: false, extras: { used: 50, limit: 200, remaining: 150, isExceeded: false } };

const value = {
  user: { uid: "harness-user", email: "tenzin@example.com", name: "Tenzin Dolma", picture: "", tier: plan === "premium" ? "paid" : "free" },
  isAuthenticated: true,
  isLoading: false,
  isSigningIn: false,
  accessToken: `${plan}-token`,
  refreshToken: null,
  quota: null,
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
