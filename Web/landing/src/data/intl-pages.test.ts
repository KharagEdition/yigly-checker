import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  INTL_CONTENT,
  INTL_LOCALES,
  INTL_PAGE_KINDS,
  INTL_SUB_PAGES,
  englishEquivalent,
  intlLanguages,
  intlLanguagesForEnglishPath,
  intlPath,
  intlSitemapEntries,
  isIntlLocale,
  isIntlSubPage,
} from "./intl-pages";
import { TOOLS, getTool } from "./tools";
import { getPair } from "./translate-pairs";
import { getInfoPage, infoMetadata } from "./keyboard-pages";
import { intlMetadata } from "@/lib/intl-metadata";
import { SITE_URL } from "@/lib/site";
import sitemap from "@/app/sitemap";
import * as jaRoute from "@/app/ja/[page]/page";
import * as zhCnRoute from "@/app/zh-cn/[page]/page";
import * as zhTwRoute from "@/app/zh-tw/[page]/page";
import * as koRoute from "@/app/ko/[page]/page";
import { metadata as englishHomeMetadata } from "@/app/page";
import * as englishToolRoute from "@/app/[tool]/page";
import * as englishPairRoute from "@/app/translate/[pair]/page";
import { metadata as englishKeyboardMetadata } from "@/app/tibetan-keyboard/page";

// The route files only; the page template (NavBar, sign-in) is not needed to test the routing.
vi.mock("@/components/intl/IntlPageView", () => ({ default: () => null }));
vi.mock("@/app/component/HomePage", () => ({ default: () => null }));
vi.mock("@/components/tools/ToolPageView", () => ({ default: () => null }));
vi.mock("@/components/keyboard/InfoPageView", () => ({ default: () => null }));

const ROUTES = { ja: jaRoute, "zh-cn": zhCnRoute, "zh-tw": zhTwRoute, ko: koRoute };

const ALL = INTL_LOCALES.flatMap((locale) => INTL_PAGE_KINDS.map((kind) => ({ locale, kind })));
const LATIN_WORDS = /[A-Za-z]{3,}/g;

describe("intl pages: content", () => {
  it("has the four languages and four pages each (16 pages)", () => {
    expect(INTL_LOCALES).toEqual(["ja", "zh-cn", "zh-tw", "ko"]);
    expect(INTL_SUB_PAGES).toEqual(["tibetan-keyboard", "tibetan-translator", "tibetan-grammar-checker"]);
    expect(ALL).toHaveLength(16);
  });

  it.each(ALL)("$locale/$kind has every field filled in", ({ locale, kind }) => {
    const p = INTL_CONTENT[locale].pages[kind];
    for (const s of [p.name, p.metaTitle, p.metaDescription, p.h1, p.intro]) expect(s.trim()).not.toBe("");
    expect(p.highlights.length).toBeGreaterThanOrEqual(3);
    expect(p.faqs.length).toBeGreaterThanOrEqual(3);
    expect(p.targets.length).toBeGreaterThanOrEqual(3);
    if (kind) expect(p.steps?.length).toBeGreaterThanOrEqual(3);
    // Short enough to show whole in results: CJK titles ~30 characters, descriptions ~120.
    expect(p.metaTitle.length).toBeLessThanOrEqual(40);
    expect(p.metaDescription.length).toBeLessThanOrEqual(120);
  });

  it.each(INTL_LOCALES)("%s copy is in its own language, not English", (locale) => {
    // Only names may be in Latin letters (product, store, platform, layout and transliteration names).
    const allowed = /^(Yigly|Checker|Kharag|Edition|Google|Play|Android|iPhone|Windows|Tibetan|PRC|Web|Wylie|Check|Translate|bkra|shis)$/;
    const content = INTL_CONTENT[locale];
    const texts = [
      ...Object.values(content.ui),
      ...Object.values(content.pages).flatMap((p) => [p.name, p.metaTitle, p.metaDescription, p.h1, p.intro, ...(p.steps ?? []), ...p.highlights.flatMap((h) => [h.title, h.text]), ...p.faqs.flatMap((f) => [f.question, f.answer])]),
    ];
    const english = texts.flatMap((t) => t.match(LATIN_WORDS) ?? []).filter((w) => !allowed.test(w));
    expect(english).toEqual([]);
  });

  it("every title and description is unique across the 16 pages and the English tool pages", () => {
    const titles = [...ALL.map(({ locale, kind }) => INTL_CONTENT[locale].pages[kind].metaTitle), ...TOOLS.map((t) => t.metaTitle)];
    const descriptions = [...ALL.map(({ locale, kind }) => INTL_CONTENT[locale].pages[kind].metaDescription), ...TOOLS.map((t) => t.metaDescription)];
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
  });

  it("says the translator is a beta on every translator page", () => {
    for (const locale of INTL_LOCALES) {
      const { ui, pages } = INTL_CONTENT[locale];
      const page = pages["tibetan-translator"];
      expect(page.metaTitle).toContain(ui.beta);
      expect(page.metaDescription + page.intro).toContain(ui.beta);
    }
  });

  it("does not call the grammar checker a beta", () => {
    for (const locale of INTL_LOCALES) {
      const { ui, pages } = INTL_CONTENT[locale];
      expect(pages["tibetan-grammar-checker"].metaTitle).not.toContain(ui.beta);
    }
  });
});

