/**
 * Turns the language values clients send (ISO codes like "bo", or names like
 * "tibetan", "Chinese (Traditional)") into one clear English name for prompts.
 * Unknown values are passed through in title case.
 */

const NAMES: Record<string, string> = {
  bo: 'Tibetan',
  bod: 'Tibetan',
  tib: 'Tibetan',
  tibetan: 'Tibetan',
  en: 'English',
  eng: 'English',
  english: 'English',
  zh: 'Chinese',
  'zh-cn': 'Chinese (Simplified)',
  'zh-tw': 'Chinese (Traditional)',
  chinese: 'Chinese',
  hi: 'Hindi',
  hindi: 'Hindi',
  ne: 'Nepali',
  nepali: 'Nepali',
  dz: 'Dzongkha',
  dzongkha: 'Dzongkha',
  fr: 'French',
  french: 'French',
  es: 'Spanish',
  spanish: 'Spanish',
  de: 'German',
  german: 'German',
  ja: 'Japanese',
  japanese: 'Japanese',
  ko: 'Korean',
  korean: 'Korean',
  ar: 'Arabic',
  arabic: 'Arabic',
};

export function languageName(value: string): string {
  const key = value.trim().toLowerCase();
  if (NAMES[key]) return NAMES[key];
  return value
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}
