import { describe, expect, it } from "vitest";
import { averageCurve, finiteRange, heatLevel, languageRates, matchShare, mismatches, retentionMatrix, rulesForReview, withShares } from "./screens";
import { sampleRetention, sampleRulesVsAi } from "../api/sample/screens";

describe("retention", () => {
  const cohorts = [
    { week: "2026-11-02", size: 100, active: [50, 40, 30] },
    { week: "2026-11-09", size: 300, active: [60, 30] },
    { week: "2026-11-16", size: 0, active: [] },
  ];

  it("turns counts into shares and leaves future weeks empty", () => {
    const m = retentionMatrix(cohorts);
    expect(m[0]!.rates.slice(0, 4)).toEqual([0.5, 0.4, 0.3, null]);
    expect(m[1]!.rates.slice(0, 3)).toEqual([0.2, 0.1, null]);
    expect(m[2]!.rates.every((r) => r === null)).toBe(true);
    expect(m[0]!.rates).toHaveLength(12);
  });

  it("averages by size using only cohorts old enough for that week", () => {
    const avg = averageCurve(cohorts);
    expect(avg[0]).toBeCloseTo(110 / 400); // (50 + 60) / (100 + 300)
    expect(avg[1]).toBeCloseTo(70 / 400);
    expect(avg[2]).toBeCloseTo(0.3); // only the oldest cohort has week 3
    expect(avg[3]).toBeNull();
  });

  it("caps active at cohort size (bad input never shows > 100%)", () => {
    expect(retentionMatrix([{ week: "w", size: 10, active: [12] }])[0]!.rates[0]).toBe(1);
    expect(averageCurve([{ week: "w", size: 10, active: [12] }])[0]).toBe(1);
  });

  it("sample cohorts get younger with fewer weeks", () => {
    const r = sampleRetention(new Date("2026-11-27T12:00:00Z"), {});
    const lengths = r.cohorts.map((c) => c.active.length);
    expect(lengths[0]).toBe(11);
    expect(lengths[lengths.length - 1]).toBe(0);
    expect(r.cohorts.every((c) => c.active.every((a) => a <= c.size))).toBe(true);
  });
});

describe("heatLevel", () => {
  it("buckets min..max into 0..4, keeps null", () => {
    expect(heatLevel(0, 0, 100)).toBe(0);
    expect(heatLevel(50, 0, 100)).toBe(2);
    expect(heatLevel(100, 0, 100)).toBe(4);
    expect(heatLevel(null, 0, 100)).toBeNull();
    expect(heatLevel(5, 5, 5)).toBe(4);
  });
  it("finiteRange ignores gaps", () => {
    expect(finiteRange([null, 3, 9, null, 1])).toEqual([1, 9]);
    expect(finiteRange([null])).toEqual([0, 0]);
  });
});

describe("rules vs AI", () => {
  it("language rates", () => {
    const r = languageRates({ language: "bo", checks: 1, both: 60, rulesOnly: 40, aiOnly: 140, acceptRules: null, acceptAi: null });
    expect(r.agreement).toBeCloseTo(0.6);
    expect(r.falseAlarm).toBeCloseTo(0.4);
    expect(r.coverage).toBeCloseTo(0.3);
    expect(languageRates({ language: "x", checks: 0, both: 0, rulesOnly: 0, aiOnly: 0, acceptRules: null, acceptAi: null }).agreement).toBeNull();
  });

  it("review order: judged rules by false-alarm share, small ones last", () => {
    const rows = rulesForReview([
      { language: "bo", ruleId: "small", errorType: "x", both: 1, rulesOnly: 9, shown: 5, accepted: 1 },
      { language: "bo", ruleId: "good", errorType: "x", both: 90, rulesOnly: 10, shown: 80, accepted: 60 },
      { language: "bo", ruleId: "bad", errorType: "x", both: 40, rulesOnly: 60, shown: 0, accepted: 0 },
    ]);
    expect(rows.map((r) => r.ruleId)).toEqual(["bad", "good", "small"]);
    expect(rows[0]).toMatchObject({ fired: 100, falseAlarm: 0.6, accept: null, judged: true });
    expect(rows[2]!.judged).toBe(false);
  });

  it("sample filters by language", () => {
    const bo = sampleRulesVsAi("bo");
    expect(bo.languages.map((l) => l.language)).toEqual(["bo"]);
    expect(bo.rules.every((r) => r.language === "bo") && bo.misses.every((m) => m.language === "bo")).toBe(true);
  });
});

describe("who & where", () => {
  const rows = [
    { stated: "IN", ip: "IN", users: 80 },
    { stated: "IN", ip: "US", users: 5 },
    { stated: null, ip: "NP", users: 15 },
  ];
  it("lists mismatches biggest first, missing stated counts as mismatch", () => {
    expect(mismatches(rows).map((r) => r.users)).toEqual([15, 5]);
    expect(matchShare(rows)).toBeCloseTo(0.8);
    expect(matchShare([])).toBeNull();
  });
});

describe("withShares", () => {
  it("share of total and of max; negatives count as zero", () => {
    const s = withShares([{ label: "a", n: 30 }, { label: "b", n: 10 }, { label: "c", n: -5 }], (x) => x.n);
    expect(s.map((x) => x.share)).toEqual([0.75, 0.25, 0]);
    expect(s.map((x) => x.ofMax)).toEqual([1, 1 / 3, 0]);
  });
});
