// The personal dictionary in the windows: the words people see, and what each refusal says. The
// list itself lives in the Rust core (src-tauri/src/dictionary_store.rs); a word is checked there,
// with the same rules as the backend (shared/rule-fixtures/dictionary.json).

/** Words in one dictionary, on every plan (DICTIONARY_LIMITS.maxWords). */
export const MAX_WORDS = 1000;

/** Why a word was refused (the core's and the backend's codes), as a sentence. */
export const PROBLEM_TEXT: Record<string, string> = {
  empty: "Type a word first.",
  too_long: "That's too long for one word: up to 40 letters, or 8 Tibetan syllables.",
  has_space: "Add one word at a time, without spaces.",
  mixed_script: "Use one script in a word: English or Tibetan, not both.",
  unsupported_character: "Use letters and digits, with ' - or . only inside the word.",
  no_letter: "A word needs at least one letter.",
  too_many_syllables: "Up to 8 Tibetan syllables in one entry.",
  list_full: `Your dictionary is full (${MAX_WORDS.toLocaleString("en")} words). Remove a word to add another.`,
};

/** A refusal from a dictionary command as a sentence (an unknown error as itself). */
export function problemText(e: unknown): string {
  const code = typeof e === "string" ? e : e instanceof Error ? e.message : "";
  return PROBLEM_TEXT[code] ?? (code || "Something went wrong. Try again.");
}

/** "12 / 1,000". */
export function countLabel(n: number, max = MAX_WORDS): string {
  return `${n.toLocaleString("en")} / ${max.toLocaleString("en")}`;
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
