// Home-page FAQ. Shown in the FAQ section and emitted as FAQPage structured
// data, so every answer must be true of the product as it ships today.
// This English text is the source for the JSON-LD (always English) and for the
// English interface; the Tibetan versions live in lib/i18n/messages/site.ts.

export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ = {
  whatIs: {
    question: "What is Yigly Checker?",
    answer:
      "Yigly Checker is a Tibetan and English grammar checker. It checks grammar, spelling and punctuation (including tsheg and shad). Its AI tools, in beta, translate between Tibetan and 95 languages, rewrite text, change its tone (including Tibetan honorifics), make it read naturally and write drafts. It works on the web, on Android (with a Tibetan keyboard) and on Windows.",
  },
  free: {
    question: "Is Yigly Checker free?",
    answer:
      "Yes. The Free plan includes 5,000 words a day for grammar checks, of which up to 200 can be used for Rewrite, Translate and Write. Starter gives 200,000 words a month; Premium has unlimited words and the Humanizer. Each Tibetan syllable counts as 3 words.",
  },
  honorifics: {
    question: "Can Yigly Checker check Tibetan honorifics (ཞེ་ས)?",
    answer:
      "Yes. The grammar check detects the honorific register of your text, and Tone suggestions (beta) can rewrite a message in a respectful register for an elder, a teacher or a client.",
  },
  languages: {
    question: "Which languages can it translate?",
    answer:
      "95 languages. Translation is in beta. It translates Tibetan and English in both directions, and Tibetan to and from languages such as Hindi, Nepali, Chinese and Japanese. Have important texts checked by a fluent reader.",
  },
  humanizer: {
    question: "What does the Humanizer do?",
    answer:
      "The Humanizer (beta) rewrites text so it reads naturally, in a voice you choose: Natural, Scholar, Storyteller, Concise or your own writing style. It keeps the meaning and facts of your text. It is part of the Premium plan.",
  },
  otherApps: {
    question: "Does it work in other apps on my phone?",
    answer:
      "On Android, yes: a floating button appears while you type in any app, shows what it found, and writes the fixed text back into the field.",
  },
  keyboard: {
    question: "Is there a Tibetan keyboard?",
    answer:
      "Yes, on Android: the Yigly app comes with a keyboard for Tibetan, Wylie (Tibetan typed with Latin letters) and English that works in any app. The iPhone keyboard is coming soon.",
  },
  devices: {
    question: "Which devices does Yigly Checker work on?",
    answer:
      "It works on the web in any browser, on Android (Google Play) and on Windows (desktop app). The iPhone app, the Mac app and the Chrome extension are coming soon.",
  },
  privacy: {
    question: "Is my text private?",
    answer:
      "Your text is sent to our server and our AI provider only to produce suggestions. See our Privacy Policy for details. AI suggestions can be wrong, so review them before you accept.",
  },
} satisfies Record<string, FaqItem>;

export type FaqId = keyof typeof FAQ;

/** Display order. */
export const FAQ_IDS: FaqId[] = ["whatIs", "free", "languages", "honorifics", "humanizer", "keyboard", "devices", "otherApps", "privacy"];

export const HOME_FAQS: FaqItem[] = FAQ_IDS.map((id) => FAQ[id]);
