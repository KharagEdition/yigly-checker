import { afterEach, describe, expect, it } from "vitest";
import { getLang, localDigits, num, resolveLang, setLang, t } from "../../src/i18n";
import { bo } from "../../src/i18n/bo";
import { en, type MessageKey } from "../../src/i18n/en";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

afterEach(() => setLang("en"));

/**
 * Keys left in English on purpose until a native translator writes them: the feedback form, as on
 * the website (Web/landing/src/lib/i18n/messages/feedback.ts: "Do not machine-translate").
 */
const PENDING_TRANSLATION = (key: string) => key.startsWith("fb.") || key.startsWith("issue.");

describe("messages", () => {
  it("every English message has a Tibetan one with the same placeholders", () => {
    const missing: string[] = [];
    for (const key of Object.keys(en) as MessageKey[]) {
      const b = bo[key];
      if (!b && PENDING_TRANSLATION(key)) continue;
      if (!b) missing.push(key);
      else expect(placeholders(b), key).toEqual(placeholders(en[key]));
    }
    expect(missing).toEqual([]);
  });

  it("the feedback form falls back to English in Tibetan until it is translated", () => {
    setLang("bo");
    expect(t("fb.send")).toBe("Send");
  });

  it("Tibetan messages are in Tibetan script", () => {
    for (const [key, s] of Object.entries(bo)) {
      // Brand and plan names stay in Latin script, as on the website.
      if (key === "app.name" || key === "pill.aria" || key === "options.addSite.placeholder" || key.startsWith("plan.")) continue;
      expect(/[ༀ-࿿]/.test(s), key).toBe(true);
    }
  });
});

describe("t", () => {
  it("fills placeholders as text", () => {
    expect(t("card.acceptAll", { n: 3 })).toBe("Accept all 3");
    expect(t("popup.onThisSite", { host: "<b>x</b>" })).toBe("Check writing on <b>x</b>");
  });
  it("uses Tibetan when chosen", () => {
    setLang("bo");
    expect(getLang()).toBe("bo");
    expect(t("card.accept")).toBe(bo["card.accept"]);
  });
});

describe("Tibetan digits (docs/design/TIBETAN-TYPOGRAPHY.md §6)", () => {
  it("num writes Tibetan digits without commas; English is unchanged", () => {
    expect(num(1234567890, "bo")).toBe("༡༢༣༤༥༦༧༨༩༠");
    expect(num(3000, "en")).toBe("3,000");
    expect(localDigits("99+", "bo")).toBe("༩༩+");
    expect(localDigits("99+", "en")).toBe("99+");
  });

  it("t() converts counts but never strings", () => {
    setLang("bo");
    expect(t("card.acceptAll", { n: 12 })).toContain("༡༢");
    expect(t("popup.onThisSite", { host: "site1.example" })).toContain("site1.example");
    expect(t("app.version", { version: "0.1.0" })).toContain("0.1.0");
  });

  it("no Tibetan string has Western digits (the allow-list is empty)", () => {
    const allowed: MessageKey[] = [];
    const bad = Object.entries(bo).filter(([k, v]) => !allowed.includes(k as MessageKey) && /[0-9]/.test(v.replace(/\{\w+\}/g, "")));
    expect(bad).toEqual([]);
  });
});

describe("resolveLang", () => {
  it("the user's choice wins; otherwise Tibetan only for a Tibetan browser", () => {
    expect(resolveLang("en", ["bo-CN"])).toBe("en");
    expect(resolveLang("bo", ["en-US"])).toBe("bo");
    expect(resolveLang("auto", ["en-US", "bo"])).toBe("bo");
    expect(resolveLang("auto", ["BO-IN"])).toBe("bo");
    expect(resolveLang("auto", ["en-US", "zh-CN"])).toBe("en");
    expect(resolveLang("auto", [])).toBe("en");
  });
});
