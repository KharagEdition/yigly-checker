// ============================================
// What the top bar's usage popover and AI-tools notice show, from GET /v1/user/quota only.
//
// Two shapes, chosen by what the server sends:
//   - `quota.allowance` (server flag NEW_PLANS_ENABLED on): one row per counter and language, from
//     `allowance.counters[].approxLeft` (words / syllables, never units). AI tools have no separate
//     allowance there: they draw from the same counters.
//   - otherwise the old fields: `words` (one word allowance for both languages; a Tibetan syllable
//     counts `tibetanSyllableWeight` words), `words.extras` (Free's daily words for the AI tools) and
//     `words.fairUse` (Premium's rolling 5 h / 24 h AI windows).
// Pure functions: the component only renders what these return.
// ============================================

import type { Allowance, AllowanceCounter, QuotaResponse, WordUsage } from "./api-types";
import type { Locale, MessageKey } from "./i18n";
import { localDigits, localNumber } from "./numbers";

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** One line of the popover: what it is, how much is left, and whether it is used up. */
export interface UsageRow {
  id: string;
  label: string;
  value: string;
  /** Used up: drawn in the warning colour. */
  out: boolean;
}

export interface UsageBreakdown {
  rows: UsageRow[];
  /** "One allowance for both languages" and similar, under the rows. */
  notes: string[];
  /** "Daily limits reset at 05:30", "Monthly limits reset on 2027-01-01", "AI is back at 14:10". */
  resets: string[];
  /** Show "See plans" (not for Premium or unlimited accounts). */
  canUpgrade: boolean;
}

/** The top bar notice when the AI tools (Rewrite, Tone, Humanize, Translate, Write) are stopped. */
export type AiToolsNotice =
  | { kind: "usedUp"; text: string; upgrade: true }
  | { kind: "paused"; text: string; upgrade: false };

/** Old fields' fair-use status (Premium, unlimited words), when the server sends it. */
type FairUse = NonNullable<WordUsage["fairUse"]>;

