/**
 * Shared gibberish / unintelligible-input detection.
 *
 * Used by tone and translation services to reject nonsense input
 * before wasting an AI call.
 */

/** Minimum ratio of alphabetic characters to consider text meaningful */
const MIN_ALPHA_RATIO = 0.3;

/** Common keyboard-mash patterns */
const KEYBOARD_PATTERNS = [
  'qwerty', 'asdfgh', 'zxcvbn', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm',
  '12345', 'abcd', 'xyz',
];

/** Minimum consonant-run length that marks a Latin word as implausible */
const MAX_PLAUSIBLE_CONSONANT_RUN = 5;

/** Share of implausible Latin words above which the text is gibberish */
const JUNK_WORD_RATIO = 0.6;

/** Real English clusters that legitimately contain long consonant runs */
const LEGIT_CLUSTER = /ngth|tch|rths?|dths?|nchs?|rsts?/;

/** A Latin word of 4+ letters is "implausible" if it has no vowel or a very long consonant run */
function isImplausibleWord(word: string): boolean {
  if (!/[aeiouy]/.test(word)) return true;
  const runs = word.match(/[^aeiouy]+/g) ?? [];
  const longest = Math.max(...runs.map((r) => r.length));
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
 * - Common keyboard-mash patterns
 * - Repeated single character (e.g. "aaaa")
 * - Low ratio of alphabetic / Tibetan characters
 * - Mostly "unpronounceable" Latin words (long consonant runs / no vowels),
 *   which catches random letter mashing like "asdkjh qwpoei zxmnbv"
 */
export function detectGibberish(text: string): boolean {
  const normalized = text.toLowerCase().trim();

  if (normalized.length < 3) return true;

  for (const pattern of KEYBOARD_PATTERNS) {
    if (normalized.includes(pattern)) return true;
  }

  if (/^(.)\1{3,}$/.test(normalized)) return true;

  const alphaChars = normalized.replace(/[^a-zA-Z\u0F00-\u0FFF]/g, '').length;
  if (alphaChars / normalized.length < MIN_ALPHA_RATIO) return true;

  return hasMostlyImplausibleWords(normalized);
}
