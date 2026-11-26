// The translation languages (one list for the website, the Windows app and this extension:
// shared/languages/languages.json; tests/unit/core/languages.test.ts keeps the copy equal).
// A code is the lower-case English name, which the backend takes as `targetLang`.

import data from "./languages.json";

export interface Language {
  code: string;
  name: string;
  nativeName: string;
  rtl?: boolean;
}

export const LANGUAGES: readonly Language[] = data.languages;
export const SUGGESTED: readonly string[] = data.suggested;

/** Codes earlier versions stored or sent (the six chips). Still accepted; they mean these languages. */
const LEGACY: Readonly<Record<string, string>> = { en: "english", bo: "tibetan", zh: "chinese", hi: "hindi", ne: "nepali", dz: "dzongkha" };

/** The i18n key that names a language in the UI language, for the six that have one. */
const LABEL_KEY: Readonly<Record<string, string>> = { english: "lang.en", tibetan: "lang.bo", chinese: "lang.zh", hindi: "lang.hi", nepali: "lang.ne", dzongkha: "lang.dz" };
export const labelKey = (code: string): string | null => LABEL_KEY[code] ?? null;

const BY_CODE = new Map(LANGUAGES.map((l) => [l.code, l]));

export const findLanguage = (code: string): Language | undefined => BY_CODE.get(code);

/** A language code on the list, from a current or an old code; null when it is neither. */
export function normalizeLang(code: unknown): string | null {
  if (typeof code !== "string") return null;
  if (BY_CODE.has(code)) return code;
  return Object.prototype.hasOwnProperty.call(LEGACY, code) ? (LEGACY[code] as string) : null;
}

/** Languages whose English or native name contains the query (case-insensitive); all when empty. */
export function filterLanguages(query: string): Language[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...LANGUAGES];
  return LANGUAGES.filter((l) => l.name.toLowerCase().includes(q) || l.nativeName.toLowerCase().includes(q));
}
