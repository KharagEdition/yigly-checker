import { describe, expect, it } from "vitest";
import { aiToolsNotice, usageBreakdown } from "./usage-breakdown";
import { editorMessages } from "./i18n/messages/editor";
import type { Allowance, WordUsage } from "./api-types";

// A tiny t() over the real message tables, so the en and bo strings are checked too.
function tFor(locale: "en" | "bo") {
  return (key: string, vars: Record<string, string | number> = {}) => {
    const s = (editorMessages[locale] as Record<string, string>)[key];
    if (s === undefined) throw new Error(`missing ${locale} key ${key}`);
    return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));
  };
}
const en = tFor("en");
const bo = tFor("bo");

const RESET_DAY = "2026-12-10T00:00:00.000Z";
const RESET_MONTH = "2027-01-01T00:00:00.000Z";

const FREE: WordUsage = {
  unit: "words",
  period: "day",
  used: 330,
  limit: 5000,
  remaining: 4670,
  maxChars: 500,
  resetAt: RESET_DAY,
  isExceeded: false,
  tibetanSyllableWeight: 3,
  extras: { used: 40, limit: 200, remaining: 160, isExceeded: false },
};
const FREE_AI_OUT: WordUsage = { ...FREE, extras: { used: 200, limit: 200, remaining: 0, isExceeded: true } };
const STARTER: WordUsage = { ...FREE, period: "month", used: 50_000, limit: 200_000, remaining: 150_000, maxChars: 2000, resetAt: RESET_MONTH, extras: undefined };
const PREMIUM: WordUsage = {
  ...FREE,
  period: "month",
  used: 9000,
  limit: null,
  remaining: null,
  maxChars: null,
  resetAt: RESET_MONTH,
  extras: undefined,
  fairUse: { limited: false, windowHours: 5, resetAt: null },
};
const PREMIUM_PAUSED: WordUsage = { ...PREMIUM, fairUse: { limited: true, windowHours: 5, resetAt: "2026-12-09T14:10:00.000Z" } };
const ADMIN: WordUsage = { ...PREMIUM, fairUse: undefined };

const rowsOf = (b: ReturnType<typeof usageBreakdown>) => Object.fromEntries(b.rows.map((r) => [r.label, r.value]));

describe("top bar AI tools notice", () => {
  it("is shown only when Free's daily AI words are used up, with an Upgrade link", () => {
    expect(aiToolsNotice(FREE, en)).toBeNull();
    expect(aiToolsNotice(FREE_AI_OUT, en)).toEqual({ kind: "usedUp", text: "AI tools used up today — upgrade, or keep using Review", upgrade: true });
    expect(aiToolsNotice(FREE_AI_OUT, bo)?.text).toMatch(/AI/);
  });

  it("says Premium's fair-use pause without an Upgrade link", () => {
    expect(aiToolsNotice(PREMIUM, en)).toBeNull();
    const n = aiToolsNotice(PREMIUM_PAUSED, en);
    expect(n?.kind).toBe("paused");
    expect(n?.upgrade).toBe(false);
    expect(n?.text).toMatch(/^AI paused until .+ \(fair use\) — Review still works$/);
  });

  it("is hidden while the quota is not loaded, for unlimited accounts and on the new plans", () => {
    expect(aiToolsNotice(null, en)).toBeNull();
    expect(aiToolsNotice(ADMIN, en)).toBeNull();
    // NEW_PLANS_ENABLED: the server leaves words.extras out.
    expect(aiToolsNotice({ ...FREE, extras: undefined }, en)).toBeNull();
  });
});

