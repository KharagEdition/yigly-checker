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

/** The text for `key` with {placeholders} filled in. Values are inserted as text, never as HTML. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const s = TABLES[current][key] ?? en[key];
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

/** Numbers with thousands separators; Western digits in both languages, as on the website. */
export function num(n: number): string {
  return n.toLocaleString("en-US");
}

/** Applies the language to an extension page's <html lang>. */
export function applyToDocument(doc: Document): void {
  doc.documentElement.lang = current;
}
