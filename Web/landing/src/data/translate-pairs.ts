// Translator pages (/translate/<from>-to-<to>): Tibetan to and from each language below.
// One page per pair and direction, each with a working translator (the free try accepts every
// language in src/lib/languages.ts), the language's own facts and two everyday phrases.
//
// Rules (docs/seo/PLAN.md): a language is listed only when the translator works for it and its
// `about` line is true and specific to it. No page without a working tool. English ↔ Tibetan keeps
// its own pages (/english-to-tibetan-translation, /tibetan-to-english-translation).

import type { ToolPage } from "./tools";

export interface PairLanguage {
  /** The value sent to the API and the URL part: a `code` from src/lib/languages.ts. */
  code: string;
  name: string;
  nativeName: string;
  /** The script the language is written in, as used in a sentence ("the Devanagari script"). */
  script: string;
  /** One true sentence on where this language and Tibetan meet. */
  about: string;
  hello: string;
  thanks: string;
  rtl?: boolean;
}

const TIBETAN_HELLO = "བཀྲ་ཤིས་བདེ་ལེགས།";
const TIBETAN_THANKS = "ཐུགས་རྗེ་ཆེ།";

export const PAIR_LANGUAGES: PairLanguage[] = [
  { code: "hindi", name: "Hindi", nativeName: "हिन्दी", script: "the Devanagari script", about: "Hindi is the most widely spoken language in India, home to the largest Tibetan community outside Tibet.", hello: "नमस्ते", thanks: "धन्यवाद" },
  { code: "nepali", name: "Nepali", nativeName: "नेपाली", script: "the Devanagari script", about: "Nepali is the main language of Nepal, where Tibetan communities have lived for generations, and it is widely spoken in Sikkim and Darjeeling.", hello: "नमस्ते", thanks: "धन्यवाद" },
  { code: "chinese", name: "Chinese", nativeName: "中文", script: "Chinese characters", about: "Chinese is the most common second language for Tibetan speakers in Tibet.", hello: "你好", thanks: "谢谢" },
  { code: "dzongkha", name: "Dzongkha", nativeName: "རྫོང་ཁ", script: "the Tibetan script", about: "Dzongkha is the national language of Bhutan. It is written in the Tibetan script, but it is a separate language with its own words and spelling.", hello: "སྐུ་གཟུགས་བཟང་པོ་ལགས།", thanks: "བཀའ་དྲིན་ཆེ།" },
  { code: "mongolian", name: "Mongolian", nativeName: "Монгол", script: "the Cyrillic script", about: "Mongolia has followed Tibetan Buddhism for centuries, and Tibetan texts are still studied in Mongolian monasteries.", hello: "Сайн байна уу", thanks: "Баярлалаа" },
  { code: "japanese", name: "Japanese", nativeName: "日本語", script: "kanji and kana", about: "Japan has a long tradition of Buddhist and Tibetan studies at its universities.", hello: "こんにちは", thanks: "ありがとう" },
  { code: "korean", name: "Korean", nativeName: "한국어", script: "the Hangul alphabet", about: "Korean readers meet Tibetan mostly through Buddhist teachings, study and travel in the Himalayas.", hello: "안녕하세요", thanks: "감사합니다" },
  { code: "french", name: "French", nativeName: "Français", script: "the Latin alphabet", about: "French is spoken in France, Belgium, Switzerland and Canada, which all have Tibetan communities.", hello: "Bonjour", thanks: "Merci" },
  { code: "german", name: "German", nativeName: "Deutsch", script: "the Latin alphabet", about: "Switzerland has one of the largest Tibetan communities in Europe, mostly in its German-speaking regions.", hello: "Hallo", thanks: "Danke" },
  { code: "spanish", name: "Spanish", nativeName: "Español", script: "the Latin alphabet", about: "Spanish is one of the most spoken languages in the world, and Tibetan Buddhist centres teach in it across Spain and Latin America.", hello: "Hola", thanks: "Gracias" },
  { code: "italian", name: "Italian", nativeName: "Italiano", script: "the Latin alphabet", about: "Italy has long-established Tibetan Buddhist institutes that teach and publish in Italian.", hello: "Ciao", thanks: "Grazie" },
  { code: "russian", name: "Russian", nativeName: "Русский", script: "the Cyrillic script", about: "Tibetan Buddhism is the traditional religion of Buryatia, Kalmykia and Tuva, where Russian is spoken alongside the local languages.", hello: "Здравствуйте", thanks: "Спасибо" },
  { code: "portuguese", name: "Portuguese", nativeName: "Português", script: "the Latin alphabet", about: "Portuguese is spoken in Brazil and Portugal, where Tibetan Buddhist centres teach in it.", hello: "Olá", thanks: "Obrigado" },
  { code: "dutch", name: "Dutch", nativeName: "Nederlands", script: "the Latin alphabet", about: "Dutch is spoken in the Netherlands and Belgium, which both have Tibetan communities.", hello: "Hallo", thanks: "Dank je wel" },
  { code: "vietnamese", name: "Vietnamese", nativeName: "Tiếng Việt", script: "the Latin alphabet with tone marks", about: "Vietnam has a large Buddhist population, and Tibetan Buddhist teachings are translated into Vietnamese.", hello: "Xin chào", thanks: "Cảm ơn" },
  { code: "thai", name: "Thai", nativeName: "ไทย", script: "the Thai script", about: "Thailand is a mostly Buddhist country, and Thai readers meet Tibetan through Buddhist texts and travel.", hello: "สวัสดี", thanks: "ขอบคุณ" },
  { code: "bengali", name: "Bengali", nativeName: "বাংলা", script: "the Bengali script", about: "Bengali is the main language of West Bengal, the Indian state that includes Darjeeling and Kalimpong, where many Tibetans live.", hello: "নমস্কার", thanks: "ধন্যবাদ" },
  { code: "arabic", name: "Arabic", nativeName: "العربية", script: "the Arabic script, written right to left", about: "Arabic is spoken by hundreds of millions of people and is written right to left, while Tibetan runs left to right.", hello: "مرحبا", thanks: "شكرا", rtl: true },
  { code: "indonesian", name: "Indonesian", nativeName: "Bahasa Indonesia", script: "the Latin alphabet", about: "Indonesian is the national language of Indonesia, home to Borobudur, one of the great Buddhist monuments of the world.", hello: "Halo", thanks: "Terima kasih" },
  { code: "turkish", name: "Turkish", nativeName: "Türkçe", script: "the Latin alphabet", about: "Turkish is the main language of Türkiye, spoken by more than 80 million people.", hello: "Merhaba", thanks: "Teşekkür ederim" },
];