describe("usage popover — old fields (NEW_PLANS_ENABLED off)", () => {
  it("Free: English words, ≈ Tibetan syllables from the shared words, AI tools, daily reset", () => {
    const b = usageBreakdown({ plan: "free" }, FREE, null, en);
    expect(rowsOf(b)).toEqual({
      "English words today": "4,670 of 5,000 left",
      "Tibetan syllables today": "≈ 1,556 left",
      "AI tools": "160 of 200 left",
    });
    expect(b.notes).toEqual([
      "English and Tibetan share one allowance: Tibetan uses it faster.",
      "Rewrite, Tone, Translate and Write have 200 of these words a day.",
    ]);
    expect(b.resets).toHaveLength(1);
    expect(b.resets[0]).toMatch(/^Daily limits reset at /);
    expect(b.canUpgrade).toBe(true);
  });

  it("Free with the AI words used up marks the AI row as used up", () => {
    const b = usageBreakdown({ plan: "free" }, FREE_AI_OUT, null, en);
    expect(b.rows.find((r) => r.id === "ai")).toEqual({ id: "ai", label: "AI tools", value: "Used up", out: true });
  });

  it("Free with every word used up marks both languages", () => {
    const b = usageBreakdown({ plan: "free" }, { ...FREE, used: 5000, remaining: 0, isExceeded: true }, null, en);
    expect(b.rows.filter((r) => r.out).map((r) => r.id)).toEqual(["en", "bo"]);
  });

  it("Starter: this month's words, AI tools counted in them, monthly reset", () => {
    const b = usageBreakdown({ plan: "starter" }, STARTER, null, en);
    expect(rowsOf(b)).toEqual({
      "English words this month": "150,000 of 200,000 left",
      "Tibetan syllables this month": "≈ 50,000 left",
      "AI tools": "Counted in your words",
    });
    expect(b.resets).toEqual([expect.stringMatching(/^Monthly limits reset on /)]);
    expect(b.canUpgrade).toBe(true);
  });

  it("Premium: unlimited words, AI under the 5 h / 24 h fair use", () => {
    const b = usageBreakdown({ plan: "premium", unlimited: true }, PREMIUM, null, en);
    expect(rowsOf(b)).toEqual({ "English words": "Unlimited", "Tibetan syllables": "Unlimited", "AI tools": "Available · fair use over 5 h and 24 h" });
    expect(b.resets).toEqual([]);
    expect(b.canUpgrade).toBe(false);
  });

  it("Premium paused: AI row and reset say when AI is back", () => {
    const b = usageBreakdown({ plan: "premium", unlimited: true }, PREMIUM_PAUSED, null, en);
    const ai = b.rows.find((r) => r.id === "ai")!;
    expect(ai.out).toBe(true);
    expect(ai.value).toMatch(/^Paused until /);
    expect(b.resets).toEqual([expect.stringMatching(/^AI is back at /)]);
  });

  it("admin / unlimited without fair use: everything unlimited, no upgrade", () => {
    const b = usageBreakdown({ plan: "premium", unlimited: true }, ADMIN, null, en);
    expect(rowsOf(b)).toEqual({ "English words": "Unlimited", "Tibetan syllables": "Unlimited", "AI tools": "Unlimited" });
    expect(b.canUpgrade).toBe(false);
  });

  it("before the quota loads: Loading…", () => {
    const b = usageBreakdown(null, null, null, en);
    expect(b.rows.map((r) => r.value)).toEqual(["Loading…", "Loading…"]);
  });
});

const counter = (c: Partial<NonNullable<Allowance["counters"]>[number]>) => ({
  used: 0,
  limit: 0,
  left: 0,
  resetAt: RESET_DAY,
  approxLeft: { a4Pages: {} },
  ...c,
}) as NonNullable<Allowance["counters"]>[number];

const NEW_FREE: Allowance = {
  plan: "free",
  shared: false,
  usedPercent: 40,
  left: { englishWords: 3000, tibetanSyllables: 600, a4Pages: { english: 6, tibetan: 2 } },
  counters: [
    counter({ id: "free-english-day", language: "en", period: "day", unit: "words", used: 2000, limit: 5000, left: 3000, approxLeft: { englishWords: 3000, a4Pages: {} } }),
    counter({ id: "free-tibetan-day", language: "bo", period: "day", unit: "syllables", used: 400, limit: 1000, left: 600, approxLeft: { tibetanSyllables: 600, a4Pages: {} } }),
  ],
};
const NEW_STARTER: Allowance = {
  plan: "starter",
  shared: true,
  usedPercent: 50,
  left: { englishWords: 100_000, tibetanSyllables: 8333, a4Pages: { english: 200, tibetan: 27 } },
  counters: [
    counter({ id: "starter-month", language: "all", period: "month", unit: "units", used: 1_000_000, limit: 3_000_000, left: 2_000_000, resetAt: RESET_MONTH, approxLeft: { englishWords: 2_000_000, tibetanSyllables: 166_666, a4Pages: {} } }),
    counter({ id: "starter-day", language: "all", period: "day", unit: "units", used: 100_000, limit: 200_000, left: 100_000, approxLeft: { englishWords: 100_000, tibetanSyllables: 8333, a4Pages: {} } }),
  ],
};
const NEW_PREMIUM: Allowance = {
  plan: "premium",
  shared: false,
  usedPercent: 100,
  left: { englishWords: 490_000, tibetanSyllables: 0, a4Pages: { english: 980, tibetan: 0 } },
  counters: [
    counter({ id: "premium-english-day", language: "en", period: "day", unit: "words", used: 10_000, limit: 500_000, left: 490_000, approxLeft: { englishWords: 490_000, a4Pages: {} } }),
    counter({ id: "premium-tibetan-month", language: "bo", period: "month", unit: "counted-words", used: 2_000_000, limit: 2_000_000, left: 0, resetAt: RESET_MONTH, approxLeft: { tibetanSyllables: 0, a4Pages: {} } }),
  ],
};