function validTime(iso: unknown): Date | null {
  if (typeof iso !== "string") return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "05:30" (24-hour in Tibetan, the user's clock in English). */
export function resetClock(iso: unknown, locale: Locale): string {
  const d = validTime(iso);
  if (!d) return "";
  return locale === "bo"
    ? localDigits(locale, d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }))
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** "1 Jan" in English, "༢༠༢༧-༠༡-༠༡" in Tibetan (no month names to review). */
export function resetDate(iso: unknown, locale: Locale): string {
  const d = validTime(iso);
  if (!d) return "";
  if (locale === "bo") {
    const p = (n: number) => String(n).padStart(2, "0");
    return localDigits(locale, `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`);
  }
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}

/** Free (flag off): the daily words for the AI tools are used up. */
export function extrasUsedUp(usage: WordUsage | null): boolean {
  return !!usage?.extras?.isExceeded;
}

/** Premium: AI is paused by the fair-use window (checks fall back to the rules). */
export function fairUsePaused(usage: WordUsage | null): FairUse | null {
  const f = usage?.fairUse;
  return f && f.limited ? f : null;
}

/** The short top bar notice, or null while the AI tools still work. */
export function aiToolsNotice(usage: WordUsage | null, t: T, locale: Locale = "en"): AiToolsNotice | null {
  if (extrasUsedUp(usage)) return { kind: "usedUp", text: t("plan.ai.usedUpNotice"), upgrade: true };
  const f = fairUsePaused(usage);
  if (f) {
    const time = resetClock(f.resetAt, locale);
    return { kind: "paused", text: time ? t("plan.ai.pausedNotice", { time }) : t("plan.ai.pausedNoticeNoTime"), upgrade: false };
  }
  return null;
}

/** A server allowance with per-counter detail we can read (older servers send only the totals). */
function counters(a: Allowance | null): AllowanceCounter[] {
  if (!a || !Array.isArray(a.counters)) return [];
  return a.counters.filter((c) => c && typeof c.left === "number" && typeof c.period === "string" && c.approxLeft);
}

const PERIOD_LABEL = {
  en: { day: "plan.usage.englishToday", month: "plan.usage.englishMonth" },
  bo: { day: "plan.usage.tibetanToday", month: "plan.usage.tibetanMonth" },
} as const satisfies Record<"en" | "bo", Record<"day" | "month", MessageKey>>;

function leftValue(n: number, unit: "words" | "syllables", t: T, locale: Locale, approx: boolean): string {
  const key: MessageKey =
    unit === "words" ? (approx ? "plan.usage.wordsLeftApprox" : "plan.usage.wordsLeft") : approx ? "plan.usage.syllablesLeftApprox" : "plan.usage.syllablesLeft";
  return t(key, { n: localNumber(locale, Math.max(0, n)) });
}

function resetLines(periods: Array<{ period: "day" | "month"; resetAt: string }>, t: T, locale: Locale): string[] {
  const out: string[] = [];
  const day = periods.find((p) => p.period === "day" && validTime(p.resetAt));
  const month = periods.find((p) => p.period === "month" && validTime(p.resetAt));
  if (day) out.push(t("plan.usage.resetDay", { time: resetClock(day.resetAt, locale) }));
  if (month) out.push(t("plan.usage.resetMonth", { date: resetDate(month.resetAt, locale) }));
  return out;
}

function aiRow(usage: WordUsage | null, sharedWithAllowance: boolean, t: T, locale: Locale): UsageRow {
  const label = t("plan.usage.aiTools");
  const f = fairUsePaused(usage);
  if (f) {
    const time = resetClock(f.resetAt, locale);
    return { id: "ai", label, value: time ? t("plan.usage.aiPausedUntil", { time }) : t("plan.usage.aiPaused"), out: true };
  }
  const x = usage?.extras;
  if (x && !sharedWithAllowance) {
    return x.isExceeded
      ? { id: "ai", label, value: t("plan.usage.usedUp"), out: true }
      : { id: "ai", label, value: t("plan.usage.ofLeftToday", { n: localNumber(locale, x.remaining), limit: localNumber(locale, x.limit) }), out: false };
  }
  if (usage?.fairUse) return { id: "ai", label, value: t("plan.usage.aiFairUse", { hours: localNumber(locale, usage.fairUse.windowHours) }), out: false };
  return { id: "ai", label, value: usage?.limit === null ? t("plan.usage.unlimited") : t("plan.usage.aiFromWords"), out: false };
}

/**
 * The popover's rows. `allowance` must already be checked (plan-display validAllowance); pass null
 * while the server sends none.
 */
export function usageBreakdown(
  quota: Pick<QuotaResponse, "unlimited" | "plan"> | null,
  usage: WordUsage | null,
  allowance: Allowance | null,
  t: T,
  locale: Locale = "en",
): UsageBreakdown {
  const rows: UsageRow[] = [];
  const notes: string[] = [];
  let resets: string[] = [];
  const plan = allowance?.plan ?? quota?.plan;
  const unlimited = !allowance && (quota?.unlimited === true || usage?.limit === null);

  const list = counters(allowance);
  if (allowance && list.length > 0) {
    // New plans: one row per counter and language it serves, words for English, syllables for Tibetan.
    for (const lang of ["en", "bo"] as const) {
      for (const c of list) {
        if (c.language !== lang && c.language !== "all") continue;
        const n = lang === "en" ? c.approxLeft.englishWords : c.approxLeft.tibetanSyllables;
        if (typeof n !== "number") continue;
        // Exact for counters kept in words/syllables; "≈" where units or counted words are converted.
        const approx = c.unit === "units" || c.unit === "counted-words";
        rows.push({
          id: `${c.id}-${lang}`,
          label: t(PERIOD_LABEL[lang][c.period]),
          value: c.left <= 0 ? t("plan.usage.usedUp") : leftValue(n, lang === "en" ? "words" : "syllables", t, locale, approx),
          out: c.left <= 0,
        });
      }
    }
    rows.push(aiRow(usage, true, t, locale));
    if (allowance.shared) notes.push(t("plan.usage.sharedNote"));
    notes.push(t("plan.usage.aiSharesNote"));
    resets = resetLines(list, t, locale);
  } else if (allowance) {
    // An allowance without counters (older server): the totals only.
    rows.push({ id: "en", label: t("plan.usage.english"), value: leftValue(allowance.left.englishWords, "words", t, locale, true), out: allowance.left.englishWords <= 0 });
    rows.push({ id: "bo", label: t("plan.usage.tibetan"), value: leftValue(allowance.left.tibetanSyllables, "syllables", t, locale, true), out: allowance.left.tibetanSyllables <= 0 });
    rows.push(aiRow(usage, true, t, locale));
    if (allowance.shared) notes.push(t("plan.usage.sharedNote"));
  } else if (unlimited || !usage) {
    const value = usage || quota ? t("plan.usage.unlimited") : t("plan.loading");
    rows.push({ id: "en", label: t("plan.usage.english"), value, out: false });
    rows.push({ id: "bo", label: t("plan.usage.tibetan"), value, out: false });
    if (usage || quota) rows.push(aiRow(usage, false, t, locale));
  } else {
    // Old plans: one word allowance; a Tibetan syllable counts `tibetanSyllableWeight` words.
    const period = usage.period;
    const left = usage.remaining ?? 0;
    const weight = typeof usage.tibetanSyllableWeight === "number" && usage.tibetanSyllableWeight > 0 ? usage.tibetanSyllableWeight : 3;
    const out = usage.isExceeded || left <= 0;
    rows.push({
      id: "en",
      label: t(PERIOD_LABEL.en[period]),
      value: out ? t("plan.usage.usedUp") : t(period === "day" ? "plan.usage.ofLeftToday" : "plan.usage.ofLeftMonth", { n: localNumber(locale, left), limit: localNumber(locale, usage.limit ?? 0) }),
      out,
    });
    rows.push({
      id: "bo",
      label: t(PERIOD_LABEL.bo[period]),
      value: out ? t("plan.usage.usedUp") : leftValue(Math.floor(left / weight), "syllables", t, locale, true),
      out,
    });
    rows.push(aiRow(usage, false, t, locale));
    notes.push(t("plan.usage.sharedNote"));
    if (usage.extras) notes.push(t("plan.usage.extrasNote", { limit: localNumber(locale, usage.extras.limit) }));
    resets = resetLines([{ period, resetAt: usage.resetAt }], t, locale);
  }

  const f = fairUsePaused(usage);
  if (f && validTime(f.resetAt)) resets.push(t("plan.usage.resetAi", { time: resetClock(f.resetAt, locale) }));

  return { rows, notes, resets, canUpgrade: plan !== "premium" && !unlimited };
}
