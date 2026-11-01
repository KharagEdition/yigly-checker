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
      "Yigly Checker is an AI writing assistant for Tibetan and English. It checks grammar, spelling and punctuation (including tsheg and shad), adjusts tone, translates between Tibetan, English and other languages, and rewrites text so it reads naturally. It works on the web and as a mobile app.",
  },
  free: {
    question: "Is Yigly Checker free?",
    answer:
      "Yes. The Free plan includes 5,000 words a day for grammar checks, of which up to 200 can be used for Rewrite, Translate and Write. Starter gives 200,000 words a month; Premium has unlimited words and the Humanizer. Each Tibetan syllable counts as 3 words.",
  },
  honorifics: {
    question: "Can Yigly Checker check Tibetan honorifics (ཞེ་ས)?",
    answer:
      "Yes. The grammar check detects the honorific register of your text, and Tone suggestions can rewrite a message in a respectful register for an elder, a teacher or a client.",
  },
  languages: {
    question: "Which languages can it translate?",
    answer:
      "Tibetan and English in both directions, plus many other languages such as Hindi, Nepali and Chinese.",
  },
  humanizer: {
    question: "What does the Humanizer do?",
    answer:
      "The Humanizer rewrites text so it reads naturally, in a voice you choose: Natural, Scholar, Storyteller, Concise or your own writing style. It keeps the meaning and facts of your text. It is part of the Premium plan.",
  },
  otherApps: {
    question: "Does it work in other apps on my phone?",
    answer:
      "On Android, yes: a floating button appears while you type in any app, shows what it found, and writes the fixed text back into the field.",
  },
  privacy: {
    question: "Is my text private?",
    answer:
      "Your text is sent to our server and our AI provider only to produce suggestions. See our Privacy Policy for details. AI suggestions can be wrong, so review them before you accept.",
  },
} satisfies Record<string, FaqItem>;

export type FaqId = keyof typeof FAQ;

/** Display order. */
export const FAQ_IDS: FaqId[] = ["whatIs", "free", "honorifics", "languages", "humanizer", "otherApps", "privacy"];

export const HOME_FAQS: FaqItem[] = FAQ_IDS.map((id) => FAQ[id]);
