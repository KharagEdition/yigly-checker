/**
 * Lightweight language detection focused on Tibetan script.
 * Tibetan Unicode block: U+0F00–U+0FFF
 */

const TIBETAN_REGEX = /[\u0F00-\u0FFF]/;
const TIBETAN_THRESHOLD = 0.3; // 30% Tibetan chars = classified as Tibetan

export type DetectedLanguage = 'bo' | 'en' | 'fr' | 'zh' | 'hi' | 'es' | 'unknown';

export function isTibetan(text: string): boolean {
  if (!text || text.trim().length === 0) return false;

  const chars = [...text]; // Unicode-aware spread
  const tibetanCount = chars.filter((ch) => TIBETAN_REGEX.test(ch)).length;

  return tibetanCount / chars.length >= TIBETAN_THRESHOLD;
}

export function detectLanguage(text: string): DetectedLanguage {
  if (!text || text.trim().length === 0) return 'unknown';

  if (isTibetan(text)) return 'bo';

  // Basic heuristics for common scripts
  if (/[\u4E00-\u9FFF\u3400-\u4DBF]/.test(text)) return 'zh';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';

  // Default to English for Latin-script text
  return 'en';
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
