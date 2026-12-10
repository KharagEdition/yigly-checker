// The new plans' meter: English words and Tibetan syllables left, from GET /v1/user/quota's
// `quota.allowance`. The server sends it only while the new plans are on; without it the app
// shows the words used, as before. Same wording as the website (Web/landing/src/lib/plan-display.ts).

import { type Locale, localNumber, translate } from "./i18n";

export interface Allowance {
  plan?: string;
  /** true: one allowance for both languages ("or"); false: each language has its own ("and"). */
  shared: boolean;
  /** The fullest counter, 0–100. */
  usedPercent: number;
  left: { englishWords: number; tibetanSyllables: number };
}

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** A meter we can draw, or null (absent, or an older/odd server answer). */
export function validAllowance(a: unknown): Allowance | null {
  if (!a || typeof a !== "object") return null;
  const v = a as { shared?: unknown; usedPercent?: unknown; left?: { englishWords?: unknown; tibetanSyllables?: unknown } | null };
  if (!isCount(v.usedPercent) || !v.left || typeof v.left !== "object") return null;
  if (!isCount(v.left.englishWords) || !isCount(v.left.tibetanSyllables)) return null;
  return a as Allowance;
}

/** "≈ 3,800 English words and 600 Tibetan syllables left" ("or" when one allowance serves both). */
export function allowanceLeftText(a: Allowance, locale: Locale = "en"): string {
  return translate(locale, a.shared === true ? "plan.allowanceLeftOr" : "plan.allowanceLeftAnd", {
    en: localNumber(locale, Math.max(0, Math.floor(a.left.englishWords))),
    bo: localNumber(locale, Math.max(0, Math.floor(a.left.tibetanSyllables))),
  });
}

/** 0–1 share used, from the fullest counter. */
export function allowanceShare(a: Allowance): number {
  return Math.min(1, Math.max(0, a.usedPercent / 100));
}
