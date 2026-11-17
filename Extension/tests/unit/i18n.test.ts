import { afterEach, describe, expect, it } from "vitest";
import { getLang, resolveLang, setLang, t } from "../../src/i18n";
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
