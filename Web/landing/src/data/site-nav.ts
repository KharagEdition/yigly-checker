// ============================================
// What Yigly is, in one place: the home page sections, the navigation bar and the footer all read
// these lists, so a page address or a status (live / coming soon / beta) changes once.
//
// Grammar and spelling checks are the finished product: no badge. The AI tools (translation,
// rewrite and tone, humanizer, writer) are in beta and say so wherever they are linked.
// Statuses must be true today; marketing-honesty.test.tsx checks them.
// ============================================

import type { MessageKey } from "@/lib/i18n";
import { toolNameKey } from "@/data/tools";
import { APP_STORE_URL, PLAY_STORE_URL, WINDOWS_DOWNLOAD_URL } from "@/lib/config";

export interface NavLink {
  href: string;
  label: MessageKey;
  /** An AI tool still in beta: shown with a "Beta" badge. */
  beta?: boolean;
}

const tool = (slug: string, beta = false): NavLink => ({ href: `/${slug}`, label: toolNameKey(slug), beta });

/** Grammar and spelling checks: the core product, not beta. */
export const CHECK_TOOLS: NavLink[] = [
  tool("tibetan-grammar-checker"),
  tool("tibetan-spell-checker"),
  tool("english-grammar-checker"),
  tool("tibetan-grammar-app"),
  tool("grammarly-alternative-for-tibetan"),
];

/** AI writing tools (beta). */
export const AI_TOOLS: NavLink[] = [
  tool("ai-rewriter", true),
  tool("ai-tone-changer", true),
  tool("tibetan-honorific-converter", true),
  tool("tibetan-paraphrasing-tool", true),
  tool("ai-humanizer", true),
  tool("tibetan-humanizer", true),
  tool("tibetan-ai-writer", true),
];

/** The navigation bar's Tools menu: one entry per kind of tool. */
export const NAV_TOOLS: NavLink[] = [
  tool("tibetan-grammar-checker"),
  tool("english-grammar-checker"),
  { href: "/translate", label: "nav.tools.translator", beta: true },
  tool("ai-rewriter", true),
  tool("ai-tone-changer", true),
  tool("tibetan-honorific-converter", true),
  tool("ai-humanizer", true),
  tool("tibetan-ai-writer", true),
];

/** Translator languages linked from the home page and the footer (codes = /translate/<pair> slugs). */
export const TOP_TRANSLATE_LANGUAGES = ["hindi", "chinese", "nepali", "japanese", "french", "german"] as const;
export type TopTranslateLanguage = (typeof TOP_TRANSLATE_LANGUAGES)[number];

export function translateLangKey(code: TopTranslateLanguage): MessageKey {
  return `lang.${code}` as MessageKey;
}

/** The address of a translator pair page (same slugs as data/translate-pairs.ts). */
export function pairHref(code: TopTranslateLanguage, direction: "from-tibetan" | "to-tibetan"): string {
  return direction === "from-tibetan" ? `/translate/tibetan-to-${code}` : `/translate/${code}-to-tibetan`;
}

/** Tibetan <-> English have their own tool pages; the other languages have pair pages. */
export const TRANSLATE_ENGLISH: NavLink[] = [
  tool("tibetan-to-english-translation", true),
  tool("english-to-tibetan-translation", true),
];

export const KEYBOARD_LINKS: NavLink[] = [
  { href: "/tibetan-keyboard", label: "keyboard.link.tibetan" },
  { href: "/tibetan-keyboard-android", label: "keyboard.link.android" },
  { href: "/tibetan-keyboard-iphone", label: "keyboard.link.iphone" },
  { href: "/wylie-keyboard", label: "keyboard.link.wylie" },
  { href: "/wylie-to-tibetan", label: "keyboard.link.wylieConverter" },
];

export type PlatformId = "web" | "android" | "windows" | "iphone" | "mac" | "extension";

export interface Platform {
  id: PlatformId;
  label: MessageKey;
  /** Live = people can use it today. */
  live: boolean;
  /** Where the card links: the app itself when live, otherwise the download page. */
  href: string;
  external?: boolean;
}

/**
 * Every platform and whether it is available now. The web app and Android are live. Windows is live
 * once its installer is configured (same rule as the desktop section). iPhone is live only once an
 * App Store listing is configured; Mac and the Chrome extension are not released yet.
 */
export function platforms({
  appStoreUrl = APP_STORE_URL,
  windowsUrl = WINDOWS_DOWNLOAD_URL,
}: { appStoreUrl?: string; windowsUrl?: string } = {}): Platform[] {
  const iphoneLive = appStoreUrl.startsWith("http");
  return [
    { id: "web", label: "apps.web", live: true, href: "/writing" },
    { id: "android", label: "apps.android", live: true, href: PLAY_STORE_URL, external: true },
    { id: "windows", label: "apps.windows", live: Boolean(windowsUrl), href: "/download" },
    iphoneLive
      ? { id: "iphone", label: "apps.iphone", live: true, href: appStoreUrl, external: true }
      : { id: "iphone", label: "apps.iphone", live: false, href: "/download" },
    { id: "mac", label: "apps.mac", live: false, href: "/download" },
    { id: "extension", label: "apps.extension", live: false, href: "/download" },
  ];
}
