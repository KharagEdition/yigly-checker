/**
 * The language values clients may send (ISO codes like "bo", or names like "tibetan",
 * "Chinese (Traditional)") and the one clear English name each becomes in prompts.
 *
 * Request schemas accept only these values (`languageField`), so a language field can never
 * carry free text into a prompt (security audit 2026-11-04, BE-2). The names match the
 * translation pickers in Web/landing/src/lib/languages.ts and the Android LanguageRepository;
 * add a language to all three together.
 */
import { z } from 'zod';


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
  // The rest of the translation pickers' languages, by lower-case English name.
  afrikaans: 'Afrikaans',
  albanian: 'Albanian',
  amharic: 'Amharic',
  armenian: 'Armenian',
  assamese: 'Assamese',
  azerbaijani: 'Azerbaijani',
  basque: 'Basque',
  belarusian: 'Belarusian',
  bengali: 'Bengali',
  bosnian: 'Bosnian',
  bulgarian: 'Bulgarian',
  burmese: 'Burmese',
  catalan: 'Catalan',
  cebuano: 'Cebuano',
  'chinese (traditional)': 'Chinese (Traditional)',
  croatian: 'Croatian',
  czech: 'Czech',
  danish: 'Danish',
  dutch: 'Dutch',
  estonian: 'Estonian',
  filipino: 'Filipino',
  finnish: 'Finnish',
  galician: 'Galician',
  georgian: 'Georgian',
  greek: 'Greek',
  gujarati: 'Gujarati',
  hausa: 'Hausa',
  hebrew: 'Hebrew',
  hungarian: 'Hungarian',
  icelandic: 'Icelandic',
  igbo: 'Igbo',
  indonesian: 'Indonesian',
  irish: 'Irish',
  italian: 'Italian',
  javanese: 'Javanese',
  kannada: 'Kannada',
  kazakh: 'Kazakh',
  khmer: 'Khmer',
  kurdish: 'Kurdish',
  kyrgyz: 'Kyrgyz',
  lao: 'Lao',
  latin: 'Latin',
  latvian: 'Latvian',
  lithuanian: 'Lithuanian',
  macedonian: 'Macedonian',
  malay: 'Malay',
  malayalam: 'Malayalam',
  maltese: 'Maltese',
  marathi: 'Marathi',
  mongolian: 'Mongolian',
  norwegian: 'Norwegian',
  odia: 'Odia',
  pashto: 'Pashto',
  persian: 'Persian',
  polish: 'Polish',
  portuguese: 'Portuguese',
  punjabi: 'Punjabi',
  romanian: 'Romanian',
  russian: 'Russian',
  sanskrit: 'Sanskrit',
  serbian: 'Serbian',
  sindhi: 'Sindhi',
  sinhala: 'Sinhala',
  slovak: 'Slovak',
  slovenian: 'Slovenian',
  somali: 'Somali',
  swahili: 'Swahili',
  swedish: 'Swedish',
  tajik: 'Tajik',
  tamil: 'Tamil',
  telugu: 'Telugu',
  thai: 'Thai',
  turkish: 'Turkish',
  turkmen: 'Turkmen',
  ukrainian: 'Ukrainian',
  urdu: 'Urdu',
  uyghur: 'Uyghur',
  uzbek: 'Uzbek',
  vietnamese: 'Vietnamese',
  welsh: 'Welsh',
  xhosa: 'Xhosa',
  yoruba: 'Yoruba',
  zulu: 'Zulu',
};

/** Every language value the server accepts, lower case (codes and names, aliases included). */
export const LANGUAGE_VALUES: readonly string[] = Object.freeze(Object.keys(NAMES));

/**
 * Longest value a language field accepts ("chinese (traditional)" is 21). Every schema that
 * caps a language field uses this, never its own number: a cap of 20 once refused Traditional
 * Chinese feedback. tests/unit/language-length.test.ts checks it covers LANGUAGE_VALUES.
 */
export const MAX_LANGUAGE_LENGTH = 40;

/** True for a language the server knows (case and surrounding spaces ignored). */
export function isKnownLanguage(value: string): boolean {
  return Object.prototype.hasOwnProperty.call(NAMES, value.trim().toLowerCase());
}

/**
 * Schema for a language field in a request: a known language, or "auto" when `allowAuto`.
 * Anything else is a 422 before the request reaches quota or a model.
 */
export function languageField({ allowAuto }: { allowAuto: boolean }) {
  return z
    .string()
    .trim()
    .max(MAX_LANGUAGE_LENGTH, 'language is not supported')
    .refine((v) => (allowAuto && v === 'auto') || isKnownLanguage(v), {
      message: allowAuto ? 'language must be "auto" or a supported language' : 'language is not supported',
    });
}

/** Each English name's canonical value: the first key that names it ("bo", "en", "zh-cn", "afrikaans"). */
const CANONICAL: Record<string, string> = {};
for (const [key, name] of Object.entries(NAMES)) CANONICAL[name] ??= key;

/**
 * One value per language ("EN", "english", "eng" -> "en"; "Tibetan" -> "bo"), for model routing
 * and cache keys, so an alias neither misses the English or Tibetan model chain nor splits the
 * cache (security audit 2026-11-04, LLM-8). Unknown values are returned unchanged.
 */
export function canonicalLanguage(value: string): string {
  return isKnownLanguage(value) ? CANONICAL[NAMES[value.trim().toLowerCase()]] : value;
}

/**
 * The English name for a language value. Values it does not know (only server-side ones such as
 * a detector's "unknown" get here) are reduced to letters and spaces, capped, and title-cased.
 */
export function languageName(value: string): string {
  if (isKnownLanguage(value)) return NAMES[value.trim().toLowerCase()];
  return value
    .replace(/[^\p{L} ]+/gu, ' ')
    .trim()
    .slice(0, MAX_LANGUAGE_LENGTH)
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}
