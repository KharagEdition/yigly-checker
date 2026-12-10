import { describe, expect, it } from "vitest";
import { allowanceLeftText, allowanceShare, validAllowance } from "./plan-display";
import { editorMessages } from "./i18n/messages/editor";
import type { Allowance } from "./api-types";

// A tiny t() over the real message tables, so the en and bo strings are checked too.
function tFor(locale: "en" | "bo") {
  return (key: string, vars: Record<string, string | number> = {}) =>
    ((editorMessages[locale] as Record<string, string>)[key]).replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));
}

const FREE: Allowance = { plan: "free", shared: false, usedPercent: 40, left: { englishWords: 3800, tibetanSyllables: 600, a4Pages: { english: 7, tibetan: 2 } } };
const STARTER: Allowance = { plan: "starter", shared: true, usedPercent: 62, left: { englishWords: 1_100_000, tibetanSyllables: 91_666, a4Pages: { english: 2200, tibetan: 305 } } };

describe("the new plans' meter", () => {
  it("says English words and Tibetan syllables left: 'and' for own counters, 'or' for one shared allowance", () => {
    expect(allowanceLeftText(FREE, tFor("en"))).toBe("≈ 3,800 English words and 600 Tibetan syllables left");
    expect(allowanceLeftText(STARTER, tFor("en"))).toBe("≈ 1,100,000 English words or 91,666 Tibetan syllables left");
  });

  it("Tibetan: Tibetan digits, no thousands commas", () => {
    expect(allowanceLeftText(FREE, tFor("bo"), "bo")).toBe("དབྱིན་ཡིག་ཚིག་ ༣༨༠༠ ཙམ་དང་བོད་ཡིག་ཚེག་བར་ ༦༠༠ ཙམ་ལྷག་ཡོད།");
  });

  it("the bar fills from the fullest counter", () => {
    expect(allowanceShare(FREE)).toBe(0.4);
    expect(allowanceShare({ ...FREE, usedPercent: 130 })).toBe(1);
  });

  it("is hidden while the server sends no meter, or one of the wrong shape", () => {
    expect(validAllowance(undefined)).toBeNull();
    expect(validAllowance({ plan: "free" } as unknown as Allowance)).toBeNull();
    expect(validAllowance(FREE)).toBe(FREE);
  });
});
