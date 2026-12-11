// The text of /llms.txt: a plain summary of the product for AI assistants and answer engines.
// Built from the same data as the pages (site.ts, tools.ts), so its links follow SITE_URL and a new
// tool page is listed without editing a second file.

import { TOOLS } from "@/data/tools";
import { PAIR_LANGUAGES, pairPath } from "@/data/translate-pairs";
import { INFO_PAGES } from "@/data/keyboard-pages";
import { PLAY_STORE_URL } from "@/lib/config";
import { PRIVACY_URL, PUBLISHER, SITE_NAME, SUPPORT_EMAIL, TERMS_URL, absoluteUrl } from "@/lib/site";

export function llmsText(): string {
  const tools = TOOLS.map((t) => `- [${t.name}](${absoluteUrl(`/${t.slug}`)}): ${t.metaDescription}`);
  return [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_NAME} is an AI writing assistant for Tibetan (བོད་ཡིག) and English, made by ${PUBLISHER.name}. It checks Tibetan grammar and spelling (including tsheg and shad), suggests tone changes including the honorific (ཞེ་ས) register, translates between Tibetan, English and other languages, and rewrites AI-sounding text to read naturally (Humanizer). It runs on the web and as an Android app with a floating button that works in any app.`,
    "",
    "## Use it",
    `- [Web editor](${absoluteUrl("/writing")}): grammar check, tone, humanize, translate and generate in one editor`,
    `- [Android app on Google Play](${PLAY_STORE_URL})`,
    `- [Home page](${absoluteUrl("/")}): features, pricing and FAQ`,
    "",
    "## Tools",
    ...tools,
    "",
    "## Keyboard and apps",
    ...INFO_PAGES.map((p) => `- [${p.name}](${absoluteUrl(`/${p.slug}`)}): ${p.metaDescription}`),
    "",
    "## Translators",
    `- [All translator pages](${absoluteUrl("/translate")}): Tibetan to and from ${PAIR_LANGUAGES.length} languages besides English (beta)`,
    ...PAIR_LANGUAGES.map(
      (l) => `- ${l.name}: [${l.name} to Tibetan](${absoluteUrl(pairPath(l, "to-tibetan"))}), [Tibetan to ${l.name}](${absoluteUrl(pairPath(l, "from-tibetan"))})`,
    ),
    "",
    "## Facts",
    "- Languages: Tibetan and English for checking and rewriting; translation covers Tibetan, English and many other languages",
    "- Beta: translation, rewrite and tone (honorific included), the Humanizer and Write are in beta; grammar and spelling checks are not",
    "- Plans (usage counted in words; a Tibetan syllable counts as 3 words): Free 5,000 words a day (up to 200 of them for Rewrite, Translate and Write), 500 characters per check; Starter 200,000 words a month; Premium unlimited words and the Humanizer",
    `- Publisher: [${PUBLISHER.name}](${PUBLISHER.url})`,
    `- Contact: ${SUPPORT_EMAIL}`,
    `- [Privacy policy](${PRIVACY_URL})`,
    `- [Terms](${TERMS_URL})`,
    "",
  ].join("\n");
}