describe("usage popover — allowance (NEW_PLANS_ENABLED on)", () => {
  // With the flag on the server leaves words.extras out.
  const FREE_NEW_WORDS: WordUsage = { ...FREE, extras: undefined };

  it("Free: English words and Tibetan syllables today, AI tools from the same allowance", () => {
    const b = usageBreakdown({ plan: "free" }, FREE_NEW_WORDS, NEW_FREE, en);
    expect(rowsOf(b)).toEqual({
      "English words today": "3,000 left",
      "Tibetan syllables today": "600 left",
      "AI tools": "Counted in your words",
    });
    expect(b.notes).toEqual(["Rewrite, Tone, Humanize, Translate and Write use the same allowance."]);
    expect(b.resets).toEqual([expect.stringMatching(/^Daily limits reset at /)]);
    expect(b.canUpgrade).toBe(true);
  });

  it("Starter: today and this month for each language, ≈ (from units), shared note, both resets", () => {
    const b = usageBreakdown({ plan: "starter" }, { ...STARTER }, NEW_STARTER, en);
    expect(b.rows.map((r) => [r.label, r.value])).toEqual([
      ["English words this month", "≈ 2,000,000 left"],
      ["English words today", "≈ 100,000 left"],
      ["Tibetan syllables this month", "≈ 166,666 left"],
      ["Tibetan syllables today", "≈ 8,333 left"],
      ["AI tools", "Counted in your words"],
    ]);
    expect(b.notes[0]).toBe("English and Tibetan share one allowance: Tibetan uses it faster.");
    expect(b.resets).toEqual([expect.stringMatching(/^Daily limits reset at /), expect.stringMatching(/^Monthly limits reset on /)]);
    // Never units.
    expect(JSON.stringify(b)).not.toMatch(/unit/i);
  });

  it("Premium: English today, Tibetan this month used up, fair use kept, no upgrade", () => {
    const b = usageBreakdown({ plan: "premium" }, PREMIUM, NEW_PREMIUM, en);
    expect(b.rows.map((r) => [r.label, r.value, r.out])).toEqual([
      ["English words today", "490,000 left", false],
      ["Tibetan syllables this month", "Used up", true],
      ["AI tools", "Available · fair use over 5 h and 24 h", false],
    ]);
    expect(b.canUpgrade).toBe(false);
  });

  it("an allowance from an older server (no counters) shows the totals", () => {
    const noCounters: Allowance = { ...NEW_FREE, counters: undefined };
    const b = usageBreakdown({ plan: "free" }, FREE_NEW_WORDS, noCounters, en);
    expect(rowsOf(b)).toEqual({ "English words": "≈ 3,000 left", "Tibetan syllables": "≈ 600 left", "AI tools": "Counted in your words" });
  });
});

describe("Tibetan", () => {
  it("every row and note is Tibetan text with Tibetan digits, no thousands commas", () => {
    const b = usageBreakdown({ plan: "free" }, FREE, null, bo, "bo");
    const text = [...b.rows.flatMap((r) => [r.label, r.value]), ...b.notes, ...b.resets].join(" ");
    expect(text).not.toMatch(/[0-9]/);
    expect(text).toContain("༤༦༧༠");
    expect(text).not.toMatch(/English|Tibetan|left/);
  });
});
