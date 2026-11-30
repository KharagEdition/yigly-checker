// Languages offered for translation — same list as the Android app
// (Android/.../data/repository/LanguageRepository.kt). The server passes the English name
// to the model, so `code` is the lower-case English name.

export interface Language {
  code: string;
  name: string;
  nativeName: string;
  rtl?: boolean;
}

export const SUGGESTED_LANGUAGES = ["english", "tibetan", "hindi", "nepali", "chinese", "french", "spanish"];

export const LANGUAGES: Language[] = [
  { code: "afrikaans", name: "Afrikaans", nativeName: "Afrikaans" },
  { code: "albanian", name: "Albanian", nativeName: "Shqip" },
  { code: "amharic", name: "Amharic", nativeName: "አማርኛ" },
  { code: "arabic", name: "Arabic", nativeName: "العربية", rtl: true },
  { code: "armenian", name: "Armenian", nativeName: "Հայերեն" },
  { code: "assamese", name: "Assamese", nativeName: "অসমীয়া" },
  { code: "azerbaijani", name: "Azerbaijani", nativeName: "Azərbaycanca" },
  { code: "basque", name: "Basque", nativeName: "Euskara" },
  { code: "belarusian", name: "Belarusian", nativeName: "Беларуская" },
  { code: "bengali", name: "Bengali", nativeName: "বাংলা" },
  { code: "bosnian", name: "Bosnian", nativeName: "Bosanski" },
  { code: "bulgarian", name: "Bulgarian", nativeName: "Български" },
  { code: "burmese", name: "Burmese", nativeName: "မြန်မာ" },
  { code: "catalan", name: "Catalan", nativeName: "Català" },
  { code: "cebuano", name: "Cebuano", nativeName: "Cebuano" },
  { code: "chinese", name: "Chinese", nativeName: "中文" },
  { code: "chinese (traditional)", name: "Chinese (Traditional)", nativeName: "繁體中文" },
  { code: "croatian", name: "Croatian", nativeName: "Hrvatski" },
  { code: "czech", name: "Czech", nativeName: "Čeština" },
  { code: "danish", name: "Danish", nativeName: "Dansk" },
  { code: "dutch", name: "Dutch", nativeName: "Nederlands" },
  { code: "dzongkha", name: "Dzongkha", nativeName: "རྫོང་ཁ" },
  { code: "english", name: "English", nativeName: "English" },
  { code: "estonian", name: "Estonian", nativeName: "Eesti" },
  { code: "filipino", name: "Filipino", nativeName: "Filipino" },
  { code: "finnish", name: "Finnish", nativeName: "Suomi" },
  { code: "french", name: "French", nativeName: "Français" },
  { code: "galician", name: "Galician", nativeName: "Galego" },
  { code: "georgian", name: "Georgian", nativeName: "ქართული" },
  { code: "german", name: "German", nativeName: "Deutsch" },
  { code: "greek", name: "Greek", nativeName: "Ελληνικά" },
  { code: "gujarati", name: "Gujarati", nativeName: "ગુજરાતી" },
  { code: "hausa", name: "Hausa", nativeName: "Hausa" },
  { code: "hebrew", name: "Hebrew", nativeName: "עברית", rtl: true },
  { code: "hindi", name: "Hindi", nativeName: "हिन्दी" },
  { code: "hungarian", name: "Hungarian", nativeName: "Magyar" },
  { code: "icelandic", name: "Icelandic", nativeName: "Íslenska" },
  { code: "igbo", name: "Igbo", nativeName: "Igbo" },
  { code: "indonesian", name: "Indonesian", nativeName: "Bahasa Indonesia" },
  { code: "irish", name: "Irish", nativeName: "Gaeilge" },
  { code: "italian", name: "Italian", nativeName: "Italiano" },
  { code: "japanese", name: "Japanese", nativeName: "日本語" },
  { code: "javanese", name: "Javanese", nativeName: "Basa Jawa" },
  { code: "kannada", name: "Kannada", nativeName: "ಕನ್ನಡ" },
  { code: "kazakh", name: "Kazakh", nativeName: "Қазақша" },
  { code: "khmer", name: "Khmer", nativeName: "ខ្មែរ" },
  { code: "korean", name: "Korean", nativeName: "한국어" },
  { code: "kurdish", name: "Kurdish", nativeName: "Kurdî" },
  { code: "kyrgyz", name: "Kyrgyz", nativeName: "Кыргызча" },
  { code: "lao", name: "Lao", nativeName: "ລາວ" },
  { code: "latin", name: "Latin", nativeName: "Latina" },
  { code: "latvian", name: "Latvian", nativeName: "Latviešu" },
  { code: "lithuanian", name: "Lithuanian", nativeName: "Lietuvių" },
  { code: "macedonian", name: "Macedonian", nativeName: "Македонски" },
  { code: "malay", name: "Malay", nativeName: "Bahasa Melayu" },
  { code: "malayalam", name: "Malayalam", nativeName: "മലയാളം" },
  { code: "maltese", name: "Maltese", nativeName: "Malti" },
  { code: "marathi", name: "Marathi", nativeName: "मराठी" },
  { code: "mongolian", name: "Mongolian", nativeName: "Монгол" },
  { code: "nepali", name: "Nepali", nativeName: "नेपाली" },
  { code: "norwegian", name: "Norwegian", nativeName: "Norsk" },
  { code: "odia", name: "Odia", nativeName: "ଓଡ଼ିଆ" },
  { code: "pashto", name: "Pashto", nativeName: "پښتو", rtl: true },
  { code: "persian", name: "Persian", nativeName: "فارسی", rtl: true },
  { code: "polish", name: "Polish", nativeName: "Polski" },
  { code: "portuguese", name: "Portuguese", nativeName: "Português" },
  { code: "punjabi", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ" },
  { code: "romanian", name: "Romanian", nativeName: "Română" },
  { code: "russian", name: "Russian", nativeName: "Русский" },
  { code: "sanskrit", name: "Sanskrit", nativeName: "संस्कृतम्" },
  { code: "serbian", name: "Serbian", nativeName: "Српски" },
  { code: "sindhi", name: "Sindhi", nativeName: "سنڌي", rtl: true },
  { code: "sinhala", name: "Sinhala", nativeName: "සිංහල" },
  { code: "slovak", name: "Slovak", nativeName: "Slovenčina" },
  { code: "slovenian", name: "Slovenian", nativeName: "Slovenščina" },
  { code: "somali", name: "Somali", nativeName: "Soomaali" },
  { code: "spanish", name: "Spanish", nativeName: "Español" },
  { code: "swahili", name: "Swahili", nativeName: "Kiswahili" },
  { code: "swedish", name: "Swedish", nativeName: "Svenska" },
  { code: "tajik", name: "Tajik", nativeName: "Тоҷикӣ" },
  { code: "tamil", name: "Tamil", nativeName: "தமிழ்" },
  { code: "telugu", name: "Telugu", nativeName: "తెలుగు" },
  { code: "thai", name: "Thai", nativeName: "ไทย" },
  { code: "tibetan", name: "Tibetan", nativeName: "བོད་སྐད་" },
  { code: "turkish", name: "Turkish", nativeName: "Türkçe" },
  { code: "turkmen", name: "Turkmen", nativeName: "Türkmençe" },
  { code: "ukrainian", name: "Ukrainian", nativeName: "Українська" },
  { code: "urdu", name: "Urdu", nativeName: "اردو", rtl: true },
  { code: "uyghur", name: "Uyghur", nativeName: "ئۇيغۇرچە", rtl: true },
  { code: "uzbek", name: "Uzbek", nativeName: "Oʻzbekcha" },
  { code: "vietnamese", name: "Vietnamese", nativeName: "Tiếng Việt" },
  { code: "welsh", name: "Welsh", nativeName: "Cymraeg" },
  { code: "xhosa", name: "Xhosa", nativeName: "isiXhosa" },
  { code: "yoruba", name: "Yoruba", nativeName: "Yorùbá" },
  { code: "zulu", name: "Zulu", nativeName: "isiZulu" },
];

const byCode = new Map(LANGUAGES.map((l) => [l.code, l]));

export function findLanguage(code: string): Language | undefined {
  return byCode.get(code);
}

/** Matches the English or native name, case-insensitively. */
export function searchLanguages(query: string): Language[] {
  const q = query.trim().toLowerCase();
  if (!q) return LANGUAGES;
  return LANGUAGES.filter((l) => l.name.toLowerCase().includes(q) || l.nativeName.toLowerCase().includes(q));
}

/**
 * A language's name in the interface language: the English name in English; in Tibetan, the
 * language's own name (བོད་སྐད་ for Tibetan, Français for French): we have no Tibetan names for the 95
 * languages, and an English name is what the Tibetan interface must not show.
 */
export function languageLabel(language: Language, locale: "en" | "bo"): string {
  return locale === "bo" ? language.nativeName : language.name;
}

/** The other name, shown small next to the label in pickers ("" when both are the same). */
export function languageSubLabel(language: Language, locale: "en" | "bo"): string {
  const other = locale === "bo" ? language.name : language.nativeName;
  return other === languageLabel(language, locale) ? "" : other;
}
