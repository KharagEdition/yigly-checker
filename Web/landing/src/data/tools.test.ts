import { describe, expect, it } from "vitest";
import { TOOLS, getTool, toolNameKey } from "./tools";
import { toolMessages } from "@/lib/i18n/messages/tools";
import { SITE_NAME } from "@/lib/site";

describe("tool pages", () => {
  it("have unique addresses, titles and descriptions", () => {
    for (const field of ["slug", "metaTitle", "metaDescription", "h1"] as const) {
      const values = TOOLS.map((t) => t[field]);
      expect(new Set(values).size, field).toBe(values.length);
    }
  });

  it("keep titles and descriptions inside what a search result shows", () => {
    for (const t of TOOLS) {
      expect(`${t.metaTitle} | ${SITE_NAME}`.length, t.metaTitle).toBeLessThanOrEqual(60);
      expect(t.metaDescription.length, t.slug).toBeLessThanOrEqual(160);
    }
  });

  it("link only to tool pages that exist, never to themselves", () => {
    for (const t of TOOLS) {
      for (const slug of t.related) {
        expect(getTool(slug), `${t.slug} → ${slug}`).toBeDefined();
        expect(slug).not.toBe(t.slug);
      }
    }
  });

  it("have a short name in English and Tibetan", () => {
    for (const t of TOOLS) {
      const key = toolNameKey(t.slug) as keyof typeof toolMessages.en;
      expect(toolMessages.en[key], key).toBe(t.name);
      expect(toolMessages.bo[key], key).toBeTruthy();
    }
  });

  it("label translate, rewrite, tone, humanize and write Beta, and grammar and spelling not", () => {
    // Owner decision 2026-12-11.
    const beta = TOOLS.filter((t) => t.beta).map((t) => t.slug).sort();
    expect(beta).toEqual(
      [
        "ai-humanizer",
        "ai-rewriter",
        "ai-tone-changer",
        "english-to-tibetan-translation",
        "tibetan-ai-writer",
        "tibetan-honorific-converter",
        "tibetan-humanizer",
        "tibetan-paraphrasing-tool",
        "tibetan-to-english-translation",
      ].sort(),
    );
    for (const t of TOOLS) if (t.widget.kind === "grammar") expect(t.beta, t.slug).toBeFalsy();
    for (const t of TOOLS) if (t.widget.kind === "translate" || t.widget.kind === "tone") expect(t.beta, t.slug).toBe(true);
  });

  it("include the English writing tools", () => {
    expect(getTool("english-grammar-checker")?.widget).toMatchObject({ kind: "grammar" });
    expect(getTool("ai-rewriter")?.widget).toMatchObject({ kind: "tone", tone: "standard" });
    expect(getTool("ai-tone-changer")?.widget).toMatchObject({ kind: "tone", tone: "formal" });
    // The Humanizer is Premium: no free try, and the page says so.
    expect(getTool("ai-humanizer")).toMatchObject({ premium: true, widget: { kind: "none" } });
  });
});
