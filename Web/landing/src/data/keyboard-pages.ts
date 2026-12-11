// Keyboard and app pages: /tibetan-keyboard, /tibetan-keyboard-android, /tibetan-keyboard-iphone,
// /wylie-keyboard, /wylie-to-tibetan and /download. Rendered by src/components/keyboard/InfoPageView.tsx.
//
// Every claim is checked against the code (2026-12-11): Android keyboard in
// Android/YiglyChecker/.../keyboard/, iOS keyboard in iOS/Keyboard and iOS/Packages/YiglyCore, and
// docs/design/MOBILE-PARITY.md. Android is live on Google Play inside the Yigly Checker app; the
// iPhone keyboard is written but has not been built on a Mac or listed in the App Store, so the pages
// say only "coming soon" (never "built" or "ready"). Grammar and spelling (Check, Review) are never
// called beta; the other AI tools are (owner rule 2026-12-11). Do not add a
// feature here before it ships, and remove one if it is taken out. Long SEO copy stays English, as on
// the tool pages; the page says so in Tibetan (tool.englishOnly).

import type { Metadata } from "next";
import type { FaqItem } from "./faq";
import { intlLanguagesForEnglishPath } from "./intl-pages";

export interface InfoItem {
  title: string;
  text: string;
}

export interface InfoSection {
  title: string;
  intro?: string;
  items?: InfoItem[];
  /** A numbered list (setup steps). */
  steps?: string[];
  /** Wylie → Tibetan examples, shown as a table (tests convert each one). */
  wylie?: { wylie: string; tibetan: string; note?: string }[];
}

export type StoreBlock = "keyboard" | "android" | "iphone" | "none";

export interface InfoPage {
  slug: string;
  /** Short name for links and breadcrumbs. */
  name: string;
  /** <title> without " | Yigly Checker": at most 44 characters. */
  metaTitle: string;
  /** 110–160 characters. */
  metaDescription: string;
  h1: string;
  intro: string;
  /** Which store buttons the hero shows. */
  store: StoreBlock;
  sections: InfoSection[];
  faqs: FaqItem[];
  /** Addresses of related pages ("/wylie-keyboard", "/translate"). */
  related: string[];
}

const ANDROID_STEPS = [
  "Install Yigly Checker from Google Play and sign in if you want the AI tools.",
  "Open Settings › System › Languages & input › On-screen keyboard and turn on Yigly. The menu names differ a little between phone makers.",
  "In any text field, open the keyboard picker and choose Yigly.",
  "Tap the བོད / ABC key to switch between Tibetan and English, and the wylie key to type Wylie.",
];

const IPHONE_STEPS = [
  "Install Yigly Checker from the App Store (once it is listed).",
  "Open Settings › General › Keyboard › Keyboards.",
  "Tap Add New Keyboard… and choose Yigly.",
  "In any app, hold the globe key and pick Yigly.",
];

const PRIVACY: InfoItem[] = [
  { title: "Off in password fields", text: "In password fields Yigly learns nothing, suggests nothing and sends nothing. In private (incognito) fields it learns and sends nothing. The AI buttons are hidden in both." },
  { title: "Typing stays on your phone", text: "Typing, Wylie conversion and word suggestions run on the phone. Text goes to Yigly only after you open ✨ or tap an AI button." },
  { title: "Your clipboard and photo stay put", text: "Clipboard history and a photo background are kept on the phone and never uploaded." },
];

const WYLIE_EXAMPLES = [
  { wylie: "ka kha ga nga", tibetan: "ཀ་ཁ་ག་ང", note: "The first four letters. A space types a tsheg (་)." },
  { wylie: "bkra shis bde legs/", tibetan: "བཀྲ་ཤིས་བདེ་ལེགས།", note: "Tashi delek. A slash types a shad (།)." },
  { wylie: "thugs rje che/", tibetan: "ཐུགས་རྗེ་ཆེ།", note: "Thank you." },
  { wylie: "legs/_thugs", tibetan: "ལེགས། ཐུགས", note: "An underscore types a plain space, as after a shad." },
  { wylie: "bsgrubs", tibetan: "བསྒྲུབས", note: "Prefix, superscript, subscript and two suffixes in one syllable." },
  { wylie: "g.yag", tibetan: "གཡག", note: "A dot keeps g as a prefix before y." },
  { wylie: "gyag", tibetan: "གྱག", note: "Without the dot, y is subjoined under g." },
  { wylie: "'od", tibetan: "འོད", note: "An apostrophe is the letter a-chung (འ)." },
  { wylie: "oM ma Ni pad+me hUM:", tibetan: "ཨོཾ་མ་ཎི་པདྨེ་ཧཱུཾ༔", note: "Capitals and + spell Sanskrit stacks and marks." },
];

