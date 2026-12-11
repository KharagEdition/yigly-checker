import { describe, expect, it } from "vitest";
import { PAIR_LANGUAGES, TRANSLATE_PAIRS, getPair, neighbourPairs, reversePair } from "./translate-pairs";
import { TOOLS } from "./tools";
import { LANGUAGES } from "@/lib/languages";
import sitemap from "@/app/sitemap";
import { llmsText } from "@/lib/llms";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const TIBETAN = /[ༀ-࿿]/;

describe("translator pages", () => {
  it("only offers languages the translator accepts, each once", () => {
    const known = new Map(LANGUAGES.map((l) => [l.code, l]));
    for (const l of PAIR_LANGUAGES) {
      const language = known.get(l.code);
      expect(language, l.code).toBeDefined();
      expect(l.name).toBe(language!.name);
      expect(Boolean(l.rtl)).toBe(Boolean(language!.rtl));
      expect(l.code).toMatch(/^[a-z]+$/); // the code is also the URL part
    }
    expect(new Set(PAIR_LANGUAGES.map((l) => l.code)).size).toBe(PAIR_LANGUAGES.length);
    // English and Tibetan have their own pages (/english-to-tibetan-translation and its reverse).
    expect(PAIR_LANGUAGES.map((l) => l.code)).not.toContain("english");
    expect(PAIR_LANGUAGES.map((l) => l.code)).not.toContain("tibetan");
  });

  it("has one page per language and direction, with unique addresses, titles and descriptions", () => {
    expect(TRANSLATE_PAIRS).toHaveLength(PAIR_LANGUAGES.length * 2);
    for (const field of ["slug", "metaTitle", "metaDescription", "h1", "intro"] as const) {
      const values = TRANSLATE_PAIRS.map((p) => (field === "slug" ? p.slug : p.page[field]));
      expect(new Set(values).size, field).toBe(values.length);
    }
    const toolSlugs = new Set(TOOLS.map((t) => t.slug));
    for (const p of TRANSLATE_PAIRS) expect(toolSlugs.has(p.slug)).toBe(false);
  });

  it("keeps titles and descriptions inside what a search result shows", () => {
    for (const { page } of TRANSLATE_PAIRS) {
      expect(`${page.metaTitle} | ${SITE_NAME}`.length, page.metaTitle).toBeLessThanOrEqual(60);
      expect(page.metaDescription.length, page.slug).toBeLessThanOrEqual(160);
      expect(page.metaDescription.length, page.slug).toBeGreaterThanOrEqual(110);
    }
  });

  it("sends the right languages to the translator", () => {
    const hindi = getPair("tibetan-to-hindi")!;
    expect(hindi.page.widget).toMatchObject({ kind: "translate", source: "bo", target: "hindi" });
    expect(TIBETAN.test(hindi.page.widget.kind === "translate" ? hindi.page.widget.sample : "")).toBe(true);
    const back = getPair("hindi-to-tibetan")!;
    expect(back.page.widget).toMatchObject({ kind: "translate", source: "hindi", target: "bo" });
    expect(back.page.widget.kind === "translate" && back.page.widget.sample).toBe("नमस्ते. धन्यवाद.");
    expect(getPair("english-to-tibetan")).toBeUndefined();
    expect(getPair("hindi-to-nepali")).toBeUndefined();
  });

  it("shows each phrase with the source language first", () => {
    const from = getPair("tibetan-to-french")!.page.phrases!;
    expect(from[0]).toMatchObject({ meaning: "Hello", from: "བཀྲ་ཤིས་བདེ་ལེགས།", to: "Bonjour", fromTibetan: true, toTibetan: false });
    const to = getPair("french-to-tibetan")!.page.phrases!;
    expect(to[1]).toMatchObject({ meaning: "Thank you", from: "Merci", to: "ཐུགས་རྗེ་ཆེ།", fromTibetan: false, toTibetan: true });
    // Dzongkha is written in the Tibetan script: both sides need the Tibetan font.
    expect(getPair("tibetan-to-dzongkha")!.page.phrases![0]).toMatchObject({ fromTibetan: true, toTibetan: true });
  });

  it("links each page to its reverse and to two other languages in the same direction", () => {
    for (const p of TRANSLATE_PAIRS) {
      const reverse = reversePair(p);
      expect(reverse.language).toBe(p.language);
      expect(reverse.direction).not.toBe(p.direction);
      const neighbours = neighbourPairs(p);
      expect(neighbours).toHaveLength(2);
      for (const n of neighbours) {
        expect(n.direction).toBe(p.direction);
        expect(n.language).not.toBe(p.language);
      }
    }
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