export type PairDirection = "from-tibetan" | "to-tibetan";

export interface TranslatePair {
  /** URL part after /translate/: "tibetan-to-hindi" or "hindi-to-tibetan". */
  slug: string;
  direction: PairDirection;
  language: PairLanguage;
  page: ToolPage;
}

export function pairSlug(language: PairLanguage, direction: PairDirection): string {
  return direction === "from-tibetan" ? `tibetan-to-${language.code}` : `${language.code}-to-tibetan`;
}

export function pairPath(language: PairLanguage, direction: PairDirection): string {
  return `/translate/${pairSlug(language, direction)}`;
}

function buildPage(l: PairLanguage, direction: PairDirection): ToolPage {
  const fromTibetan = direction === "from-tibetan";
  const from = fromTibetan ? "Tibetan" : l.name;
  const to = fromTibetan ? l.name : "Tibetan";
  const other = `${l.name} (${l.nativeName})`;
  const reverse = fromTibetan ? `${l.name} to Tibetan` : `Tibetan to ${l.name}`;
  const tibetanIsScript = l.script === "the Tibetan script";

  return {
    slug: pairSlug(l, direction),
    name: `${from} to ${to} Translation`,
    metaTitle: `${from} to ${to} Translator Online`,
    metaDescription: fromTibetan
      ? `Translate Tibetan to ${l.name} online for free. Paste Tibetan script and get ${l.name} in ${l.script}. No sign-in for short text.`
      : `Translate ${l.name} to Tibetan online for free. Type ${l.name} and get natural Tibetan in Tibetan script, not Wylie. An AI translator built for Tibetan.`,
    h1: `${from} to ${to} translator`,
    intro: fromTibetan
      ? `Paste Tibetan text and get a ${l.name} translation written in ${l.script}. ${l.about}`
      : `Type or paste ${other} and get a Tibetan translation written in Tibetan script. ${l.about}`,
    widget: {
      kind: "translate",
      source: fromTibetan ? "bo" : l.code,
      target: fromTibetan ? l.code : "bo",
      placeholder: fromTibetan ? `Paste Tibetan text to translate into ${l.name}…` : `Type or paste ${l.name} to translate into Tibetan…`,
      sample: fromTibetan ? `${TIBETAN_HELLO} ${TIBETAN_THANKS}` : `${l.hello}. ${l.thanks}.`,
    },
    highlights: [
      fromTibetan
        ? { title: "Paste Tibetan script", text: "Works with Unicode Tibetan text from any app or website." }
        : { title: "Tibetan script, not Wylie", text: "The translation comes back in Tibetan script (བོད་ཡིག), ready to copy and send." },
      {
        title: `${l.name} in its own script`,
        text: tibetanIsScript
          ? `${l.name} and Tibetan share a script but not their words, so the translator treats them as two languages.`
          : `${l.name} is written in ${l.script}; ${fromTibetan ? "the translation uses it" : "type it as you normally do"}.`,
      },
      { title: "Both directions", text: `Need ${reverse}? It has its own page, linked below.` },
      { title: "More in the editor", text: "Sign in free to translate longer text between Tibetan and more than 90 languages." },
    ],
    steps: [
      fromTibetan ? "Paste your Tibetan text." : `Type or paste your ${l.name} text.`,
      "Press Translate.",
      `Copy the ${to} translation.`,
    ],
    phrases: [
      {
        meaning: "Hello",
        from: fromTibetan ? TIBETAN_HELLO : l.hello,
        to: fromTibetan ? l.hello : TIBETAN_HELLO,
        fromTibetan: fromTibetan || tibetanIsScript,
        toTibetan: !fromTibetan || tibetanIsScript,
      },
      {
        meaning: "Thank you",
        from: fromTibetan ? TIBETAN_THANKS : l.thanks,
        to: fromTibetan ? l.thanks : TIBETAN_THANKS,
        fromTibetan: fromTibetan || tibetanIsScript,
        toTibetan: !fromTibetan || tibetanIsScript,
      },
    ],
    faqs: [
      {
        question: `Is the ${from} to ${to} translator free?`,
        answer: "Yes. You can translate a few short texts a day on this page without signing in, and the Free plan gives you a daily allowance in the web editor and the Android app.",
      },
      {
        question: `How accurate is ${from} to ${to} translation?`,
        answer: `It uses an AI model and works best on clear, everyday sentences. AI translation between Tibetan and ${l.name} is harder than between two widely translated languages, so for anything important, such as names, religious texts or legal documents, ask a fluent speaker to review it.`,
      },
      {
        question: "How long can my text be?",
        answer: "Up to 300 characters on this page. Sign in to translate longer text in the editor.",
      },
      {
        question: `Can I translate ${reverse} too?`,
        answer: `Yes. Use the ${reverse} translator linked under “More Tibetan writing tools” on this page.`,
      },
    ],
    // Related links for pair pages are built in the page (reverse pair, English pair, neighbours).
    related: [],
  };
}

export const TRANSLATE_PAIRS: TranslatePair[] = PAIR_LANGUAGES.flatMap((language) =>
  (["from-tibetan", "to-tibetan"] as const).map((direction) => ({
    slug: pairSlug(language, direction),
    direction,
    language,
    page: buildPage(language, direction),
  })),
);

export function getPair(slug: string): TranslatePair | undefined {
  return TRANSLATE_PAIRS.find((p) => p.slug === slug);
}

/** The same language in the other direction. */
export function reversePair(pair: TranslatePair): TranslatePair {
  const direction: PairDirection = pair.direction === "from-tibetan" ? "to-tibetan" : "from-tibetan";
  return getPair(pairSlug(pair.language, direction))!;
}

/** The next two languages in the list, same direction (wraps around), for "more tools" links. */
export function neighbourPairs(pair: TranslatePair): TranslatePair[] {
  const i = PAIR_LANGUAGES.indexOf(pair.language);
  return [1, 2].map((step) => getPair(pairSlug(PAIR_LANGUAGES[(i + step) % PAIR_LANGUAGES.length], pair.direction))!);
}
