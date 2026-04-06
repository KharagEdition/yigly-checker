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

/**
 * Returns `true` when the text is likely gibberish or too short to process.
 *
 * Checks for:
 * - Text shorter than 3 characters
 * - Common keyboard-mash patterns
 * - Repeated single character (e.g. "aaaa")
 * - Low ratio of alphabetic / Tibetan characters
 */
export function detectGibberish(text: string): boolean {
  const normalized = text.toLowerCase().trim();

  if (normalized.length < 3) return true;

  for (const pattern of KEYBOARD_PATTERNS) {
    if (normalized.includes(pattern)) return true;
  }

  if (/^(.)\1{3,}$/.test(normalized)) return true;

  const alphaChars = normalized.replace(/[^a-zA-Z\u0F00-\u0FFF]/g, '').length;
  return alphaChars / normalized.length < MIN_ALPHA_RATIO;
}
