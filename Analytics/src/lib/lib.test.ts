import { describe, expect, it } from "vitest";
import type { AttentionItem } from "../../../shared/analytics-contract";
import { abVerdict, normalCdf, twoProportion } from "./abtest";
import { sortAttention } from "./attention";
import { delta, formatAgo, formatRate, formatValue } from "./format";
import { shapeFunnel } from "./funnel";
import { parseHash, toHash } from "./route";
import { sparkPath } from "./spark";
import { withAlpha } from "./theme";

describe("abtest", () => {
  it("normalCdf matches known values", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 4);
    expect(normalCdf(-1.959964)).toBeCloseTo(0.025, 4);
  });

  it("two-proportion z matches a hand-worked example", () => {
    // 200/1000 vs 250/1000: pooled 0.225, se = sqrt(.225*.775*.002) = 0.018675, z = 2.677
    const { z, pValue } = twoProportion({ name: "a", users: 1000, conversions: 200 }, { name: "b", users: 1000, conversions: 250 });
    expect(z).toBeCloseTo(2.677, 2);
    expect(pValue).toBeCloseTo(0.0074, 3);
  });

  it("says too early below the floor, however big the gap", () => {
    const v = abVerdict({ name: "A", users: 84, conversions: 4 }, { name: "B", users: 79, conversions: 30 });
    expect(v.kind).toBe("too_early");
    expect(v.pValue).toBeNull();
    expect(v.reason).toMatch(/"A" has 84 people/);
  });

  it("calls a winner, a loser, or no difference", () => {
    const control = { name: "A", users: 1000, conversions: 200 };
    expect(abVerdict(control, { name: "B", users: 1000, conversions: 250 }).kind).toBe("variant_better");
    expect(abVerdict(control, { name: "B", users: 1000, conversions: 150 }).kind).toBe("variant_worse");
    const same = abVerdict(control, { name: "B", users: 1000, conversions: 205 });
    expect(same.kind).toBe("no_difference");
    expect(same.lift).toBeCloseTo(0.025, 5);
  });

  it("is too early when almost everyone converts (too few non-conversions)", () => {
    expect(abVerdict({ name: "A", users: 200, conversions: 195 }, { name: "B", users: 200, conversions: 199 }).kind).toBe("too_early");
  });

  it("splits the threshold across variants (Bonferroni)", () => {
    // p ≈ 0.034: a winner with one variant, not when it is one of three.
    const control = { name: "A", users: 1000, conversions: 200 };
    const variant = { name: "B", users: 1000, conversions: 237 };
    expect(abVerdict(control, variant, 1).kind).toBe("variant_better");
    expect(abVerdict(control, variant, 3).kind).toBe("no_difference");
  });

  it("handles a zero-rate control without dividing by zero", () => {
    const v = abVerdict({ name: "A", users: 500, conversions: 0 }, { name: "B", users: 500, conversions: 20 });
    expect(v.kind).toBe("too_early");
    expect(v.lift).toBeNull();
  });
});

describe("shapeFunnel", () => {
  it("computes shares, losses and the biggest drop", () => {
    const rows = shapeFunnel([
      { id: "visit", label: "V", users: 1000 },
      { id: "signup_started", label: "S", users: 300 },
      { id: "signed_up", label: "U", users: 240 },
    ]);
    expect(rows.map((r) => r.ofStart)).toEqual([1, 0.3, 0.24]);
    expect(rows[1]).toMatchObject({ ofPrevious: 0.3, lost: 700, biggestDrop: true });
    expect(rows[2]).toMatchObject({ ofPrevious: 0.8, lost: 60, biggestDrop: false });
  });

  it("caps a later step at the earlier one (identity merge can over-count)", () => {
    const rows = shapeFunnel([
      { id: "visit", label: "V", users: 100 },
      { id: "signed_up", label: "U", users: 130 },
    ]);
    expect(rows[1]).toMatchObject({ users: 100, ofPrevious: 1, lost: 0 });
  });

  it("survives empty input and zero starts", () => {
    expect(shapeFunnel([])).toEqual([]);
    const rows = shapeFunnel([
      { id: "visit", label: "V", users: 0 },
      { id: "signed_up", label: "U", users: 0 },
    ]);
    expect(rows.every((r) => r.ofStart === 0 && !r.biggestDrop)).toBe(true);
  });
});

