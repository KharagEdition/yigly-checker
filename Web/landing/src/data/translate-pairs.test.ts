import { describe, expect, it } from "vitest";
import {
  DESCRIPTION_RANGE,
  PAIR_LANGUAGES,
  PAIR_REGIONS,
  TRANSLATE_PAIRS,
  getPair,
  hubGroups,
  languageSlug,
  neighbourPairs,
  reversePair,
} from "./translate-pairs";
import { TOOLS } from "./tools";
import { LANGUAGES } from "@/lib/languages";
import sitemap from "@/app/sitemap";
import { llmsText } from "@/lib/llms";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { toolMessages } from "@/lib/i18n/messages/tools";
import { matchesLanguage } from "@/components/tools/TranslateHubList";

const TIBETAN = /[ༀ-࿿]/;

describe("translator pages", () => {
  it("cover every language the translator accepts except English and Tibetan, each once", () => {
    const known = new Map(LANGUAGES.map((l) => [l.code, l]));
    for (const l of PAIR_LANGUAGES) {
      const language = known.get(l.code);
      expect(language, l.code).toBeDefined();
      expect(l.name).toBe(language!.name);
      expect(l.nativeName).toBe(language!.nativeName);
      expect(Boolean(l.rtl), l.code).toBe(Boolean(language!.rtl));
      expect(languageSlug(l)).toMatch(/^[a-z]+(-[a-z]+)*$/); // the URL part
    }
    expect(new Set(PAIR_LANGUAGES.map((l) => l.code)).size).toBe(PAIR_LANGUAGES.length);
    expect(new Set(PAIR_LANGUAGES.map(languageSlug)).size).toBe(PAIR_LANGUAGES.length);
    // Owner decision 2026-12-11: all of them. English and Tibetan have their own pages.
    const expected = LANGUAGES.map((l) => l.code).filter((c) => c !== "english" && c !== "tibetan");
    expect(PAIR_LANGUAGES.map((l) => l.code).sort()).toEqual(expected.sort());
    expect(PAIR_LANGUAGES).toHaveLength(93);
  });

  it("gives every language its own facts and phrases", () => {
    for (const field of ["about"] as const) {
      const values = PAIR_LANGUAGES.map((l) => l[field]);
      expect(new Set(values).size, field).toBe(values.length);
    }
    for (const l of PAIR_LANGUAGES) {
      expect(l.about, l.code).toMatch(/[.!]$/);
      expect(l.about.length, l.code).toBeLessThanOrEqual(170);
      expect(l.script, l.code).toBeTruthy();
      expect(l.hello.trim(), l.code).toBe(l.hello);
      expect(l.thanks.trim(), l.code).toBe(l.thanks);
      expect(PAIR_REGIONS).toContain(l.region);
    }
  });

  it("has one page per language and direction, with unique addresses, titles, descriptions, headings and intros", () => {
    expect(TRANSLATE_PAIRS).toHaveLength(PAIR_LANGUAGES.length * 2);
    for (const field of ["slug", "metaTitle", "metaDescription", "h1", "intro"] as const) {
      const values = TRANSLATE_PAIRS.map((p) => (field === "slug" ? p.slug : p.page[field]));
      expect(new Set(values).size, field).toBe(values.length);
    }
    const toolSlugs = new Set(TOOLS.map((t) => t.slug));
    for (const p of TRANSLATE_PAIRS) expect(toolSlugs.has(p.slug)).toBe(false);
  });

  it("words the pages in more than one way", () => {
    // Strip the language name: what is left is the wording. A single template would leave one.
    const shapes = (field: "metaTitle" | "metaDescription" | "h1" | "intro") =>
      new Set(
        TRANSLATE_PAIRS.map((p) =>
          p.page[field]
            .replace(p.language.about, "")
            .split(p.language.name)
            .join("·")
            .split(p.language.nativeName)
            .join("·")
            .split(p.language.script)
            .join("·"),
        ),
      ).size;
    expect(shapes("metaTitle")).toBeGreaterThanOrEqual(8);
    expect(shapes("metaDescription")).toBeGreaterThanOrEqual(8);
    expect(shapes("h1")).toBeGreaterThanOrEqual(6);
    expect(shapes("intro")).toBeGreaterThanOrEqual(6);
  });

  it("keeps titles and descriptions inside what a search result shows", () => {
    for (const { page } of TRANSLATE_PAIRS) {
      expect(`${page.metaTitle} | ${SITE_NAME}`.length, page.metaTitle).toBeLessThanOrEqual(60);
      expect(page.metaDescription.length, page.slug).toBeLessThanOrEqual(DESCRIPTION_RANGE[1]);
      expect(page.metaDescription.length, page.slug).toBeGreaterThanOrEqual(DESCRIPTION_RANGE[0]);
    }
  });

  it("says translation is in beta, on the page and in the FAQ", () => {
    for (const { page } of TRANSLATE_PAIRS) {
      expect(page.beta, page.slug).toBe(true);
      const faq = page.faqs.find((f) => f.question === "Is translation finished?");
      expect(faq?.answer, page.slug).toMatch(/^No, it is in beta\./);
    }
    expect(toolMessages.en["tool.beta"]).toBe("Beta");
    expect(toolMessages.bo["tool.beta"]).toMatch(TIBETAN);
  });

  it("sends the right languages to the translator", () => {
    const hindi = getPair("tibetan-to-hindi")!;
    expect(hindi.page.widget).toMatchObject({ kind: "translate", source: "bo", target: "hindi" });
    expect(TIBETAN.test(hindi.page.widget.kind === "translate" ? hindi.page.widget.sample : "")).toBe(true);
    const back = getPair("hindi-to-tibetan")!;
    expect(back.page.widget).toMatchObject({ kind: "translate", source: "hindi", target: "bo" });
    expect(back.page.widget.kind === "translate" && back.page.widget.sample).toBe("नमस्ते. धन्यवाद.");
    // The example ends the way the language does: no full stop after a shad, 。 in Chinese and Japanese.
    const sample = (slug: string) => {
      const w = getPair(slug)!.page.widget;
      return w.kind === "translate" ? w.sample : "";
    };
    expect(sample("dzongkha-to-tibetan")).toBe("སྐུ་གཟུགས་བཟང་པོ་ལགས། བཀའ་དྲིན་ཆེ།");
    expect(sample("chinese-to-tibetan")).toBe("你好。谢谢。");
    expect(sample("japanese-to-tibetan")).toBe("こんにちは。ありがとう。");
    expect(sample("french-to-tibetan")).toBe("Bonjour. Merci.");
    // The URL part can differ from the value the API takes.
    expect(getPair("tibetan-to-chinese-traditional")!.page.widget).toMatchObject({ source: "bo", target: "chinese (traditional)" });
    expect(getPair("swahili-to-tibetan")!.page.widget).toMatchObject({ source: "swahili", target: "bo" });
    expect(getPair("english-to-tibetan")).toBeUndefined();
    expect(getPair("hindi-to-nepali")).toBeUndefined();
  });

  it("shows each phrase with the source language first, and says what a greeting literally means", () => {
    const from = getPair("tibetan-to-french")!.page.phrases!;
    expect(from[0]).toMatchObject({ meaning: "Hello", from: "བཀྲ་ཤིས་བདེ་ལེགས།", to: "Bonjour", fromTibetan: true, toTibetan: false });
    const to = getPair("french-to-tibetan")!.page.phrases!;
    expect(to[1]).toMatchObject({ meaning: "Thank you", from: "Merci", to: "ཐུགས་རྗེ་ཆེ།", fromTibetan: false, toTibetan: true });
    // Dzongkha is written in the Tibetan script: both sides need the Tibetan font.
    expect(getPair("tibetan-to-dzongkha")!.page.phrases![0]).toMatchObject({ fromTibetan: true, toTibetan: true });
    expect(getPair("czech-to-tibetan")!.page.phrases![0]).toMatchObject({ meaning: "Hello (literally “Good day”)", from: "Dobrý den" });
    // "literally" must be followed by a meaning, not a description such as "the Sikh greeting".
    for (const l of PAIR_LANGUAGES) if (l.helloMeaning) expect(l.helloMeaning, l.code).toMatch(/^[A-Z]/);
    expect(getPair("punjabi-to-tibetan")!.page.phrases![0].meaning).toBe("Hello (literally “True is the Timeless One”)");
  });

  it("links each page to its reverse and to two other languages of its region in the same direction", () => {
    for (const p of TRANSLATE_PAIRS) {
      const reverse = reversePair(p);
      expect(reverse.language).toBe(p.language);
      expect(reverse.direction).not.toBe(p.direction);
      const neighbours = neighbourPairs(p);
      expect(neighbours).toHaveLength(2);
      for (const n of neighbours) {
        expect(n.direction).toBe(p.direction);
        expect(n.language).not.toBe(p.language);
        expect(n.language.region).toBe(p.language.region);
      }
    }
  });

  it("lists every language once on /translate, by region, and the filter finds English or native names", () => {
    const groups = hubGroups();
    expect(groups.map((g) => g.region)).toEqual(PAIR_REGIONS);
    const hrefs = groups.flatMap((g) => g.languages.flatMap((l) => [l.to.href, l.from.href]));
    expect(new Set(hrefs).size).toBe(TRANSLATE_PAIRS.length);
    for (const p of TRANSLATE_PAIRS) expect(hrefs).toContain(`/translate/${p.slug}`);
    for (const g of groups) expect(toolMessages.en[`tool.translate.region.${g.region}` as keyof typeof toolMessages.en]).toBeTruthy();
    const nepali = { name: "Nepali", nativeName: "नेपाली" };
    expect(matchesLanguage(nepali, " nep ")).toBe(true);
    expect(matchesLanguage(nepali, "नेपा")).toBe(true);
    expect(matchesLanguage(nepali, "")).toBe(true);
    expect(matchesLanguage(nepali, "french")).toBe(false);
  });

  it("is in the sitemap and llms.txt, with the hub page", () => {
    const urls = new Set(sitemap().map((e) => e.url));
    const text = llmsText();
    expect(urls.has(`${SITE_URL}/translate`)).toBe(true);
    for (const p of TRANSLATE_PAIRS) {
      expect(urls.has(`${SITE_URL}/translate/${p.slug}`), p.slug).toBe(true);
      expect(text).toContain(`${SITE_URL}/translate/${p.slug})`);
    }
    expect(urls.size).toBe(sitemap().length); // no address listed twice
  });
});
