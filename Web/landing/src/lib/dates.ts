// ============================================
// Dates in the interface language (docs/design/TIBETAN-TYPOGRAPHY.md, rule 9).
// English uses the browser's format; Tibetan writes the month and day as numbers with Tibetan words,
// so an English month name ("April") never shows in the Tibetan interface:
//   day   → ཟླ་ 11 ཚེས་ 30
//   month → སྤྱི་ལོ་ 2026 ཟླ་ 11
//   full  → སྤྱི་ལོ་ 2026 ཟླ་ 11 ཚེས་ 30
// Western digits, as for every other number in the apps.
// ============================================

import type { Locale } from "./i18n";

export type DateStyle = "day" | "month" | "full";

export interface DateOptions {
  /** IANA zone; "UTC" for a build date, so every visitor sees the same day. Default: the browser's. */
  timeZone?: string;
}

function parts(date: Date, timeZone?: string): { y: number; m: number; d: number } {
  const f = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) };
}

export function formatDate(date: Date | string | number, locale: Locale, style: DateStyle, opts: DateOptions = {}): string {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const { timeZone } = opts;
  if (locale === "bo") {
    const { y, m, d: day } = parts(d, timeZone);
    if (style === "day") return `ཟླ་ ${m} ཚེས་ ${day}`;
    if (style === "month") return `སྤྱི་ལོ་ ${y} ཟླ་ ${m}`;
    return `སྤྱི་ལོ་ ${y} ཟླ་ ${m} ཚེས་ ${day}`;
  }
  if (style === "day") return d.toLocaleDateString(undefined, { timeZone, month: "short", day: "numeric" });
  if (style === "month") return d.toLocaleDateString(undefined, { timeZone, month: "long", year: "numeric" });
  // "30 Nov 2026": day first, unambiguous for readers in India, Nepal, Europe and the US alike.
  return d.toLocaleDateString("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" });
}
