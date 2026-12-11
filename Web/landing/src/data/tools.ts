// Tool landing pages (SEO phase 2). One entry per page; rendered by
// src/app/[tool]/page.tsx. Every claim here must be true of the product today,
// and Tibetan examples need a native speaker's review (see docs/seo/PLAN.md).

import type { FaqItem } from "./faq";
import type { MessageKey } from "@/lib/i18n";

/** Which live widget the page embeds (free try, no sign-in) — or none. */
export type ToolWidget =
  | { kind: "grammar"; placeholder: string; sample: string }
  // source / target: a language value the API accepts ("en", "bo", or a code from src/lib/languages.ts).
  | { kind: "translate"; source: string; target: string; placeholder: string; sample: string }
  | { kind: "tone"; tone: "formal" | "standard" | "simple"; actionLabel: MessageKey; placeholder: string; sample: string }
  | { kind: "none" };

/** Message key of a tool's short name, "tool.<slug>.name" (src/lib/i18n/messages/tools.ts). */
export function toolNameKey(slug: string): MessageKey {
  return `tool.${slug}.name` as MessageKey;
}

export interface ToolExample {
  label: string;
  before: string;
  after: string;
  tibetan?: boolean;
}

/** One everyday phrase in both languages of a translator page. */
export interface ToolPhrase {
  meaning: string;
  from: string;
  to: string;
  fromTibetan?: boolean;
  toTibetan?: boolean;
}

export interface ToolPage {
  slug: string;
  /** Short name for links and breadcrumbs. */
  name: string;
  /** <title> without the " | Yigly Checker" suffix — keep under ~45 characters. */
  metaTitle: string;
  /** ≤ 160 characters. */
  metaDescription: string;
  h1: string;
  intro: string;
  widget: ToolWidget;
  /** The feature is in beta (translate, rewrite and tone, humanize, write): the page shows a Beta label. */
  beta?: boolean;
  /** Shown when the page has no free try. */
  premium?: boolean;
  highlights: { title: string; text: string }[];
  steps: string[];
  examples?: ToolExample[];
  phrases?: ToolPhrase[];
  faqs: FaqItem[];
  related: string[];
}

const TIBETAN_SAMPLE = "ང་ཡིག་ཆ་ཞིག་བྲིས་སོང་། བོདཡིག་སློབ་ཀྱི་ཡོད།";

