import { describe, expect, it } from "vitest";
import type { SpeedGroup, SpeedStats } from "../../../shared/analytics-contract";
import { sampleAfterSlow, sampleSpeed } from "../api/sample/speed";
import {
  dailyFor,
  dailyKeys,
  hasHedgeData,
  hasStreamData,
  keyLabel,
  modelHourGrid,
  nextActionRows,
  rate,
  seriesOf,
  speedParams,
  waited,
  weekGrid,
  withinShares,
} from "./speed";

const NOW = new Date("2026-12-10T06:00:00Z");

function stats(over: Partial<SpeedStats> = {}): SpeedStats {
  const zero = Object.fromEntries(Object.keys(sampleSpeed(NOW, 7, "all").groups[0]!).map((k) => [k, 0])) as unknown as SpeedStats;
  return { ...zero, p50Ms: null, p90Ms: null, p95Ms: null, p99Ms: null, ...over };
}

describe("speed params", () => {
  it("defaults to 28 days, by task, all requests; ignores unknown values", () => {
    expect(speedParams({})).toEqual({ days: 28, by: "task", key: "*" });
    expect(speedParams({ days: "7", by: "language", key: "bo" })).toEqual({ days: 7, by: "language", key: "bo" });
    expect(speedParams({ days: "30", by: "user_id" })).toEqual({ days: 28, by: "task", key: "*" });
  });
});

describe("shares", () => {
  it("within 1/3/10 s are of answered requests; nothing answered = no data, not 0 %", () => {
    expect(withinShares(stats({ answered: 200, within1s: 50, within3s: 150, within10s: 196 }))).toEqual({ le1: 0.25, le3: 0.75, le10: 0.98 });
    expect(withinShares(stats())).toEqual({ le1: null, le3: null, le10: null });
    expect(rate(1, 0)).toBeNull();
  });

  it("people waited on everything but refusals", () => {
    expect(waited(stats({ requests: 100, refused: 7 }))).toBe(93);
  });

  it("later steps' data counts as present only once recorded", () => {
    expect(hasHedgeData([stats()])).toBe(false);
    expect(hasHedgeData([stats({ chainRequests: 3 })])).toBe(true);
    expect(hasStreamData([stats({ streamed: 0, streamKnown: 0 })])).toBe(false);
    expect(hasStreamData([stats({ streamKnown: 4 })])).toBe(true);
  });
});

describe("daily series", () => {
  const speed = sampleSpeed(NOW, 28, "task");

  it("all requests, or one key of the breakdown, oldest first", () => {
    const all = dailyFor(speed, "*");
    expect(all).toHaveLength(28);
    expect(all[0]!.day < all[27]!.day).toBe(true);
    expect(dailyFor(speed, "grammar").every((p) => p.stats.dim === "task" && p.stats.key === "grammar")).toBe(true);
    expect(dailyKeys(speed)[0]).toBe("grammar");
  });

  it("skips days whose measure is unknown instead of drawing a zero", () => {
    const points = [
      { day: "2026-12-01", stats: { ...stats({ p50Ms: 1200 }), dim: "all", key: "*", provider: null } as SpeedGroup },
      { day: "2026-12-02", stats: { ...stats(), dim: "all", key: "*", provider: null } as SpeedGroup },
    ];
    expect(seriesOf(points, (s) => s.p50Ms, (d) => d)).toEqual({ labels: ["2026-12-01"], values: [1200] });
  });
});

describe("grids", () => {
  const speed = sampleSpeed(NOW, 7, "all");

  it("week heatmap: Monday first, 24 UTC hours per row", () => {
    const g = weekGrid(speed, (c) => c.p50Ms);
    expect(g.map((r) => r.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(g.every((r) => r.values.length === 24)).toBe(true);
  });

  it("model × hour: busiest model first, thin hours left empty", () => {
    const g = modelHourGrid(speed, (s) => s.p50Ms, 1);
    expect(g[0]!.label).toBe("gemini-2.5-flash");
    expect(g[0]!.sub).toContain("google");
    const strict = modelHourGrid(speed, (s) => s.p50Ms, 10_000_000);
    expect(strict.every((r) => r.values.every((v) => v === null))).toBe(true);
  });

  it("model × hour: the threshold counts answers (what p50/p95 are over), not requests", () => {
    const hour = { ...speed.hourly.find((h) => h.dim === "model")!, hour: 3, requests: 50, answered: 1, p50Ms: 900 };
    const thin = { ...speed, hourly: [hour] };
    expect(modelHourGrid(thin, (s) => s.p50Ms, 5)[0]!.values[3]).toBeNull();
    expect(modelHourGrid(thin, (s) => s.p50Ms, 1)[0]!.values[3]).toBe(900);
  });

  it("labels: lengths and apps read as words, codes stay codes", () => {
    expect(keyLabel("length", "xlong")).toMatch(/Very long/);
    expect(keyLabel("client", "browser")).toMatch(/website \+ extension/);
    expect(keyLabel("task", "try_grammar")).toBe("try_grammar");
  });
});

describe("after slow answers", () => {
  it("shares per outcome add up to 1, and compare with fast answers in points", () => {
    const next = [
      { dim: "all" as const, key: "*", outcome: "fast" as const, action: "left" as const, answers: 20, users: 5 },
      { dim: "all" as const, key: "*", outcome: "fast" as const, action: "kept_using" as const, answers: 80, users: 9 },
      { dim: "all" as const, key: "*", outcome: "slow" as const, action: "left" as const, answers: 4, users: 2 },
      { dim: "all" as const, key: "*", outcome: "slow" as const, action: "rerun" as const, answers: 6, users: 2 },
      { dim: "task" as const, key: "tone", outcome: "slow" as const, action: "left" as const, answers: 99, users: 1 },
    ];
    const rows = nextActionRows(next);
    const fast = rows.find((r) => r.outcome === "fast")!;
    const slow = rows.find((r) => r.outcome === "slow")!;
    expect(fast.answers).toBe(100);
    expect(slow.answers).toBe(10);
    expect(slow.shares.left).toBeCloseTo(0.4);
    expect(slow.vsFast.left).toBeCloseTo(0.2);
    expect(slow.vsFast.rerun).toBeCloseTo(0.6);
    expect(fast.vsFast.left).toBeNull();
    expect(rows.find((r) => r.outcome === "failed")!.shares.left).toBeNull();
    expect(Object.values(slow.shares).reduce((a, b) => (a ?? 0) + (b ?? 0), 0)).toBeCloseTo(1);
    expect(nextActionRows(next, "task", "tone").find((r) => r.outcome === "slow")!.answers).toBe(99);
  });

  it("sample data follows the contract: no come-back rows for 7 days", () => {
    expect(sampleAfterSlow(7).comeBack).toEqual([]);
    expect(sampleAfterSlow(28).comeBack.map((b) => b.bucket)).toEqual(["none", "some", "many", "most"]);
  });
});
