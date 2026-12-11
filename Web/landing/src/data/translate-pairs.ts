// Translator pages (/translate/<from>-to-<to>): Tibetan to and from every language the translator
// accepts (src/lib/languages.ts) except English, which keeps its own pages
// (/english-to-tibetan-translation, /tibetan-to-english-translation). The language facts live in
// ./translate-languages.ts.
//
// Rules (docs/seo/PLAN.md): each page has the working translator for its pair, a true line about its
// language and checked phrases. Translation is in beta (owner decision 2026-12-11) and every page says
// so. The copy comes in several wordings, picked per language, so the pages do not read as one
// template with the language name swapped; tests keep titles, descriptions, H1s and intros unique.

import type { ToolPage } from "./tools";
import { PAIR_LANGUAGES, PAIR_REGIONS, type PairLanguage, type PairRegion } from "./translate-languages";

export { PAIR_LANGUAGES, PAIR_REGIONS, type PairLanguage, type PairRegion } from "./translate-languages";

const TIBETAN_HELLO = "བཀྲ་ཤིས་བདེ་ལེགས།";
const TIBETAN_THANKS = "ཐུགས་རྗེ་ཆེ།";

/** The longest <title> before " | Yigly Checker" that keeps the whole title within 60 characters. */
export const MAX_PAIR_TITLE = 44;
export const DESCRIPTION_RANGE = [110, 160] as const;

export type PairDirection = "from-tibetan" | "to-tibetan";

export interface TranslatePair {
  /** URL part after /translate/: "tibetan-to-hindi" or "hindi-to-tibetan". */
  slug: string;
  direction: PairDirection;
  language: PairLanguage;
  page: ToolPage;
}

export function languageSlug(language: PairLanguage): string {
  return language.slug ?? language.code;
}

export function pairSlug(language: PairLanguage, direction: PairDirection): string {
  const part = languageSlug(language);
  return direction === "from-tibetan" ? `tibetan-to-${part}` : `${part}-to-tibetan`;
}

export function pairPath(language: PairLanguage, direction: PairDirection): string {
  return `/translate/${pairSlug(language, direction)}`;
}

/** The wording at `seed` (wrapping), or the first one from there that `fits`. */
function pick<T>(options: T[], seed: number, fits: (value: T) => boolean = () => true): T {
  for (let i = 0; i < options.length; i++) {
    const option = options[(seed + i) % options.length];
    if (fits(option)) return option;
  }
  return options[seed % options.length];
}

/**
 * "Hello" and "thank you" as the example text of a <language>-to-Tibetan page. Phrases that end in a
 * shad (Dzongkha) need no full stop, and Chinese and Japanese take their own (。).
 */
export function sampleText(l: PairLanguage): string {
  if (l.hello.endsWith("།")) return `${l.hello} ${l.thanks}`;
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(l.hello)) return `${l.hello}。${l.thanks}。`;
  return `${l.hello}. ${l.thanks}.`;
}

const titleFits = (t: string) => t.length <= MAX_PAIR_TITLE;
const descriptionFits = (d: string) => d.length >= DESCRIPTION_RANGE[0] && d.length <= DESCRIPTION_RANGE[1];

