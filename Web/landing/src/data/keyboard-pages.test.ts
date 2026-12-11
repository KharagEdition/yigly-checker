import { describe, expect, it } from "vitest";
import { INFO_PAGES, getInfoPage, infoMetadata } from "./keyboard-pages";
import { appChannels } from "./apps";
import { TOOLS, getTool } from "./tools";
import { TRANSLATE_PAIRS } from "./translate-pairs";
import { wylieToTibetan } from "@/lib/wylie/wylie";
import { windowsAppSchema } from "@/components/seo/StructuredData";
import { converterNotes } from "@/components/keyboard/WylieConverter";
import sitemap from "@/app/sitemap";
import { llmsText } from "@/lib/llms";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { toolMessages } from "@/lib/i18n/messages/tools";

// Other pages (home page, navigation, footer) link to these exact addresses.
const PATHS = ["tibetan-keyboard", "tibetan-keyboard-android", "tibetan-keyboard-iphone", "wylie-keyboard", "wylie-to-tibetan", "download"];

describe("keyboard and app pages", () => {
  it("live at the agreed addresses, each once, clear of tool and translator addresses", () => {
    expect(INFO_PAGES.map((p) => p.slug)).toEqual(PATHS);
    const taken = new Set([...TOOLS.map((t) => t.slug), "translate", ...TRANSLATE_PAIRS.map((p) => p.slug)]);
    for (const p of INFO_PAGES) expect(taken.has(p.slug), p.slug).toBe(false);
  });

  it("have unique titles, descriptions and headings that fit a search result", () => {
    for (const field of ["name", "metaTitle", "metaDescription", "h1", "intro"] as const) {
      const values = INFO_PAGES.map((p) => p[field]);
      expect(new Set(values).size, field).toBe(values.length);
    }
    for (const p of INFO_PAGES) {
      expect(`${p.metaTitle} | ${SITE_NAME}`.length, p.metaTitle).toBeLessThanOrEqual(60);
      expect(p.metaDescription.length, p.slug).toBeLessThanOrEqual(160);
      expect(p.metaDescription.length, p.slug).toBeGreaterThanOrEqual(110);
      expect(p.faqs.length, p.slug).toBeGreaterThanOrEqual(4);
      expect(infoMetadata(p.slug).alternates?.canonical).toBe(`/${p.slug}`);
    }
  });

  it("link only to pages that exist, never to themselves", () => {
    const info = new Set(INFO_PAGES.map((p) => `/${p.slug}`));
    for (const p of INFO_PAGES) {
      expect(p.related.length, p.slug).toBeGreaterThanOrEqual(3);
      for (const href of p.related) {
        expect(href).not.toBe(`/${p.slug}`);
        expect(info.has(href) || href === "/translate" || Boolean(getTool(href.slice(1))), `${p.slug} → ${href}`).toBe(true);
      }
    }
  });

  it("show Wylie examples that the converter really produces", () => {
    const rows = INFO_PAGES.flatMap((p) => p.sections.flatMap((s) => s.wylie ?? []));
    expect(rows.length).toBeGreaterThan(5);
    for (const r of rows) expect(wylieToTibetan(r.wylie), r.wylie).toBe(r.tibetan);
  });

  it("say iPhone is coming soon, never that it is in the App Store", () => {
    const iphone = getInfoPage("tibetan-keyboard-iphone");
    expect(iphone.metaTitle).toMatch(/Coming Soon/);
    const all = JSON.stringify(INFO_PAGES);
    expect(all).not.toMatch(/available (?:on|in) the App Store/i);
    expect(all).not.toMatch(/(?:swipe|glide) typing (?:is|works)/i);
    // The iPhone keyboard has not been built on a Mac yet: "coming soon" only, wherever it is named.
    expect(all + toolMessages.en["apps.iphone.body"]).not.toMatch(/\bbuilt\b/i);
    expect(toolMessages.bo["apps.iphone.body"]).not.toContain("བཟོ་ཚར");
  });

  it("never call the grammar check beta, and say which keyboard tools are", () => {
    // Owner rule 2026-12-11: grammar and spelling (Check, Review) carry no Beta label; the other AI tools do.
    const sentences = INFO_PAGES.flatMap((p) => [p.intro, ...p.sections.flatMap((s) => [s.intro ?? "", ...(s.items ?? []).map((i) => i.text)]), ...p.faqs.map((f) => f.answer)])
      .flatMap((text) => text.split(/(?<=[.!?])\s+/))
      .filter((s) => /\bbeta\b/i.test(s));
    expect(sentences.length).toBeGreaterThanOrEqual(2);
    for (const s of sentences) expect(s, s).not.toMatch(/\b(?:Review|Check|grammar|spelling)\b/);
    for (const slug of ["tibetan-keyboard", "tibetan-keyboard-iphone"]) {
      expect(JSON.stringify(getInfoPage(slug)), slug).toMatch(/Rewrite, Reply, (?:Translate, Humanize|Humanize, Translate) and (?:the )?More(?: tools)? are in beta/);
    }
  });

  it("promise no suggestions only in password fields (private fields keep them, on the phone)", () => {
    const text = JSON.stringify(INFO_PAGES);
    expect(text).not.toMatch(/password and private fields Yigly learns nothing, suggests nothing/);
    expect(text).toMatch(/In password fields Yigly learns nothing, suggests nothing and sends nothing\./);
  });

  it("are in the sitemap and llms.txt", () => {
    const urls = new Set(sitemap().map((e) => e.url));
    const text = llmsText();
    for (const slug of PATHS) {
      expect(urls.has(`${SITE_URL}/${slug}`), slug).toBe(true);
      expect(text).toContain(`${SITE_URL}/${slug})`);
    }
    expect(urls.size).toBe(sitemap().length);
  });
});