export const INFO_PAGES: InfoPage[] = [
  {
    slug: "tibetan-keyboard",
    name: "Tibetan Keyboard",
    metaTitle: "Tibetan Keyboard for Android and iPhone",
    metaDescription:
      "Yigly's Tibetan keyboard types Tibetan script, Wylie and English, with word suggestions, themes and writing help. On Google Play now, iPhone soon.",
    h1: "Tibetan keyboard for your phone",
    intro:
      "Yigly Checker comes with its own keyboard. Type Tibetan on a standard layout, type Wylie and get Tibetan script, or switch to English, all from one keyboard. It is on Android today, inside the Yigly Checker app on Google Play. The iPhone version is coming soon.",
    store: "keyboard",
    sections: [
      {
        title: "Three ways to type",
        items: [
          { title: "Tibetan layout", text: "A standard Tibetan layout based on the Tibetan keyboard in Windows, with a stack key for subjoined letters, a shift page and Tibetan digits (༡༢༣)." },
          { title: "Wylie", text: "Type romanised Tibetan such as bkra shis. The Tibetan appears above the keys as you type and becomes བཀྲ་ཤིས when you press space." },
          { title: "English", text: "A full English keyboard with suggestions and autocorrect that learns the words you use." },
          { title: "One keyboard", text: "One key switches between Tibetan and English, and Wylie has its own key. You choose which one the keyboard opens with." },
        ],
      },
      {
        title: "Suggestions that know Tibetan",
        items: [
          { title: "Tibetan word suggestions", text: "The keyboard suggests the next syllable and fixes common slips, and it learns your own words." },
          { title: "Undo a correction", text: "Backspace right after an autocorrection puts back what you typed. Autocorrect, double-space full stop and capitals can each be turned off." },
          { title: "Long press for more", text: "Hold a key for its other letters and marks, and slide along the space bar to move the cursor." },
        ],
      },
      {
        title: "Make it yours",
        items: [
          { title: "Seven colour themes", text: "Paper, Night, Snow, Saffron, Maroon, Turquoise and Juniper, each in light and dark." },
          { title: "Your own photo", text: "Put a photo behind the keys and dim it to taste (Premium). The photo stays on your phone." },
          { title: "Size and keys", text: "Make the keyboard 80–130% as tall and the key letters 80–140% as big, or hide the key borders." },
          { title: "Clipboard and emoji", text: "Clipboard history with pinned items, kept on the phone for as long as you choose, and emoji with your skin tone remembered." },
        ],
      },
      {
        title: "Writing help in the keyboard",
        intro: "Sign in to the Yigly Checker app to use these. Rewrite, Reply, Translate, Humanize and the More tools are in beta; Humanize is part of Premium.",
        items: [
          { title: "AI buttons", text: "Up to three buttons above the keys: pick from Check, Rewrite, Humanize and Translate, in the order you like." },
          { title: "The ✨ panel", text: "Review, Rewrite in nine styles, Reply, Humanize, Translate, and More (summary, continue, explain), on the text in the field you are typing in." },
          { title: "Undo", text: "An undo key takes back a change the panel made." },
        ],
      },
      { title: "Private by design", items: PRIVACY },
    ],
    faqs: [
      { question: "Is the Tibetan keyboard free?", answer: "Yes. It is part of the free Yigly Checker app. Typing Tibetan, Wylie and English, suggestions, themes, sounds and the clipboard are free. The AI tools use your plan's allowance, and a photo background and Humanize are part of Premium." },
      { question: "Does it work on iPhone?", answer: "Not yet. The iPhone keyboard is coming to the App Store soon. Until then you can use the web editor in your phone's browser." },
      { question: "Can I type Tibetan in Wylie?", answer: "Yes. Turn on the Wylie key and type Extended Wylie (EWTS), for example bkra shis bde legs. Each syllable turns into Tibetan script when you press space." },
      { question: "Does it have swipe typing?", answer: "Not yet. You tap each key. Swipe (glide) typing, a one-handed mode and emoji search are not in the keyboard today." },
      { question: "Does the keyboard send what I type?", answer: "No. Typing and suggestions work on your phone. Text is sent to Yigly only when you open ✨ or tap an AI button, and the keyboard is off in password fields." },
    ],
    related: ["/tibetan-keyboard-android", "/tibetan-keyboard-iphone", "/wylie-keyboard", "/wylie-to-tibetan", "/tibetan-grammar-checker", "/download"],
  },
  {
    slug: "tibetan-keyboard-android",
    name: "Tibetan Keyboard for Android",
    metaTitle: "Tibetan Keyboard for Android (Free)",
    metaDescription:
      "Type Tibetan, Wylie and English in any Android app with the free Yigly keyboard. Set it up in a minute: install Yigly Checker from Google Play.",
    h1: "Tibetan keyboard for Android",
    intro:
      "Install Yigly Checker from Google Play, turn on the Yigly keyboard, and type Tibetan, Wylie or English in any app: messages, email, social media and notes. It needs Android 8.0 or newer.",
    store: "android",
    sections: [
      { title: "Set it up", steps: ANDROID_STEPS },
      {
        title: "Made for Android phones",
        items: [
          { title: "Number pad", text: "Number, PIN, phone and date fields get a number pad. Number and date fields can type Tibetan digits." },
          { title: "Landscape", text: "Turn the phone and choose a full-width keyboard, a split keyboard for two thumbs, or a split keyboard with a number pad in the middle." },
          { title: "Key sounds", text: "Three key sounds (Soft click, Typewriter and Pop) and key vibration, each on its own switch. Sounds stay quiet when the phone is on silent." },
          { title: "Voice key", text: "The microphone key switches to your phone's own voice typing, such as Google voice typing, when the phone has one." },
        ],
      },
      {
        title: "Tibetan, Wylie and English",
        items: [
          { title: "Tibetan layout", text: "A standard layout with a stack key, a shift page and Tibetan digits, plus an optional number row." },
          { title: "Wylie", text: "Type Extended Wylie and watch the Tibetan appear above the keys. Space, return or a slash finishes the syllable." },
          { title: "Suggestions", text: "Tibetan and English word suggestions and autocorrect that learn your words." },
          { title: "Themes and size", text: "Seven colour themes in light and dark, your own photo (Premium), and sliders for height and key size." },
        ],
      },
      {
        title: "The Yigly button works with any keyboard",
        intro: "Prefer another keyboard? The Yigly Checker app also has a floating button (turned on in Settings › Accessibility) that checks what you type with whichever keyboard you use.",
      },
      { title: "Private by design", items: PRIVACY },
    ],
    faqs: [
      { question: "How do I get the Tibetan keyboard on Android?", answer: "Install Yigly Checker from Google Play, then turn on Yigly in Settings › System › Languages & input › On-screen keyboard, and choose it from the keyboard picker in any text field." },
      { question: "Is it a separate app?", answer: "No. The keyboard comes inside the Yigly Checker app, so one install gives you the keyboard, the floating button and the app's editor." },
      { question: "Which Android versions does it support?", answer: "Android 8.0 (Oreo) and newer." },
      { question: "Can I use Wylie and the Tibetan layout together?", answer: "Yes. The wylie key turns Wylie on and off at any time, and the བོད / ABC key switches between Tibetan and English." },
      { question: "Is my typing sent anywhere?", answer: "No. Typing and suggestions stay on the phone. Text is sent to Yigly only when you use an AI tool, and never from password fields." },
    ],
    related: ["/tibetan-keyboard", "/wylie-keyboard", "/tibetan-grammar-app", "/tibetan-keyboard-iphone", "/download"],
  },
  {
    slug: "tibetan-keyboard-iphone",
    name: "Tibetan Keyboard for iPhone",
    metaTitle: "Tibetan Keyboard for iPhone (Coming Soon)",
    metaDescription:
      "The Yigly Tibetan keyboard for iPhone is coming to the App Store soon: Tibetan layout, Wylie typing, English, word suggestions and themes.",
    h1: "Tibetan keyboard for iPhone",
    intro:
      "The Yigly keyboard for iPhone is coming to the App Store soon. It brings the same Tibetan layout, Wylie typing, English keyboard, suggestions, themes and writing help as the Android keyboard. Until it is listed, you can use Yigly in your phone's browser.",
    store: "iphone",
    sections: [
      {
        title: "What it will have",
        items: [
          { title: "Tibetan, Wylie and English", text: "The same Tibetan layout as on Android, Wylie with the Tibetan shown as you type, and an English keyboard." },
          { title: "Suggestions", text: "Tibetan and English word suggestions, long press for more letters, and emoji with your skin tone." },
          { title: "Themes", text: "The seven colour themes in light and dark, your own photo (Premium), and sliders for height and key size." },
          { title: "Writing help", text: "The AI buttons and the ✨ panel with Review, Rewrite, Reply, Humanize, Translate and More, once you sign in. Rewrite, Reply, Humanize, Translate and More are in beta." },
        ],
      },
      {
        title: "About Allow Full Access",
        intro: "iPhone asks you to allow Full Access before a keyboard can go online. Typing Tibetan, Wylie and English works without it. Yigly needs it for the AI tools, and for extras such as clipboard history, key sounds and themes.",
      },
      { title: "How you will turn it on", steps: IPHONE_STEPS },
    ],
    faqs: [
      { question: "When will the Tibetan keyboard be on the App Store?", answer: "Soon. This page will link to the App Store as soon as it is listed. There is no date yet." },
      { question: "What can I use on iPhone today?", answer: "The web editor works in your phone's browser: check Tibetan and English, translate and rewrite, then copy the text into any app." },
      { question: "Will it have Wylie?", answer: "Yes. Wylie typing is part of the iPhone keyboard, as it is on Android." },
      { question: "Why does it ask for Full Access?", answer: "iPhone only lets a keyboard go online with Full Access. Typing works without it; the AI tools need it to send your text to Yigly when you ask them to." },
    ],
    related: ["/tibetan-keyboard", "/tibetan-keyboard-android", "/wylie-to-tibetan", "/download"],
  },
  {
    slug: "wylie-keyboard",
    name: "Wylie Keyboard",
    metaTitle: "Wylie Keyboard: Type Tibetan in Wylie",
    metaDescription:
      "Type Tibetan with Latin letters: the Yigly keyboard turns Wylie (EWTS) into Tibetan script as you type. Learn how Wylie works, with examples.",
    h1: "Wylie keyboard: type Tibetan with Latin letters",
    intro:
      "Wylie is a way of writing Tibetan with the Latin alphabet: bkra shis bde legs for བཀྲ་ཤིས་བདེ་ལེགས. The Yigly keyboard turns Wylie into Tibetan script as you type, so you can write Tibetan without learning a new layout.",
    store: "keyboard",
    sections: [
      {
        title: "What is Wylie?",
        intro:
          "Wylie transliteration was published by the American scholar Turrell V. Wylie in 1959. It spells each Tibetan letter with Latin letters, so a word is written the way it is spelled in Tibetan, not the way it sounds. Extended Wylie (EWTS), from the Tibetan and Himalayan Library, adds ways to write Sanskrit letters, marks and punctuation. The Yigly keyboard and converter use EWTS.",
      },
      {
        title: "How typing Wylie gives you Tibetan",
        steps: [
          "Turn on the Wylie key in the Yigly keyboard.",
          "Type a syllable in Wylie, such as bkra. The Tibetan (བཀྲ) shows above the keys as you type.",
          "Press space: the syllable becomes Tibetan script and a tsheg (་) is added.",
          "Type a slash (/) for a shad (།). Turn Wylie off to use the Tibetan layout again.",
        ],
      },
      { title: "Wylie examples", wylie: WYLIE_EXAMPLES },
      {
        title: "Spelling, not sound",
        intro:
          "Phonetic spellings such as \"tashi delek\" are not Wylie and will not give the right Tibetan. Wylie writes every letter, including the silent ones: bkra shis bde legs. Capital letters matter too: T, D and N are the retroflex letters used in Sanskrit words.",
      },
    ],
    faqs: [
      { question: "Is Wylie the same as EWTS?", answer: "EWTS (Extended Wylie) is Wylie with additions for Sanskrit, marks and punctuation. Ordinary Tibetan words are written the same way in both. The Yigly keyboard follows EWTS." },
      { question: "Can I try Wylie without installing anything?", answer: "Yes. The free Wylie to Tibetan converter on this site turns Wylie into Tibetan script in your browser." },
      { question: "Which keyboards have Wylie?", answer: "The Yigly keyboard on Android has it today. The iPhone keyboard, coming soon, has it too." },
      { question: "Why does a syllable look wrong?", answer: "Usually a letter is missing or in the wrong case. Wylie needs the full spelling, with silent prefixes and suffixes, and lower case for ordinary letters." },
    ],
    related: ["/wylie-to-tibetan", "/tibetan-keyboard", "/tibetan-keyboard-android", "/tibetan-spell-checker"],
  },
  {
    slug: "wylie-to-tibetan",
    name: "Wylie to Tibetan Converter",
    metaTitle: "Wylie to Tibetan Converter (Unicode)",
    metaDescription:
      "Convert Wylie (EWTS) to Tibetan Unicode script instantly. Free online converter that runs in your browser: nothing is sent anywhere, no sign-in.",
    h1: "Wylie to Tibetan converter",
    intro:
      "Type or paste Extended Wylie (EWTS) and get Tibetan Unicode script as you type. It runs in your browser, so nothing you type is sent anywhere. Free, with no sign-in and no length limit.",
    store: "none",
    sections: [
      {
        title: "How to use it",
        steps: [
          "Type or paste Wylie in the first box, for example bkra shis bde legs/.",
          "The Tibetan appears in the second box as you type.",
          "Copy the Tibetan and paste it into any app or document.",
        ],
      },
      { title: "Wylie examples", wylie: WYLIE_EXAMPLES },
      {
        title: "The same converter as the Yigly keyboard",
        intro:
          "This page uses the converter inside the Yigly keyboard, based on BDRC's open-source EWTS converter. It is tested with the same 210 test cases as the Yigly keyboards. If a syllable is not valid Wylie, the converter lists it under the result so you can check it.",
      },
    ],
    faqs: [
      { question: "Is the Wylie converter free?", answer: "Yes. It is free, needs no sign-in, and has no length limit." },
      { question: "Is my text sent anywhere?", answer: "No. The conversion runs in your browser. Nothing you type leaves the page." },
      { question: "Which Wylie does it accept?", answer: "Extended Wylie (EWTS), strictly: the same rules as the Tibetan and Himalayan Library's standard. Phonetic spellings such as \"tashi delek\" are not Wylie." },
      { question: "Can it convert Tibetan back to Wylie?", answer: "Not yet. It converts Wylie to Tibetan Unicode only." },
      { question: "Why do I see boxes instead of Tibetan?", answer: "Your device is missing a Tibetan font. The text is still correct Unicode and will show properly where a Tibetan font is installed." },
    ],
    related: ["/wylie-keyboard", "/tibetan-keyboard", "/tibetan-spell-checker", "/translate"],
  },
  {
    slug: "download",
    name: "Download",
    metaTitle: "Download Yigly Checker: All Apps",
    metaDescription:
      "Every way to use Yigly Checker, and which versions you can install today: the website, the Android app and Tibetan keyboard, Windows, iPhone, Mac and Chrome.",
    h1: "Get Yigly Checker",
    intro: "Use Yigly Checker wherever you write. Here is every version, and which ones you can install today.",
    store: "none",
    sections: [],
    faqs: [
      { question: "Is Yigly Checker free?", answer: "Yes. Every version has the Free plan, with a daily allowance. Premium adds the Humanizer, a photo keyboard background and more." },
      { question: "Is there an iPhone app?", answer: "It is coming to the App Store soon. Until then, use the website in your phone's browser." },
      { question: "Is there a Mac app?", answer: "Not yet. A Mac app is planned. On a Mac, use the website in your browser." },
      { question: "Do I need a new account for each app?", answer: "No. Sign in with the same account everywhere and your plan comes with you." },
    ],
    related: ["/tibetan-keyboard", "/tibetan-grammar-app", "/tibetan-grammar-checker", "/translate"],
  },
];

export function getInfoPage(slug: string): InfoPage {
  const page = INFO_PAGES.find((p) => p.slug === slug);
  if (!page) throw new Error(`No info page ${slug}`);
  return page;
}

/** Title, description, canonical and share cards of an info page. */
export function infoMetadata(slug: string): Metadata {
  const { metaTitle: title, metaDescription: description } = getInfoPage(slug);
  const path = `/${slug}`;
  return {
    title,
    description,
    // /tibetan-keyboard names its Japanese, Chinese and Korean versions back (hreflang is two-way).
    alternates: { canonical: path, languages: intlLanguagesForEnglishPath(path) },
    openGraph: { title, description, url: path },
    twitter: { title, description },
  };
}
