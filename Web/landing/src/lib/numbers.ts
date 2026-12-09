// ============================================
// Numbers in the interface language (docs/design/TIBETAN-TYPOGRAPHY.md §6), as the desktop app
// does (Desktop/src/lib/i18n.tsx localNumber): Tibetan mode writes Tibetan digits (༠-༩) without
// thousands commas; English is unchanged. Only for what the interface itself writes: never for
// typed text, names, email addresses, URLs, version strings or values code reads.
// ============================================

import type { Locale } from "./i18n";

/** The digits of a string the interface built itself (a date, a time, a price, a size). */
export function localDigits(locale: Locale, s: string): string {
  return locale === "bo" ? s.replace(/[0-9]/g, (d) => String.fromCharCode(0x0f20 + Number(d))) : s;
}

/** A count or limit: "1,250" in English, "༡༢༥༠" in Tibetan. */
export function localNumber(locale: Locale, n: number): string {
  const s = n.toLocaleString("en-US");
  return locale === "bo" ? localDigits(locale, s.replace(/,/g, "")) : s;
}
