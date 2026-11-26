// The translation languages: the one shared list (shared/languages/languages.json, copied here;
// languages.test.ts fails when the copy differs). A language's `code` is what the server takes as
// the target: the lower-case English name.

import data from "./languages.json";

export type Language = { code: string; name: string; nativeName: string; rtl?: boolean };

export const ALL_LANGUAGES: Language[] = data.languages;
export const SUGGESTED: string[] = data.suggested;

export function languageName(code: string): string {
  return ALL_LANGUAGES.find((l) => l.code === code)?.name ?? code;
}

/** Languages whose English or native name contains `query` (case-insensitive). */
export function filterLanguages(query: string): Language[] {
  const q = query.trim().toLowerCase();
  if (!q) return ALL_LANGUAGES;
  return ALL_LANGUAGES.filter((l) => l.name.toLowerCase().includes(q) || l.nativeName.toLowerCase().includes(q));
}
