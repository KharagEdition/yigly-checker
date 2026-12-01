// UI text in English and Tibetan (plan §8). The language follows the browser, with an override in
// options. Not chrome.i18n: that cannot be overridden per user. A Tibetan entry that is missing
// falls back to English.

import type { UiLang } from "../settings";
import { bo } from "./bo";
import { en, type MessageKey } from "./en";

export type Lang = "en" | "bo";
export type { MessageKey };

const TABLES: Record<Lang, Partial<Record<MessageKey, string>>> = { en, bo };

let current: Lang = "en";

/** The language to show: the user's choice, else Tibetan when the browser's language is Tibetan. */
export function resolveLang(setting: UiLang, browserLangs: readonly string[]): Lang {
  if (setting === "en" || setting === "bo") return setting;
  return browserLangs.some((l) => l.toLowerCase().split("-")[0] === "bo") ? "bo" : "en";
}

export function setLang(lang: Lang): void {
  current = lang;
}

export function getLang(): Lang {
  return current;
}

/**
 * The text for `key` with {placeholders} filled in. Values are inserted as text, never as HTML. A number
 * is a count the UI shows, so Tibetan gets Tibetan digits; a string (a site, a word, a version) is
 * inserted as it is.
 */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const s = TABLES[current][key] ?? en[key];
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, name: string) => {
    if (!(name in vars)) return m;
    const v = vars[name];
    return typeof v === "number" && current === "bo" ? num(v) : String(v);
  });
}

/** The digits of a string the UI built itself (a date, a time, "99+"): Tibetan digits in Tibetan. */
export function localDigits(s: string, lang: Lang = current): string {
  return lang === "bo" ? s.replace(/[0-9]/g, (d) => String.fromCharCode(0x0f20 + Number(d))) : s;
}

/**
 * A count or limit, as the desktop app and the website write it (docs/design/TIBETAN-TYPOGRAPHY.md §6):
 * "1,250" in English, "༡༢༥༠" (Tibetan digits, no commas) in Tibetan.
 */
export function num(n: number, lang: Lang = current): string {
  const s = n.toLocaleString("en-US");
  return lang === "bo" ? localDigits(s.replace(/,/g, ""), lang) : s;
}

/** Applies the language to an extension page's <html lang>. */
export function applyToDocument(doc: Document): void {
  doc.documentElement.lang = current;
}
