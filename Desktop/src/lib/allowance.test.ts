import { describe, expect, it } from "vitest";
import { allowanceLeftText, allowanceShare, validAllowance, type Allowance } from "./allowance";

const meter = (over: Partial<Allowance> = {}): Allowance => ({
  plan: "premium",
  shared: false,
  usedPercent: 40,
  left: { englishWords: 3800, tibetanSyllables: 600 },
  ...over,
});

describe("allowance meter", () => {
  it("says English words and Tibetan syllables left, with 'and' for separate allowances", () => {
    expect(allowanceLeftText(meter())).toBe("≈ 3,800 English words and 600 Tibetan syllables left");
  });

  it("says 'or' when one allowance serves both languages", () => {
    expect(allowanceLeftText(meter({ shared: true }))).toBe("≈ 3,800 English words or 600 Tibetan syllables left");
  });

  it("writes Tibetan with Tibetan digits and no thousands commas", () => {
    expect(allowanceLeftText(meter(), "bo")).toBe("དབྱིན་ཡིག་ཚིག་ ༣༨༠༠ ཙམ་དང་བོད་ཡིག་ཚེག་བར་ ༦༠༠ ཙམ་ལྷག་ཡོད།");
    expect(allowanceLeftText(meter({ shared: true }), "bo")).toBe("དབྱིན་ཡིག་ཚིག་ ༣༨༠༠ ཙམ་མམ་བོད་ཡིག་ཚེག་བར་ ༦༠༠ ཙམ་ལྷག་ཡོད།");
  });

  it("fills the bar to the fullest counter, kept within 0–1", () => {
    expect(allowanceShare(meter({ usedPercent: 40 }))).toBe(0.4);
    expect(allowanceShare(meter({ usedPercent: 130 }))).toBe(1);
    expect(allowanceShare(meter({ usedPercent: -5 }))).toBe(0);
  });

  it("is hidden when absent or malformed", () => {
    expect(validAllowance(undefined)).toBeNull();
    expect(validAllowance(null)).toBeNull();
    expect(validAllowance("x")).toBeNull();
    expect(validAllowance({ usedPercent: 10 })).toBeNull();
    expect(validAllowance({ usedPercent: "10", left: { englishWords: 1, tibetanSyllables: 1 } })).toBeNull();
    expect(validAllowance({ usedPercent: 10, left: { englishWords: 1 } })).toBeNull();
    expect(validAllowance(meter())).toEqual(meter());
  });
});