describe("delta", () => {
  it("percent change with direction and tone", () => {
    expect(delta(120, 100, "count", "last week")).toMatchObject({ text: "+20%", direction: "up", tone: "better", label: "up 20% vs last week" });
    expect(delta(80, 100, "count", "last week")).toMatchObject({ text: "-20%", direction: "down", tone: "worse" });
  });
  it("flips tone when higher is worse (cost, errors)", () => {
    expect(delta(120, 100, "usd", "x", true).tone).toBe("worse");
    expect(delta(80, 100, "usd", "x", true).tone).toBe("better");
  });
  it("rates compare in points, not percent", () => {
    expect(delta(0.44, 0.4, "rate", "x")).toMatchObject({ text: "+4.0 pts", direction: "up" });
  });
  it("small changes are flat; missing and zero baselines are explicit", () => {
    expect(delta(101, 100, "count", "x").direction).toBe("flat");
    expect(delta(5, null, "count", "x")).toMatchObject({ text: "—", tone: "none" });
    expect(delta(5, 0, "count", "x")).toMatchObject({ text: "new", direction: "up" });
    expect(delta(0, 0, "count", "x").direction).toBe("flat");
  });
});

describe("format", () => {
  it("formats values by unit", () => {
    expect(formatValue(1234, "count")).toBe("1,234");
    expect(formatValue(61000, "words")).toBe("61K");
    expect(formatValue(0.613, "rate")).toBe("61%");
    expect(formatRate(0.052)).toBe("5.2%");
    expect(formatValue(4.5, "usd")).toBe("$4.50");
    expect(formatValue(2400, "ms")).toBe("2.4 s");
  });
  it("formats ages", () => {
    const now = new Date("2026-11-27T12:00:00Z");
    expect(formatAgo("2026-11-27T11:43:00Z", now)).toBe("17 min ago");
    expect(formatAgo("2026-11-27T06:00:00Z", now)).toBe("6 h ago");
    expect(formatAgo("2026-11-20T12:00:00Z", now)).toBe("7 d ago");
    expect(formatAgo("nonsense", now)).toBe("unknown");
  });
});

describe("route", () => {
  it("parses screen, rest and params", () => {
    expect(parseHash("#/funnel?platform=android&country=")).toEqual({ screen: "funnel", rest: [], params: { platform: "android" } });
    expect(parseHash("#/users/abc%2F1")).toEqual({ screen: "users", rest: ["abc/1"], params: {} });
  });
  it("falls back to overview for unknown or empty hashes", () => {
    expect(parseHash("").screen).toBe("overview");
    expect(parseHash("#/nope/x").screen).toBe("overview");
    expect(parseHash("#/nope/x").rest).toEqual([]);
  });
  it("round-trips", () => {
    const h = toHash("funnel", { week: "2026-11-23", platform: "ios", country: undefined });
    expect(h).toBe("#/funnel?platform=ios&week=2026-11-23");
    expect(parseHash(h).params).toEqual({ platform: "ios", week: "2026-11-23" });
    expect(toHash("users", {}, ["a/b"])).toBe("#/users/a%2Fb");
  });
});

describe("sparkPath", () => {
  it("draws nothing for fewer than two points", () => {
    expect(sparkPath([5], 100, 20).d).toBe("");
  });
  it("puts max at the top and min at the bottom", () => {
    const { d, last } = sparkPath([0, 10], 100, 20, 0);
    expect(d).toBe("M0.0 20.0 L100.0 0.0");
    expect(last).toEqual([100, 0]);
  });
  it("centres a flat line", () => {
    expect(sparkPath([3, 3, 3], 100, 20, 0).d).toBe("M0.0 10.0 L50.0 10.0 L100.0 10.0");
  });
});

describe("sortAttention", () => {
  it("severity first, then newest", () => {
    const mk = (id: string, severity: AttentionItem["severity"], since: string): AttentionItem => ({ id, severity, since, title: id, why: "", screen: "funnel" });
    const items = [mk("a", "info", "2026-11-27T10:00:00Z"), mk("b", "critical", "2026-11-25T10:00:00Z"), mk("c", "critical", "2026-11-27T09:00:00Z"), mk("d", "warn", "2026-11-26T10:00:00Z")];
    expect(sortAttention(items).map((i) => i.id)).toEqual(["c", "b", "d", "a"]);
    expect(items[0]?.id).toBe("a");
  });
});

describe("withAlpha", () => {
  it("handles short and long hex (the minifier turns #1155cc into #15c)", () => {
    expect(withAlpha("#15c", 0.12)).toBe("rgba(17, 85, 204, 0.12)");
    expect(withAlpha("#1155CC", 0.5)).toBe("rgba(17, 85, 204, 0.5)");
    expect(withAlpha(" #8ab4f8 ", 1)).toBe("rgba(138, 180, 248, 1)");
    expect(withAlpha("rgb(1, 2, 3)", 0.5)).toBe("rgb(1, 2, 3)");
  });
});
