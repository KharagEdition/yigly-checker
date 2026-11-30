// The personal dictionary in the windows: the words people see, and what each refusal says. The
// list itself lives in the Rust core (src-tauri/src/dictionary_store.rs); a word is checked there,
// with the same rules as the backend (shared/rule-fixtures/dictionary.json).

import { type Locale, localNumber, type MessageKey, translate } from "./i18n";

/** Words in one dictionary, on every plan (DICTIONARY_LIMITS.maxWords). */
export const MAX_WORDS = 1000;

/** Why a word was refused (the core's and the backend's codes), as a sentence. */
export const PROBLEM_CODES = ["empty", "too_long", "has_space", "mixed_script", "unsupported_character", "no_letter", "too_many_syllables", "list_full"] as const;

function problem(code: string, locale: Locale): string | undefined {
  if (!(PROBLEM_CODES as readonly string[]).includes(code)) return undefined;
  const max = locale === "bo" ? String(MAX_WORDS) : MAX_WORDS.toLocaleString("en");
  return translate(locale, `dict.problem.${code}` as MessageKey, { max });
}

/** The English sentences, by problem code. */
export const PROBLEM_TEXT: Record<string, string> = Object.fromEntries(PROBLEM_CODES.map((c) => [c, problem(c, "en")!]));

/** A refusal from a dictionary command as a sentence (an unknown error as itself; the caller may pass it through coreText). */
export function problemText(e: unknown, locale: Locale = "en"): string {
  const code = typeof e === "string" ? e : e instanceof Error ? e.message : "";
  return problem(code, locale) ?? (code ? code : translate(locale, "core.failed"));
}

/** "12 / 1,000". */
export function countLabel(n: number, max = MAX_WORDS, locale: Locale = "en"): string {
  return `${localNumber(locale, n)} / ${localNumber(locale, max)}`;
}

/** The words that contain `query` (English case does not matter), in list order. */
export function searchWords(words: readonly string[], query: string): string[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [...words];
  return words.filter((w) => w.toLocaleLowerCase().includes(q));
}

/** Tibetan script: shown in the Tibetan font. */
export function isTibetanWord(word: string): boolean {
  return /[ༀ-࿿]/.test(word);
}
