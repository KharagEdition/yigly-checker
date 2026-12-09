/**
 * Shared gibberish / unintelligible-input detection.
 *
 * Used by the grammar (v1 and v2), humanize, tone and translation services to reject nonsense
 * input before wasting an AI call.
 *
 * Every check looks at the text as a whole or at the share of junk words in it. No single word
 * or substring may reject a text on its own: a long, real message that mentions "xyz", "abcd",
 * "qwerty" or an order number "12345" is not gibberish (that was the bug: one "words xyz" in a
 * 5000-character message rejected all of it).
 */

/** Minimum share of letters among the non-space characters for the text to count as words */
const MIN_ALPHA_RATIO = 0.3;

/**
 * Runs of 4 neighbouring keys on a QWERTY row. A word containing one is keyboard mash
 * ("asdfgh", "qwertyuiop", "zxcvbnm"). "erty" is left out: property, liberty.
 */
const KEYBOARD_RUNS = [
  'qwer', 'wert', 'rtyu', 'tyui', 'yuio', 'uiop',
  'asdf', 'sdfg', 'dfgh', 'fghj', 'ghjk', 'hjkl',
  'zxcv', 'xcvb', 'cvbn', 'vbnm',
];

/** Minimum consonant-run length that marks a Latin word as implausible */
const MAX_PLAUSIBLE_CONSONANT_RUN = 5;

/** Share of implausible Latin words above which the text is gibberish */
const JUNK_WORD_RATIO = 0.6;

/** Real English clusters that legitimately contain long consonant runs */
const LEGIT_CLUSTER = /ngth|tch|rths?|dths?|nchs?|rsts?/;

/** The alphabet in order: a whole text that is only "abc…" or "xyz" is a test string, not words */
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

/**
 * A Latin word of 4+ letters is "implausible" if it has no vowel, a very long consonant run,
 * a key run from one keyboard row, or one letter 4+ times in a row ("aaaa").
 */
function isImplausibleWord(word: string): boolean {
  if (!/[aeiouy]/.test(word)) return true;
  if (/(.)\1{3,}/.test(word)) return true;
  if (KEYBOARD_RUNS.some((run) => word.includes(run))) return true;
  const runs = word.match(/[^aeiouy]+/g) ?? [];
  const longest = Math.max(0, ...runs.map((r) => r.length));
  return longest >= MAX_PLAUSIBLE_CONSONANT_RUN && !LEGIT_CLUSTER.test(word);
}

function hasMostlyImplausibleWords(normalized: string): boolean {
  const words = normalized.match(/[a-z]{4,}/g);
  if (!words) return false;
  const junk = words.filter(isImplausibleWord).length;
  return junk / words.length >= JUNK_WORD_RATIO;
}

/**
 * Returns `true` when the text is likely gibberish or too short to process.
 *
 * Checks for:
 * - Text shorter than 3 characters
 * - One character repeated (e.g. "aaaa", "!!!!")
 * - A whole text that is only an alphabet run ("abcd", "xyz")
 * - Low share of letters (any script) among the non-space characters
 * - Mostly implausible Latin words (no vowel, long consonant runs, keyboard-row runs,
 *   repeated letters), which catches mashing like "asdkjh qwpoei zxmnbv" or "asdfghjkl"
 */
export function detectGibberish(text: string): boolean {
  const normalized = text.toLowerCase().trim();

  if (normalized.length < 3) return true;

  if (/^(.)\1{3,}$/.test(normalized)) return true;

  const lettersOnly = normalized.replace(/[^a-z]/g, '');
  if (lettersOnly.length >= 3 && lettersOnly.length === normalized.replace(/\s/g, '').length && ALPHABET.includes(lettersOnly)) {
    return true;
  }

  // Spaces and line breaks are left out of the ratio: broken spacing or many short lines are still words.
  const visible = normalized.replace(/\s/g, '');
  const letters = visible.replace(/[^\p{L}\p{M}ༀ-࿿]/gu, '').length;
  if (letters / visible.length < MIN_ALPHA_RATIO) return true;

  return hasMostlyImplausibleWords(normalized);
}