export const TOOLS: ToolPage[] = [
  {
    slug: "tibetan-grammar-checker",
    name: "Tibetan Grammar Checker",
    metaTitle: "Free Tibetan Grammar Checker Online",
    metaDescription:
      "Check Tibetan grammar online for free: particles, case markers, tsheg and shad, honorific register. AI grammar checker for Tibetan and English.",
    h1: "Free Tibetan grammar checker",
    intro:
      "Paste Tibetan or English text and Yigly Checker finds grammar, spelling and punctuation mistakes, explains each one, and gives you the corrected text. No sign-in needed for a quick check.",
    widget: {
      kind: "grammar",
      placeholder: "Type or paste Tibetan or English text…",
      sample: TIBETAN_SAMPLE,
    },
    highlights: [
      { title: "Particles and case markers", text: "Catches missing or wrong particles, such as the ergative after a subject (ང → ངས)." },
      { title: "Tsheg and shad", text: "Finds missing tsheg (་) between syllables and checks sentence-ending shad (།)." },
      { title: "Honorific register", text: "Detects whether your text is written in the honorific (ཞེ་ས) or ordinary register." },
      { title: "English too", text: "The same checker works for English grammar, spelling and punctuation." },
    ],
    steps: [
      "Type or paste your text (Tibetan or English).",
      "Press Check. Yigly Checker reads the whole sentence, not just single words.",
      "Review each correction and its reason, then copy the fixed text.",
    ],
    examples: [
      { label: "Missing ergative particle", before: "ང་ཡིག་ཆ་ཞིག་བྲིས་སོང་།", after: "ངས་ཡིག་ཆ་ཞིག་བྲིས་སོང་།", tibetan: true },
      { label: "Missing tsheg", before: "བོདཡིག་སློབ་ཀྱི་ཡོད།", after: "བོད་ཡིག་སློབ་ཀྱི་ཡོད།", tibetan: true },
      { label: "English agreement", before: "She go to school every day.", after: "She goes to school every day." },
    ],
    faqs: [
      { question: "Is the Tibetan grammar checker free?", answer: "Yes. You can run a few short checks a day on this page without signing in, and the Free plan gives you a daily allowance in the full editor and the Android app." },
      { question: "How does it check Tibetan grammar?", answer: "An AI model reads your whole text and returns a corrected version; Yigly Checker then compares it with your original to show each change with its type and a short explanation." },
      { question: "Is it always right?", answer: "No grammar checker is perfect, and Tibetan is especially hard for AI. Treat each suggestion as advice and accept only the ones you agree with." },
      { question: "Can I check long documents?", answer: "The free check on this page takes up to 300 characters. Sign in to check longer text in the web editor or the Android app." },
    ],
    related: ["tibetan-spell-checker", "tibetan-honorific-converter", "english-to-tibetan-translation", "grammarly-alternative-for-tibetan"],
  },
  {
    slug: "tibetan-spell-checker",
    name: "Tibetan Spell Checker",
    metaTitle: "Tibetan Spell Checker – Tsheg & Spelling",
    metaDescription:
      "Free Tibetan spell checker: find misspelled syllables, missing tsheg (་) and wrong shad (།) in seconds. Works on the web and in the Android app.",
    h1: "Tibetan spell checker",
    intro:
      "Find misspelled syllables and punctuation slips in Tibetan text: missing tsheg, misplaced shad and common spelling mistakes. Paste your text below for a free check.",
    widget: {
      kind: "grammar",
      placeholder: "Paste Tibetan text to check its spelling…",
      sample: "བོདཡིག་སློབ་ཀྱི་ཡོད།",
    },
    highlights: [
      { title: "Tsheg (་) between syllables", text: "The most common Tibetan slip: two syllables run together without a tsheg." },
      { title: "Shad (།) at sentence ends", text: "Checks that sentences end with a shad." },
      { title: "Misspelled syllables", text: "Spots syllables that are spelled wrong in context and suggests the right spelling." },
      { title: "Explained fixes", text: "Every change comes with its type, so you learn the rule, not just the fix." },
    ],
    steps: [
      "Paste your Tibetan text.",
      "Press Check to find spelling and punctuation mistakes.",
      "Copy the corrected text, or keep only the fixes you agree with.",
    ],
    examples: [
      { label: "Missing tsheg", before: "བོདཡིག་སློབ་ཀྱི་ཡོད།", after: "བོད་ཡིག་སློབ་ཀྱི་ཡོད།", tibetan: true },
    ],
    faqs: [
      { question: "What is a tsheg?", answer: "The tsheg (་) is the small dot that separates syllables in Tibetan script. Leaving it out joins two syllables into one and is one of the most common spelling mistakes." },
      { question: "Does it check single words or whole sentences?", answer: "Whole sentences. Context matters in Tibetan, so the checker reads the full text before suggesting a spelling." },
      { question: "Can I use it on my phone?", answer: "Yes. The Android app adds a floating button that checks what you type in any app." },
    ],
    related: ["tibetan-grammar-checker", "tibetan-grammar-app", "tibetan-to-english-translation"],
  },
  {
    slug: "english-to-tibetan-translation",
    beta: true,
    name: "English to Tibetan Translation",
    metaTitle: "English to Tibetan Translator – Free AI",
    metaDescription:
      "Translate English to Tibetan online for free with AI. Natural Tibetan script with tsheg and shad, plus a grammar check for the result.",
    h1: "English to Tibetan translator",
    intro:
      "Type English and get a Tibetan translation in proper Tibetan script. Then check the result with the Tibetan grammar checker or adjust its tone, all in one place.",
    widget: {
      kind: "translate",
      source: "en",
      target: "bo",
      placeholder: "Type English text to translate into Tibetan…",
      sample: "Thank you for your help. See you tomorrow.",
    },
    highlights: [
      { title: "Tibetan script output", text: "Translations are written in Tibetan script (Unicode), ready to paste anywhere." },
      { title: "Proper punctuation", text: "Tibetan output uses tsheg (་) between syllables and shad (།) at sentence ends." },
      { title: "Check the result", text: "Run the translation through the grammar checker before you send it." },
      { title: "Many languages", text: "Besides English, translate between Tibetan and languages such as Hindi, Nepali and Chinese in the app." },
    ],
    steps: [
      "Type or paste English text.",
      "Press Translate to get the Tibetan version.",
      "Copy it, or open the editor to check grammar and tone.",
    ],
    faqs: [
      { question: "Is the English to Tibetan translator free?", answer: "Yes. Translate short texts here without signing in, and use the Free plan's daily allowance for more in the editor and the app." },
      { question: "How accurate is it?", answer: "It uses an AI model and works best on clear, everyday sentences. For anything important — names, religious texts, legal documents — have a fluent speaker review it." },
      { question: "Is translation finished?", answer: "No, it is in beta. It works for everyday text and we are still improving it, so check anything important with a fluent speaker." },
      { question: "Can it translate my name into Tibetan?", answer: "It can transliterate names into Tibetan script, but spellings of names vary, so check the result with a Tibetan speaker." },
    ],
    related: ["tibetan-to-english-translation", "tibetan-grammar-checker", "tibetan-honorific-converter"],
  },
  {
    slug: "tibetan-to-english-translation",
    beta: true,
    name: "Tibetan to English Translation",
    metaTitle: "Tibetan to English Translator – Free AI",
    metaDescription:
      "Translate Tibetan to English online for free. Paste Tibetan script and get a clear English translation that keeps the meaning and register.",
    h1: "Tibetan to English translator",
    intro:
      "Paste Tibetan text and get a clear English translation. Useful for messages, notes and study — and the same app checks your Tibetan writing too.",
    widget: {
      kind: "translate",
      source: "bo",
      target: "en",
      placeholder: "Paste Tibetan text to translate into English…",
      sample: "བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་པས།",
    },
    highlights: [
      { title: "Paste Tibetan script", text: "Works with Unicode Tibetan text from any app or website." },
      { title: "Keeps the register", text: "Honorific wording is reflected in the English where it matters." },
      { title: "Both directions", text: "Switch to English → Tibetan any time." },
      { title: "On your phone", text: "Translate inside any app with the Android floating button." },
    ],
    steps: ["Paste Tibetan text.", "Press Translate.", "Copy the English translation."],
    faqs: [
      { question: "Is the Tibetan to English translator free?", answer: "Yes, for short texts on this page without signing in, and with a daily allowance on the Free plan." },
      { question: "Can it translate classical or religious Tibetan?", answer: "It handles everyday modern Tibetan best. Classical and religious texts use specialised vocabulary, so treat the English as a starting point and consult a scholar for precise work." },
      { question: "Is translation finished?", answer: "No, it is in beta. It works for everyday text and we are still improving it, so check anything important with a fluent speaker." },
      { question: "Can I translate from a photo?", answer: "Not yet — paste the text itself." },
    ],
    related: ["english-to-tibetan-translation", "tibetan-grammar-checker", "tibetan-spell-checker"],
  },
  {
    slug: "tibetan-honorific-converter",
    beta: true,
    name: "Tibetan Honorific Converter",
    metaTitle: "Tibetan Honorific (ཞེ་ས) Converter",
    metaDescription:
      "Rewrite Tibetan in the respectful honorific (ཞེ་ས) register with AI. Write politely to elders, teachers and clients. Free to try, no sign-in.",
    h1: "Tibetan honorific (ཞེ་ས) converter",
    intro:
      "Writing to an elder, a teacher, a lama or a client? Paste your message and Yigly Checker rewrites it in the respectful honorific register, keeping your meaning.",
    widget: {
      kind: "tone",
      tone: "formal",
      actionLabel: "demo.moreRespectful",
      placeholder: "Paste a Tibetan message to rewrite in honorific (ཞེ་ས)…",
      sample: "ཁྱོད་སང་ཉིན་ཡོང་གི་ཡིན་ནམ།",
    },
    highlights: [
      { title: "Honorific vocabulary", text: "Swaps ordinary words for their honorific forms, such as འགྲོ / ཡོང → ཕེབས." },
      { title: "Respectful pronouns", text: "Uses ཁྱེད་རང instead of the casual ཁྱོད." },
      { title: "Two versions", text: "Get two rewrites and pick the one that sounds right." },
      { title: "Formal English too", text: "Works for English messages that need a polite, professional tone." },
    ],
    steps: ["Paste your message.", "Press Make it respectful.", "Pick a version and copy it."],
    examples: [
      { label: "Casual → respectful", before: "ཁྱོད་སང་ཉིན་ཡོང་གི་ཡིན་ནམ།", after: "ཁྱེད་རང་སང་ཉིན་ཕེབས་ཀྱི་ཡིན་ནམ།", tibetan: true },
    ],
    faqs: [
      { question: "What is ཞེ་ས (zhesa)?", answer: "Zhesa is the Tibetan honorific register: a separate set of words used when speaking to or about people you respect, such as elders, teachers and lamas." },
      { question: "Should I always use honorifics?", answer: "Use them for the people you address or talk about, not for yourself — honorific words about yourself sound wrong. Check that the rewrite keeps your own actions in ordinary words." },
      { question: "Is it free?", answer: "Yes — try short messages here without signing in. In the editor, Tone suggestions offer more styles." },
    ],
    related: ["tibetan-grammar-checker", "tibetan-paraphrasing-tool", "english-to-tibetan-translation"],
  },
  {
    slug: "tibetan-paraphrasing-tool",
    beta: true,
    name: "Tibetan Paraphrasing Tool",
    metaTitle: "Tibetan Paraphrasing Tool – Rewrite Text",
    metaDescription:
      "Rewrite Tibetan or English sentences in clearer words with a free AI paraphrasing tool. Get two versions that keep your meaning.",
    h1: "Tibetan paraphrasing tool",
    intro:
      "Say the same thing more clearly. Paste a Tibetan or English sentence and get two rewritten versions that keep your meaning.",
    widget: {
      kind: "tone",
      tone: "simple",
      actionLabel: "editor.rewrite",
      placeholder: "Paste a sentence to rewrite…",
      sample: "Things didn't really go the way that we had planned, so we will need to check the numbers again later.",
    },
    highlights: [
      { title: "Clearer wording", text: "Shorter, plainer sentences without changing what you mean." },
      { title: "Tibetan and English", text: "Rewrites stay in the language you wrote in." },
      { title: "Two versions", text: "Choose the one that fits." },
      { title: "More styles in the editor", text: "Formal, simple, friendly, academic, shorter, longer and more." },
    ],
    steps: ["Paste your text.", "Press Rewrite.", "Pick a version and copy it."],
    faqs: [
      { question: "Will it change my meaning?", answer: "It is designed to keep your meaning and facts. Always read the rewrite before you use it." },
      { question: "Is it free?", answer: "Yes, for short texts here without signing in, and with a daily allowance on the Free plan." },
    ],
    related: ["tibetan-honorific-converter", "tibetan-humanizer", "tibetan-ai-writer"],
  },
  {
    slug: "tibetan-humanizer",
    beta: true,
    name: "Tibetan AI Humanizer",
    metaTitle: "AI Humanizer for Tibetan & English",
    metaDescription:
      "Make AI-written Tibetan and English text sound natural and personal. Choose a voice — Natural, Scholar, Storyteller, Concise or your own.",
    h1: "AI humanizer for Tibetan and English",
    intro:
      "AI drafts often sound stiff and repetitive. The Humanizer rewrites them so they read like a person wrote them — in a voice you choose — without changing what they say.",
    widget: { kind: "none" },
    premium: true,
    highlights: [
      { title: "Removes AI patterns", text: "Cuts stock phrases, filler connectors and inflated wording." },
      { title: "Five voices", text: "Natural, Scholar, Storyteller, Concise — or “My voice”, which follows a sample of your own writing." },
      { title: "Keeps your facts", text: "Names, numbers and claims stay as you wrote them." },
      { title: "Tibetan and English", text: "The rewrite stays in the language of your text." },
    ],
    steps: ["Open the editor and choose Humanize.", "Pick a voice (or paste a sample for My voice).", "Press Humanize and copy the result."],
    examples: [
      {
        label: "Natural voice",
        before: "In today's fast-paced world, learning a language plays a pivotal role in personal growth. Moreover, it allows us to delve into a rich tapestry of cultures.",
        after: "Learning a language is a big part of growing as a person these days. It also lets you get to know different cultures better.",
      },
    ],
    faqs: [
      { question: "Is the Humanizer free?", answer: "The Humanizer is part of the Premium plan. Grammar checks, tone suggestions and translation are available on the Free plan." },
      { question: "What is “My voice”?", answer: "Paste a few sentences you wrote yourself. The Humanizer copies their style — sentence length, word choice, tone — not their content." },
      { question: "Does it work for Tibetan?", answer: "Yes, it rewrites Tibetan as well as English. Tibetan rewrites follow the same rules: plain statements, varied sentences and correct tsheg and shad." },
    ],
    related: ["tibetan-paraphrasing-tool", "tibetan-ai-writer", "tibetan-grammar-checker"],
  },
  {
    slug: "tibetan-ai-writer",
    beta: true,
    name: "Tibetan AI Writer",
    metaTitle: "Tibetan AI Writer – Write in Tibetan",
    metaDescription:
      "Write in Tibetan with AI: drafts for letters, messages, posts and essays in standard, formal, simple, academic or creative style.",
    h1: "Tibetan AI writer",
    intro:
      "Describe what you need — a letter, a social post, a short essay — and Yigly Checker drafts it in Tibetan or English. Then check and polish it in the same editor.",
    widget: { kind: "none" },
    highlights: [
      { title: "Five styles", text: "Standard, formal, simple, academic or creative." },
      { title: "Tibetan or English", text: "Write in the language you need." },
      { title: "Check as you go", text: "Run the draft through the grammar checker and tone tools before you use it." },
      { title: "Your choice of length", text: "Set how long the draft should be." },
    ],
    steps: ["Open the editor and choose Generate.", "Describe what to write and pick a style.", "Edit and check the draft, then copy it."],
    faqs: [
      { question: "Is the AI writer free?", answer: "Yes, within the Free plan's daily allowance. Sign in to use it." },
      { question: "Should I check AI drafts?", answer: "Always. AI can get facts and Tibetan usage wrong; read and edit the draft, and use the grammar checker." },
    ],
    related: ["tibetan-humanizer", "tibetan-grammar-checker", "english-to-tibetan-translation"],
  },
  {
    slug: "tibetan-grammar-app",
    name: "Tibetan Grammar App",
    metaTitle: "Tibetan Grammar App for Android",
    metaDescription:
      "Check Tibetan grammar and spelling in any app on your phone. A floating button shows what it found and fixes it in one tap. Free on Google Play.",
    h1: "Tibetan grammar app for your phone",
    intro:
      "Yigly Checker for Android checks your Tibetan and English while you type — in messaging apps, email, social media or notes. A floating button shows what it found, and one tap writes the fix back into the field.",
    widget: { kind: "none" },
    highlights: [
      { title: "Works in any app", text: "A floating button appears while you type, wherever you type." },
      { title: "Review, rewrite, translate", text: "One sheet to accept fixes, change the tone or translate." },
      { title: "Undo", text: "Changed your mind? Undo the last fix in one tap." },
      { title: "Private by design", text: "It never reads password fields, and you can block apps you don't want checked." },
    ],
    steps: ["Install Yigly Checker from Google Play.", "Turn on the assistant when the app asks.", "Type anywhere and tap the floating button to review fixes."],
    faqs: [
      { question: "Is there an iPhone app?", answer: "The Android app is available on Google Play. On any other device, use the web editor in your browser." },
      { question: "Why does the app need accessibility permission?", answer: "It is how Android lets an app read the text field you are typing in and write the fix back. Yigly Checker never reads password fields." },
      { question: "Is the app free?", answer: "Yes. The Free plan includes a daily allowance; paid plans add more." },
    ],
    related: ["tibetan-grammar-checker", "tibetan-spell-checker", "english-to-tibetan-translation"],
  },
  {
    slug: "grammarly-alternative-for-tibetan",
    name: "Grammarly for Tibetan",
    metaTitle: "Grammarly for Tibetan? Try Yigly Checker",
    metaDescription:
      "Grammarly doesn't check Tibetan. Yigly Checker is a Grammarly-style assistant built for Tibetan: grammar, spelling, honorifics, translation and more.",
    h1: "Looking for Grammarly for Tibetan?",
    intro:
      "Grammarly checks English and around twenty other languages, but not Tibetan (as of its 2026 announcements). Yigly Checker was built for Tibetan first — with English support too.",
    widget: {
      kind: "grammar",
      placeholder: "Try a Tibetan sentence…",
      sample: TIBETAN_SAMPLE,
    },
    highlights: [
      { title: "Tibetan grammar and spelling", text: "Particles, case markers, tsheg and shad." },
      { title: "Honorifics (ཞེ་ས)", text: "Detect and rewrite into the respectful register." },
      { title: "Tibetan ↔ English translation", text: "Built into the same editor and app." },
      { title: "Android assistant", text: "Checks as you type in any app, like Grammarly's keyboard does for English." },
    ],
    steps: ["Paste Tibetan text above for a free check.", "Sign in for longer text and more tools.", "Install the Android app to check in any app."],
    faqs: [
      { question: "Does Grammarly support Tibetan?", answer: "Not as of Grammarly's 2026 announcements, which list English plus about twenty languages for grammar checks. Check Grammarly's site for the latest list." },
      { question: "Can I use Yigly Checker for English too?", answer: "Yes. Grammar checks, tone suggestions, the Humanizer and translation all work for English as well as Tibetan." },
      { question: "Is Yigly Checker affiliated with Grammarly?", answer: "No. Yigly Checker is made by Kharag Edition and is not affiliated with Grammarly." },
    ],
    related: ["tibetan-grammar-checker", "tibetan-grammar-app", "tibetan-humanizer"],
  },
  {
    slug: "english-grammar-checker",
    name: "English Grammar Checker",
    metaTitle: "Free English Grammar Checker Online",
    metaDescription:
      "Check English grammar, spelling and punctuation online for free. See each mistake with a short reason and copy the corrected text. No sign-in.",
    h1: "Free English grammar checker",
    intro:
      "Paste English text and Yigly Checker finds grammar, spelling and punctuation mistakes, explains each one in a few words, and gives you the corrected text. No sign-in needed for a quick check.",
    widget: {
      kind: "grammar",
      placeholder: "Type or paste English text…",
      sample: "She go to school every day and dont like to do homeworks.",
    },
    highlights: [
      { title: "Grammar", text: "Subject and verb agreement, tenses, articles and prepositions." },
      { title: "Spelling and punctuation", text: "Typos, missing apostrophes and commas, doubled words." },
      { title: "A reason for every fix", text: "Each correction shows what changed and why, so you learn as you go." },
      { title: "Tibetan too", text: "The same checker works for Tibetan, which most grammar checkers do not support." },
    ],
    steps: [
      "Type or paste your English text.",
      "Press Check.",
      "Review each correction and its reason, then copy the fixed text.",
    ],
    examples: [
      { label: "Agreement", before: "She go to school every day.", after: "She goes to school every day." },
      { label: "Apostrophe", before: "I dont know.", after: "I don't know." },
    ],
    faqs: [
      { question: "Is the English grammar checker free?", answer: "Yes. You can run a few short checks a day on this page without signing in, and the Free plan gives you a daily allowance in the full editor and the Android app." },
      { question: "How long can my text be?", answer: "The free check on this page takes up to 300 characters. Sign in to check longer text in the web editor." },
      { question: "Is it always right?", answer: "No grammar checker is perfect. Treat each suggestion as advice and accept only the ones you agree with." },
      { question: "Does it work for people learning English?", answer: "Yes. Every correction comes with a short reason, which helps when English is your second language." },
    ],
    related: ["ai-rewriter", "ai-tone-changer", "tibetan-grammar-checker", "english-to-tibetan-translation"],
  },
  {
    slug: "ai-rewriter",
    beta: true,
    name: "AI Rewriter",
    metaTitle: "AI Rewriter – Rewrite Sentences Free",
    metaDescription:
      "Rewrite a sentence or paragraph in clear, natural wording with a free AI rewriter. Get two versions that keep your meaning. No sign-in needed.",
    h1: "AI rewriter for sentences and paragraphs",
    intro:
      "Paste a sentence or a short paragraph and get two rewritten versions in clear, natural wording. Your meaning and your facts stay the same.",
    widget: {
      kind: "tone",
      tone: "standard",
      actionLabel: "editor.rewrite",
      placeholder: "Paste a sentence or paragraph to rewrite…",
      sample: "Due to the fact that the meeting was moved, we was not able to finish the report in time.",
    },
    highlights: [
      { title: "Clear, natural wording", text: "Awkward or wordy sentences come back easier to read." },
      { title: "Two versions", text: "Pick the one that sounds like you." },
      { title: "Keeps your meaning", text: "Names, numbers and claims stay as you wrote them." },
      { title: "More styles in the editor", text: "Formal, simple, friendly, academic, shorter, longer and more." },
    ],
    steps: ["Paste your text.", "Press Rewrite.", "Pick a version and copy it."],
    faqs: [
      { question: "Is the AI rewriter free?", answer: "Yes, for short texts here without signing in, and with a daily allowance on the Free plan." },
      { question: "Will it change what I mean?", answer: "It is designed to keep your meaning and facts. Always read the rewrite before you use it." },
      { question: "Which languages does it rewrite?", answer: "English and Tibetan. The rewrite stays in the language you wrote in." },
    ],
    related: ["ai-tone-changer", "ai-humanizer", "english-grammar-checker", "tibetan-paraphrasing-tool"],
  },
  {
    slug: "ai-tone-changer",
    beta: true,
    name: "AI Tone Changer",
    metaTitle: "AI Tone Changer – Make Text Formal",
    metaDescription:
      "Change the tone of your writing with AI. Make a message formal and polite here for free, or pick friendly, simple, academic and more in the editor.",
    h1: "AI tone changer",
    intro:
      "The same message can sound rude or respectful depending on its tone. Paste yours and get two formal, polite versions. The editor has more tones: friendly, simple, academic, shorter, longer and funny.",
    widget: {
      kind: "tone",
      tone: "formal",
      actionLabel: "editor.rewrite",
      placeholder: "Paste a message to make formal…",
      sample: "hey, send me the file today, i need it asap",
    },
    highlights: [
      { title: "Formal and polite", text: "Turns a blunt message into one you can send to a teacher, a client or an office." },
      { title: "Two versions", text: "Choose the one that fits the person you are writing to." },
      { title: "More tones in the editor", text: "Friendly, simple, standard, academic, shorter, longer and funny." },
      { title: "Tibetan honorifics", text: "For Tibetan, the formal tone uses the respectful honorific (ཞེ་ས) register." },
    ],
    steps: ["Paste your message.", "Press Rewrite.", "Pick a version and copy it."],
    faqs: [
      { question: "Which tones can I choose?", answer: "This page makes text formal. In the editor you can choose formal, simple, standard, friendly, academic, shorter, longer or funny." },
      { question: "Is the tone changer free?", answer: "Yes, for short texts here without signing in, and with a daily allowance on the Free plan." },
      { question: "Does it work in Tibetan?", answer: "Yes. A formal Tibetan rewrite uses honorific words for the person you address." },
    ],
    related: ["ai-rewriter", "tibetan-honorific-converter", "ai-humanizer", "english-grammar-checker"],
  },
  {
    slug: "ai-humanizer",
    beta: true,
    name: "AI Humanizer",
    metaTitle: "AI Humanizer – Make AI Text Sound Human",
    metaDescription:
      "Rewrite AI-written text so it reads like a person wrote it. Removes stock AI phrases, keeps your facts, and follows a voice you choose. Premium.",
    h1: "AI humanizer: make AI text sound like you",
    intro:
      "Text from an AI chatbot is easy to spot: the same stock phrases, the same rhythm, too many big words. The Humanizer rewrites it in plain, varied sentences, in a voice you choose, and leaves your facts alone.",
    widget: { kind: "none" },
    premium: true,
    highlights: [
      { title: "Cuts stock AI phrases", text: "Phrases such as “in today's fast-paced world” and “plays a pivotal role” are replaced with plain words." },
      { title: "A voice you choose", text: "Natural, Scholar, Storyteller or Concise." },
      { title: "My voice", text: "Paste a few sentences you wrote, and the rewrite follows their style." },
      { title: "Keeps your facts", text: "Names, numbers and claims stay as you wrote them." },
    ],
    steps: ["Open the editor and choose Humanize.", "Pick a voice (or paste a sample for My voice).", "Press Humanize and copy the result."],
    examples: [
      {
        label: "Natural voice",
        before: "In today's fast-paced world, learning a language plays a pivotal role in personal growth. Moreover, it allows us to delve into a rich tapestry of cultures.",
        after: "Learning a language is a big part of growing as a person these days. It also lets you get to know different cultures better.",
      },
    ],
    faqs: [
      { question: "Is the AI humanizer free?", answer: "The Humanizer is part of the Premium plan. Grammar checks, tone changes and translation are available on the Free plan." },
      { question: "Does it promise to pass AI detectors?", answer: "No. It makes text read naturally; it does not promise any result from an AI detector, and you should follow the rules of your school or workplace about AI use." },
      { question: "Which languages does it work in?", answer: "English and Tibetan. The rewrite stays in the language of your text." },
    ],
    related: ["ai-rewriter", "ai-tone-changer", "tibetan-humanizer", "english-grammar-checker"],
  },
];

export function getTool(slug: string): ToolPage | undefined {
  return TOOLS.find((t) => t.slug === slug);
}