describe("intl pages: translator language values", () => {
  const backendNames = readFileSync(resolve(__dirname, "../../../../backend/src/utils/language-names.ts"), "utf8");

  it("sends the language each page is about", () => {
    expect(Object.fromEntries(INTL_LOCALES.map((l) => [l, INTL_CONTENT[l].apiLanguage]))).toEqual({
      ja: "japanese",
      "zh-cn": "zh-cn",
      "zh-tw": "zh-tw",
      ko: "korean",
    });
  });

  it.each(INTL_LOCALES)("%s: the API knows the value and the feedback API's 40-character language limit fits it", (locale) => {
    const value = INTL_CONTENT[locale].apiLanguage;
    expect(backendNames).toMatch(new RegExp(`(^|\\s)'?${value}'?: '`, "m"));
    expect(value.length).toBeLessThanOrEqual(40); // backend MAX_LANGUAGE_LENGTH (language-names.ts)
  });

  it("Simplified and Traditional Chinese are told apart in the prompt", () => {
    expect(backendNames).toContain("'zh-cn': 'Chinese (Simplified)'");
    expect(backendNames).toContain("'zh-tw': 'Chinese (Traditional)'");
  });
});

describe("intl pages: hreflang", () => {
  it.each(ALL)("$locale/$kind lists all four languages, itself included", ({ locale, kind }) => {
    const languages = intlLanguages(locale, kind);
    for (const l of INTL_LOCALES) expect(languages[INTL_CONTENT[l].lang]).toBe(intlPath(l, kind));
    expect(languages[INTL_CONTENT[locale].lang]).toBe(intlPath(locale, kind));
  });

  it.each(ALL)("$locale/$kind is reciprocal with every page it lists", ({ locale, kind }) => {
    const mine = intlLanguages(locale, kind);
    const self = intlPath(locale, kind);
    const lang = INTL_CONTENT[locale].lang;
    for (const other of INTL_LOCALES) {
      // The other language's page lists this page under this page's language.
      expect(intlLanguages(other, kind)[lang]).toBe(self);
    }
    expect(mine.en).toBeDefined();
    expect(mine["x-default"]).toBe(mine.en);
    // The English page, using the exported helper, lists this page back.
    expect(intlLanguagesForEnglishPath(mine.en)?.[lang]).toBe(self);
  });

  it("points at English pages that exist", () => {
    expect(englishEquivalent("ja", "")).toBe("/");
    for (const locale of INTL_LOCALES) {
      expect(getTool(englishEquivalent(locale, "tibetan-grammar-checker")!.slice(1))).toBeDefined();
      const translator = englishEquivalent(locale, "tibetan-translator")!;
      expect(translator).toMatch(/^\/translate\//);
      expect(getPair(translator.replace("/translate/", ""))).toBeDefined();
    }
    expect(englishEquivalent("ko", "tibetan-translator")).toBe("/translate/korean-to-tibetan");
    expect(englishEquivalent("zh-cn", "tibetan-translator")).toBe("/translate/chinese-to-tibetan");
    // Traditional Chinese has its own English translator page (#554).
    expect(englishEquivalent("zh-tw", "tibetan-translator")).toBe("/translate/chinese-traditional-to-tibetan");
  });

  it("points the keyboard pages at the English keyboard page, which exists", () => {
    expect(getInfoPage("tibetan-keyboard").slug).toBe("tibetan-keyboard");
    for (const locale of INTL_LOCALES) {
      expect(englishEquivalent(locale, "tibetan-keyboard")).toBe("/tibetan-keyboard");
      const languages = intlLanguages(locale, "tibetan-keyboard");
      expect(languages.en).toBe("/tibetan-keyboard");
      expect(languages["x-default"]).toBe("/tibetan-keyboard");
      expect(Object.keys(languages)).toHaveLength(6);
    }
  });

  it("gives English pages their set, and nothing for pages without a match", () => {
    expect(intlLanguagesForEnglishPath("/")).toEqual({ en: "/", "x-default": "/", ja: "/ja", "zh-CN": "/zh-cn", "zh-TW": "/zh-tw", ko: "/ko" });
    expect(intlLanguagesForEnglishPath("/translate/chinese-to-tibetan")).toEqual({
      en: "/translate/chinese-to-tibetan",
      "x-default": "/translate/chinese-to-tibetan",
      "zh-CN": "/zh-cn/tibetan-translator",
    });
    expect(intlLanguagesForEnglishPath("/translate/chinese-traditional-to-tibetan")).toEqual({
      en: "/translate/chinese-traditional-to-tibetan",
      "x-default": "/translate/chinese-traditional-to-tibetan",
      "zh-TW": "/zh-tw/tibetan-translator",
    });
    expect(intlLanguagesForEnglishPath("/tibetan-keyboard")).toEqual({
      en: "/tibetan-keyboard",
      "x-default": "/tibetan-keyboard",
      ja: "/ja/tibetan-keyboard",
      "zh-CN": "/zh-cn/tibetan-keyboard",
      "zh-TW": "/zh-tw/tibetan-keyboard",
      ko: "/ko/tibetan-keyboard",
    });
    // The other keyboard and app pages have no page in these languages.
    expect(intlLanguagesForEnglishPath("/tibetan-keyboard-android")).toBeUndefined();
    expect(intlLanguagesForEnglishPath("/tibetan-humanizer")).toBeUndefined();
    expect(intlLanguagesForEnglishPath("/translate/tibetan-to-japanese")).toBeUndefined();
  });
});

describe("intl pages: metadata", () => {
  it.each(ALL)("$locale/$kind has its title, canonical, hreflang and Open Graph locale", ({ locale, kind }) => {
    const m = intlMetadata(locale, kind);
    const page = INTL_CONTENT[locale].pages[kind];
    expect(m.title).toBe(page.metaTitle);
    expect(m.description).toBe(page.metaDescription);
    expect(m.alternates?.canonical).toBe(intlPath(locale, kind));
    expect(m.alternates?.languages).toEqual(intlLanguages(locale, kind));
    expect(m.openGraph).toMatchObject({ locale: { ja: "ja_JP", "zh-cn": "zh_CN", "zh-tw": "zh_TW", ko: "ko_KR" }[locale], url: intlPath(locale, kind) });
  });

  it("canonicals resolve on https://yigly.app (layout metadataBase = SITE_URL)", () => {
    expect(SITE_URL).toBe("https://yigly.app");
  });
});

describe("intl pages: routes", () => {
  it("only the listed locales and pages exist", () => {
    expect(isIntlLocale("ja")).toBe(true);
    expect(isIntlLocale("fr")).toBe(false);
    expect(isIntlSubPage("tibetan-keyboard")).toBe(true);
    expect(isIntlSubPage("tibetan-humanizer")).toBe(false);
    expect(isIntlSubPage("")).toBe(false);
  });

  it("no English tool page uses a locale's address", () => {
    for (const locale of INTL_LOCALES) expect(getTool(locale)).toBeUndefined();
  });

  it.each(INTL_LOCALES)("/%s/[page] builds only the three pages and 404s the rest", async (locale) => {
    const route = ROUTES[locale];
    expect(route.dynamicParams).toBe(false);
    expect(route.generateStaticParams()).toEqual(INTL_SUB_PAGES.map((page) => ({ page })));
    await expect(route.generateMetadata({ params: Promise.resolve({ page: "nope" }) })).resolves.toEqual({});
  });
});

describe("intl pages: sitemap", () => {
  it("lists the 16 pages on yigly.app, each with its hreflang set", () => {
    const entries = sitemap();
    for (const { locale, kind } of ALL) {
      const entry = entries.find((e) => e.url === `https://yigly.app${intlPath(locale, kind)}`);
      expect(entry, `${locale}/${kind}`).toBeDefined();
      expect(Object.keys(entry!.alternates!.languages!)).toEqual(Object.keys(intlLanguages(locale, kind)));
      for (const url of Object.values(entry!.alternates!.languages!)) expect(url).toMatch(/^https:\/\/yigly\.app\//);
    }
    expect(intlSitemapEntries(new Date())).toHaveLength(16);
  });
});

// hreflang only counts when both pages name each other: a page that says "my English version is X"
// is ignored unless X says "my Japanese version is that page". These read the English pages' real
// metadata, not the helper.
describe("intl pages: the English pages link back", () => {
  async function englishLanguages(path: string): Promise<Record<string, string> | undefined> {
    let metadata;
    if (path === "/") metadata = englishHomeMetadata;
    else if (path === "/tibetan-keyboard") metadata = englishKeyboardMetadata;
    else if (path.startsWith("/translate/")) metadata = await englishPairRoute.generateMetadata({ params: Promise.resolve({ pair: path.slice("/translate/".length) }) });
    else metadata = await englishToolRoute.generateMetadata({ params: Promise.resolve({ tool: path.slice(1) }) });
    return metadata.alternates?.languages as Record<string, string> | undefined;
  }

  it.each(ALL)("the English page of $locale/$kind names it back", async ({ locale, kind }) => {
    const english = englishEquivalent(locale, kind)!;
    const back = await englishLanguages(english);
    expect(back, english).toBeDefined();
    expect(back![INTL_CONTENT[locale].lang]).toBe(intlPath(locale, kind));
    expect(back!.en).toBe(english);
    expect(back!["x-default"]).toBe(english);
  });

  it("English pages with no page in these languages carry no hreflang", async () => {
    expect(await englishLanguages("/tibetan-humanizer")).toBeUndefined();
    expect(await englishLanguages("/translate/tibetan-to-japanese")).toBeUndefined();
    expect(infoMetadata("tibetan-keyboard-android").alternates?.languages).toBeUndefined();
    expect(infoMetadata("wylie-to-tibetan").alternates?.languages).toBeUndefined();
  });

  it("the sitemap gives those English pages the same set, on yigly.app", () => {
    const entries = sitemap();
    for (const path of [
      "/",
      "/tibetan-grammar-checker",
      "/tibetan-keyboard",
      "/translate/japanese-to-tibetan",
      "/translate/chinese-to-tibetan",
      "/translate/chinese-traditional-to-tibetan",
      "/translate/korean-to-tibetan",
    ]) {
      const entry = entries.find((e) => e.url === `https://yigly.app${path}`);
      const expected = intlLanguagesForEnglishPath(path)!;
      expect(entry?.alternates?.languages, path).toEqual(Object.fromEntries(Object.entries(expected).map(([k, v]) => [k, `https://yigly.app${v}`])));
    }
    expect(entries.find((e) => e.url === "https://yigly.app/tibetan-humanizer")?.alternates).toBeUndefined();
  });
});
