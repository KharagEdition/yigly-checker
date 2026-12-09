// The personal dictionary in the windows: the words people see, and what each refusal says. The
// list itself lives in the Rust core (src-tauri/src/dictionary_store.rs); a word is checked there,
// with the same rules as the backend (shared/rule-fixtures/dictionary.json).

import { type Locale, localNumber, type MessageKey, translate } from "./i18n";

/**
 * The account's word limit before the server has said, and signed out (the Free plan's:
 * DICTIONARY_LIMITS.defaultMaxWords). The real one comes from the core: `dictionary_list`'s `max`,
 * and a `list_full:<limit>` refusal (Free 100, Starter 5,000, Premium 50,000).
 */
export const DEFAULT_MAX_WORDS = 100;

/** Why a word was refused (the core's and the backend's codes), as a sentence. */
export const PROBLEM_CODES = ["empty", "too_long", "has_space", "mixed_script", "unsupported_character", "no_letter", "too_many_syllables", "list_full"] as const;

function problem(code: string, locale: Locale, limit: number): string | undefined {
  // The core sends `list_full:<the account's limit>`.
  const full = /^list_full:(\d+)$/.exec(code);
  if (full) {
    code = "list_full";
    limit = Number(full[1]);
  }
  if (!(PROBLEM_CODES as readonly string[]).includes(code)) return undefined;
  const max = locale === "bo" ? String(limit) : limit.toLocaleString("en");
  return translate(locale, `dict.problem.${code}` as MessageKey, { max });
}

/** The English sentences, by problem code (`list_full` with the default limit). */
export const PROBLEM_TEXT: Record<string, string> = Object.fromEntries(PROBLEM_CODES.map((c) => [c, problem(c, "en", DEFAULT_MAX_WORDS)!]));

/**
 * A refusal from a dictionary command as a sentence (an unknown error as itself; the caller may
 * pass it through coreText). `list_full:<limit>` says the account's limit; a bare `list_full` says `limit`.
 */
export function problemText(e: unknown, locale: Locale = "en", limit = DEFAULT_MAX_WORDS): string {
  const code = typeof e === "string" ? e : e instanceof Error ? e.message : "";
  return problem(code, locale, limit) ?? (code ? code : translate(locale, "core.failed"));
}

/** "12 / 5,000" against the account's limit; over it after a downgrade: "120 / 100". */
export function countLabel(n: number, max = DEFAULT_MAX_WORDS, locale: Locale = "en"): string {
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