describe("/download", () => {
  const base = {
    playStoreUrl: "https://play.google.com/store/apps/details?id=com.kharagedition.yiglychecker",
    appStoreUrl: "#mobile",
    windowsDownloadUrl: "",
    chromeExtensionUrl: "",
  };
  const live = (c: ReturnType<typeof appChannels>) => Object.fromEntries(c.map((x) => [x.id, x.live]));

  it("lists every version, with only the website and Android live until a store or installer is set", () => {
    const channels = appChannels(base);
    expect(channels.map((c) => c.id)).toEqual(["web", "android", "windows", "iphone", "mac", "extension"]);
    expect(live(channels)).toEqual({ web: true, android: true, windows: false, iphone: false, mac: false, extension: false });
    for (const c of channels) if (!c.live) expect(c.href).toBe("");
  });

  it("turns iPhone, Windows and the extension live by configuration alone", () => {
    const channels = appChannels({
      ...base,
      appStoreUrl: "https://apps.apple.com/app/id1",
      windowsDownloadUrl: "/downloads/Yigly-Setup-x64.exe",
      chromeExtensionUrl: "https://chromewebstore.google.com/detail/x",
    });
    expect(live(channels)).toEqual({ web: true, android: true, windows: true, iphone: true, mac: false, extension: true });
    expect(channels.find((c) => c.id === "windows")).toMatchObject({ href: "/downloads/Yigly-Setup-x64.exe", link: "download" });
  });

  it("describes the Windows app in structured data only when it can be downloaded", () => {
    expect(windowsAppSchema("", null)).toBeNull();
    const schema = windowsAppSchema("/downloads/Yigly-Setup-x64.exe", { version: "1.4.0", size: 12 * 1024 * 1024, sha256: "a".repeat(64) });
    expect(schema).toMatchObject({
      "@type": "SoftwareApplication",
      operatingSystem: "Windows 10, Windows 11",
      downloadUrl: `${SITE_URL}/downloads/Yigly-Setup-x64.exe`,
      softwareVersion: "1.4.0",
      fileSize: "12MB",
      offers: { price: "0" },
    });
    expect(windowsAppSchema("https://example.com/setup.exe", null)).not.toHaveProperty("softwareVersion");
  });
});

describe("Wylie converter notes", () => {
  it("drops the line prefix and the empty-input warning", () => {
    expect(converterNotes(["line 1: \"bkra\": x", "No Tibetan characters found!"])).toEqual(["\"bkra\": x"]);
  });
});
