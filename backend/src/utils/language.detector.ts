/**
 * Lightweight language detection covering the 6 supported languages:
 * Tibetan (bo), Chinese (zh), Hindi (hi), French (fr), Spanish (es), English (en).
 *
 * Detection priority:
 *  1. Script-based (Tibetan, CJK, Devanagari) — unambiguous.
 *  2. Accent/character heuristics for Latin-script languages (fr, es).
 *  3. Default to English for plain Latin text.
 */

const TIBETAN_REGEX    = /[\u0F00-\u0FFF]/;
const TIBETAN_THRESHOLD = 0.3; // ≥30% Tibetan chars → classified as Tibetan

// French-specific characters that are absent or rare in Spanish/English
const FRENCH_MARKERS   = /[àâæçèéêëîïôœùûüÿÀÂÆÇÈÉÊËÎÏÔŒÙÛÜŸ]/;
// Spanish-specific characters
const SPANISH_MARKERS  = /[áéíóúüñ¡¿ÁÉÍÓÚÜÑ]/;

export type DetectedLanguage = 'bo' | 'en' | 'fr' | 'zh' | 'hi' | 'es' | 'unknown';

export function isTibetan(text: string): boolean {
  if (!text || text.trim().length === 0) return false;
  const chars = [...text]; // Unicode-aware spread
  const tibetanCount = chars.filter((ch) => TIBETAN_REGEX.test(ch)).length;
  return tibetanCount / chars.length >= TIBETAN_THRESHOLD;
}

export function detectLanguage(text: string): DetectedLanguage {
  if (!text || text.trim().length === 0) return 'unknown';

  // Script-based detection — unambiguous
  if (isTibetan(text)) return 'bo';
  if (/[\u4E00-\u9FFF\u3400-\u4DBF]/.test(text)) return 'zh';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';

  // Latin-script: check for language-specific characters
  const hasSpanishMarker = SPANISH_MARKERS.test(text);
  const hasFrenchMarker  = FRENCH_MARKERS.test(text);

  if (hasFrenchMarker && !hasSpanishMarker) return 'fr';
  if (hasSpanishMarker && !hasFrenchMarker) return 'es';

  // Both have markers (edge case) — count which has more
  if (hasFrenchMarker && hasSpanishMarker) {
    const frCount = (text.match(/[àâæçèéêëîïôœùûüÿÀÂÆÇÈÉÊËÎÏÔŒÙÛÜŸ]/g) ?? []).length;
    const esCount = (text.match(/[áéíóúüñ¡¿ÁÉÍÓÚÜÑ]/g) ?? []).length;
    return frCount >= esCount ? 'fr' : 'es';
  }

  // Default to English for plain Latin text
  return 'en';
}

/**
 * The language used to choose a model. Normally the language the caller asked for (or the
 * detected one), with one safeguard: text that is mostly Tibetan script always counts as
 * Tibetan, even if a client labelled it "en". The English models are only for English.
 */
export function languageForRouting(text: string, language: string): string {
  return isTibetan(text) ? 'bo' : language;
}

export function getLanguageDisplayName(code: string): string {
  const names: Record<string, string> = {
    bo: 'Tibetan (བོད་སྐད།)',
    en: 'English',
    fr: 'Français',
    zh: '中文',
    hi: 'हिन्दी',
    es: 'Español',
  };
  return names[code] ?? code.toUpperCase();
}