function buildPage(l: PairLanguage, direction: PairDirection, index: number): ToolPage {
  const fromTibetan = direction === "from-tibetan";
  const L = l.name;
  const from = fromTibetan ? "Tibetan" : L;
  const to = fromTibetan ? L : "Tibetan";
  const reverse = fromTibetan ? `${L} to Tibetan` : `Tibetan to ${L}`;
  const tibetanIsScript = l.script === "the Tibetan script";
  // Different fields start at different wordings, and the two directions differ too.
  const seed = index + (fromTibetan ? 0 : 2);

  const metaTitle = pick(
    [
      `${from} to ${to} Translator Online`,
      `Free ${from} to ${to} Translator`,
      `Translate ${from} to ${to} Online, Free`,
      `${from} to ${to} AI Translator (Beta)`,
      `${from} to ${to} Translation, Free`,
      `${from} to ${to} Translator`,
    ],
    seed,
    titleFits,
  );

  const metaDescription = pick(
    fromTibetan
      ? [
          `Translate Tibetan to ${L} online for free. Paste Tibetan script and get ${L} in ${l.script}. No sign-in for short text.`,
          `Free Tibetan to ${L} translator, now in beta. Paste Tibetan (བོད་ཡིག) and read it in ${L} within seconds, with no account needed.`,
          `Turn Tibetan text into ${L} with an AI translator made for Tibetan. Short texts are free without signing in. Beta.`,
          `Need Tibetan in ${L}? Paste Unicode Tibetan, press Translate and copy the ${L}. Free in beta, up to 300 characters without an account.`,
          `Read Tibetan messages and notes in ${L} (${l.nativeName}). Free beta AI translator: paste up to 300 characters, no sign-in.`,
        ]
      : [
          `Translate ${L} to Tibetan online for free. Type ${L} and get Tibetan in Tibetan script, not Wylie. An AI translator built for Tibetan.`,
          `Free ${L} to Tibetan translator in beta. Write ${L} (${l.nativeName}) and get Tibetan script you can copy into any app. No sign-in for short text.`,
          `Type ${L} and read it in Tibetan. Yigly's beta AI translator returns Unicode Tibetan script, free for short text without an account.`,
          `${L} to Tibetan in your browser: paste up to 300 characters of ${L} and get བོད་ཡིག back. Free beta, no sign-in needed.`,
          `Writing to Tibetan speakers? Paste your ${L}, press Translate and copy Tibetan script with tsheg and shad. Free, in beta.`,
        ],
    seed + 1,
    descriptionFits,
  );

  const h1 = pick(
    [`${from} to ${to} translator`, `Translate ${from} to ${to}`, `${from} to ${to} translation`, `Free ${from} to ${to} translator`],
    seed + 2,
  );

  const intro = pick(
    fromTibetan
      ? [
          `Paste Tibetan text and get a ${L} translation written in ${l.script}. ${l.about}`,
          `${l.about} Paste Tibetan below and the translator writes it in ${L}, in ${l.script}.`,
          `Translate Tibetan into ${L} (${l.nativeName}) right here, free for short text. ${l.about}`,
        ]
      : [
          `Type or paste ${L} (${l.nativeName}) and get a Tibetan translation written in Tibetan script. ${l.about}`,
          `${l.about} Write ${L} below and read it back in Tibetan script, not Wylie.`,
          `Turn ${L} text into Tibetan script in a few seconds, free for short text. ${l.about}`,
        ],
    seed + 3,
  );

  const scriptNote = tibetanIsScript
    ? `${L} and Tibetan share a script but not their words, so the translator treats them as two languages.`
    : l.rtl
      ? `${L} is written in ${l.script}. The page shows it in the right direction${fromTibetan ? "" : " as you type"}.`
      : `${L} is written in ${l.script}; ${fromTibetan ? "the translation uses it" : "type it as you normally do"}.`;

  const helloLabel = l.helloMeaning ? `Hello (literally “${l.helloMeaning}”)` : "Hello";

  return {
    slug: pairSlug(l, direction),
    name: `${from} to ${to} Translation`,
    metaTitle,
    metaDescription,
    h1,
    intro,
    beta: true,
    widget: {
      kind: "translate",
      source: fromTibetan ? "bo" : l.code,
      target: fromTibetan ? l.code : "bo",
      placeholder: fromTibetan ? `Paste Tibetan text to translate into ${L}…` : `Type or paste ${L} to translate into Tibetan…`,
      sample: fromTibetan ? `${TIBETAN_HELLO} ${TIBETAN_THANKS}` : sampleText(l),
    },
    highlights: [
      fromTibetan
        ? { title: "Paste Tibetan script", text: "Works with Unicode Tibetan text from any app or website." }
        : { title: "Tibetan script, not Wylie", text: "The translation comes back in Tibetan script (བོད་ཡིག), ready to copy and send." },
      { title: `${L} in its own script`, text: scriptNote },
      { title: "Both directions", text: `Need ${reverse}? It has its own page, linked below.` },
      { title: "More in the editor", text: "Sign in free to translate longer text between Tibetan and more than 90 languages." },
    ],
    steps: [
      fromTibetan ? "Paste your Tibetan text." : `Type or paste your ${L} text.`,
      "Press Translate.",
      `Copy the ${to} translation.`,
    ],
    phrases: [
      {
        meaning: helloLabel,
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
        question: "Is translation finished?",
        answer: `No, it is in beta. It works for everyday text, and we are still improving it. Translation between Tibetan and ${L} is newer and less tested than Tibetan and English, so check anything important with a fluent speaker, and tell us with the thumbs buttons when a result is wrong.`,
      },
      {
        question: `How accurate is ${from} to ${to} translation?`,
        answer: `It uses an AI model and works best on clear, everyday sentences. AI translation between Tibetan and ${L} is harder than between two widely translated languages, so for names, religious texts or legal documents, ask a fluent speaker to review it.`,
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

export const TRANSLATE_PAIRS: TranslatePair[] = PAIR_LANGUAGES.flatMap((language, index) =>
  (["from-tibetan", "to-tibetan"] as const).map((direction) => ({
    slug: pairSlug(language, direction),
    direction,
    language,
    page: buildPage(language, direction, index),
  })),
);

const BY_SLUG = new Map(TRANSLATE_PAIRS.map((p) => [p.slug, p]));

export function getPair(slug: string): TranslatePair | undefined {
  return BY_SLUG.get(slug);
}

/** The same language in the other direction. */
export function reversePair(pair: TranslatePair): TranslatePair {
  const direction: PairDirection = pair.direction === "from-tibetan" ? "to-tibetan" : "from-tibetan";
  return getPair(pairSlug(pair.language, direction))!;
}

/** The next two languages of the same region, same direction (wraps around), for "more tools" links. */
export function neighbourPairs(pair: TranslatePair): TranslatePair[] {
  const region = PAIR_LANGUAGES.filter((l) => l.region === pair.language.region);
  const i = region.indexOf(pair.language);
  return [1, 2].map((step) => getPair(pairSlug(region[(i + step) % region.length], pair.direction))!);
}

/** One language on /translate, with a link in each direction. */
export interface HubLanguage {
  name: string;
  nativeName: string;
  /** Link text and address, e.g. "Hindi → Tibetan" and /translate/hindi-to-tibetan. */
  to: { label: string; href: string };
  from: { label: string; href: string };
}

export interface HubGroup {
  region: PairRegion;
  languages: HubLanguage[];
}

/** The /translate list: regions in their fixed order, languages A to Z inside each. */
export function hubGroups(): HubGroup[] {
  return PAIR_REGIONS.map((region) => ({
    region,
    languages: PAIR_LANGUAGES.filter((l) => l.region === region)
      .sort((a, b) => a.name.localeCompare(b.name, "en"))
      .map((l) => ({
        name: l.name,
        nativeName: l.nativeName,
        to: { label: `${l.name} → Tibetan`, href: pairPath(l, "to-tibetan") },
        from: { label: `Tibetan → ${l.name}`, href: pairPath(l, "from-tibetan") },
      })),
  }));
}
