import { describe, expect, it } from "vitest";
import { visitSource, visitSourceProps } from "./visit-source";

const PAGE = "https://yigly.app/tibetan-grammar-checker";

describe("visit source", () => {
  it("is direct with no referrer, or a referrer on our own site", () => {
    expect(visitSource(PAGE, "")).toEqual({ channel: "direct", source: "direct", landing: "/tibetan-grammar-checker" });
    expect(visitSource(PAGE, "https://yigly.app/").channel).toBe("direct");
    expect(visitSource(PAGE, "https://www.yigly.app/writing").channel).toBe("direct");
    expect(visitSource(PAGE, "https://yiglychecker.kharagedition.com/").channel).toBe("direct");
    expect(visitSource(PAGE, "not a url").channel).toBe("direct");
  });

  it("recognises search engines, including country hosts", () => {
    expect(visitSource(PAGE, "https://www.google.com/")).toMatchObject({ channel: "search", source: "google.com" });
    expect(visitSource(PAGE, "https://www.google.co.in/").channel).toBe("search");
    expect(visitSource(PAGE, "https://www.bing.com/search?q=secret+words").channel).toBe("search");
    expect(visitSource(PAGE, "https://duckduckgo.com/").channel).toBe("search");
    expect(visitSource(PAGE, "https://search.yahoo.co.jp/").channel).toBe("search");
    expect(visitSource(PAGE, "https://yandex.ru/").channel).toBe("search");
  });

  it("counts AI assistants apart from search, even on a search engine's domain", () => {
    expect(visitSource(PAGE, "https://chatgpt.com/")).toMatchObject({ channel: "ai", source: "chatgpt.com" });
    expect(visitSource(PAGE, "https://www.perplexity.ai/search/abc").channel).toBe("ai");
    expect(visitSource(PAGE, "https://gemini.google.com/app").channel).toBe("ai");
    expect(visitSource(PAGE, "https://copilot.microsoft.com/").channel).toBe("ai");
    expect(visitSource(PAGE, "https://claude.ai/chat/123").channel).toBe("ai");
  });

  it("recognises social sites and leaves other websites as referrals", () => {
    expect(visitSource(PAGE, "https://l.facebook.com/l.php?u=x").channel).toBe("social");
    expect(visitSource(PAGE, "https://t.co/abc").channel).toBe("social");
    expect(visitSource(PAGE, "https://www.phayul.com/2026/some-article")).toMatchObject({ channel: "referral", source: "phayul.com" });
    expect(visitSource(PAGE, "android-app://com.google.android.gm/")).toMatchObject({ channel: "referral", source: "com.google.android.gm" });
    // A look-alike host is not the real one.
    expect(visitSource(PAGE, "https://notgoogle.example/").channel).toBe("referral");
    expect(visitSource(PAGE, "https://google.example.org/").channel).toBe("referral");
    expect(visitSource(PAGE, "https://google.evilsite.com/").channel).toBe("referral");
    expect(visitSource(PAGE, "https://yigly.app.evil.example/").channel).toBe("referral");
  });

  it("lets a utm_source label win, cleaned to a short safe label", () => {
    const s = visitSource(`${PAGE}?utm_source=Newsletter&utm_medium=email&utm_campaign=Losar%202027!`, "https://www.google.com/");
    expect(s).toEqual({ channel: "campaign", source: "newsletter", medium: "email", campaign: "losar_2027", landing: "/tibetan-grammar-checker" });
    expect(visitSource(`${PAGE}?utm_source=${"a".repeat(200)}`, "").source).toHaveLength(60);
    // Only symbols: not a label, so the referrer decides.
    expect(visitSource(`${PAGE}?utm_source=%20%21`, "").channel).toBe("direct");
  });

  it("never keeps the referrer's path or query, or this page's query", () => {
    const s = visitSource(`${PAGE}?token=abc123&email=someone%40example.com`, "https://www.google.com/search?q=private+search+words#frag");
    const sent = JSON.stringify(visitSourceProps(s));
    expect(sent).toBe('{"channel":"search","source":"google.com","landing":"/tibetan-grammar-checker"}');
    for (const secret of ["private", "abc123", "someone", "search?"]) expect(sent).not.toContain(secret);
  });

  it("leaves empty labels out of the event props", () => {
    expect(visitSourceProps(visitSource(`${PAGE}?utm_source=play`, ""))).toEqual({ channel: "campaign", source: "play", landing: "/tibetan-grammar-checker" });
  });
});
