import { describe, expect, it } from "vitest";
import { sampleFunnel, sampleOverview, sampleProvider } from ".";
import { shapeFunnel } from "../../lib/funnel";

const NOW = new Date("2026-11-27T12:00:00Z");

describe("sample provider", () => {
  it("marks every response as sample and is deterministic", async () => {
    const p = sampleProvider({ delayMs: 0, now: () => NOW });
    const a = await p.overview();
    const b = await p.overview();
    expect(a.meta.sample).toBe(true);
    expect(a).toEqual(b);
    expect((await p.funnel({})).meta.sample).toBe(true);
    expect((await p.me()).data.role).toBe("owner");
  });

  it("overview KPIs have a value, a baseline and 14 daily points", () => {
    const o = sampleOverview(NOW);
    expect(o.kpis.length).toBeGreaterThanOrEqual(4);
    for (const k of o.kpis) {
      expect(k.daily).toHaveLength(14);
      expect(k.baseline).not.toBeNull();
      if (k.unit === "rate") expect(k.value).toBeLessThanOrEqual(1);
    }
    expect(o.attention.some((a) => a.severity === "critical")).toBe(true);
  });

  it("funnel steps never grow and filters narrow the segment", () => {
    const all = sampleFunnel(NOW, {});
    const rows = shapeFunnel(all.steps);
    expect(rows.map((r) => r.users)).toEqual(all.steps.map((s) => s.users));
    const narrow = sampleFunnel(NOW, { platform: "android", country: "IN" });
    expect(narrow.steps[0]!.users).toBeLessThan(all.steps[0]!.users);
    expect(all.options.weeks).toHaveLength(8);
    expect(all.options.weeks[0]).toBe("2026-11-23");
  });
});
