import { describe, expect, it } from "vitest";
import type { VisitChannel, VisitSources } from "../../../shared/analytics-contract";
import { sampleVisitSources } from "../api/sample/screens";
import { channelShare, visitFiltersFromParams, visitRates, visitTrend } from "./visit-sources";

const zero = (): Record<VisitChannel, number> => ({ search: 0, ai: 0, social: 0, campaign: 0, referral: 0, direct: 0 });

describe("visit sources", () => {
  it("reads only known periods and channels from the URL", () => {
    expect(visitFiltersFromParams({ days: "90", channel: "search" })).toEqual({ days: 90, channel: "search" });
    expect(visitFiltersFromParams({ days: "365", channel: "email" })).toEqual({ days: undefined, channel: undefined });
    expect(visitFiltersFromParams({})).toEqual({ days: undefined, channel: undefined });
  });

  it("next steps as shares of the visits; none when there were no visits", () => {
    const r = visitRates({ visits: 200, freeTry: 50, freeTryLimit: 10, signupStarted: 8, signInChosen: 4, signedInAtStart: 0 });
    expect(r).toEqual({ freeTry: 0.25, freeTryLimit: 0.05, signupStarted: 0.04, signInChosen: 0.02, signedInAtStart: 0 });
    expect(visitRates({ visits: 0, freeTry: 0, freeTryLimit: 0, signupStarted: 0, signInChosen: 0, signedInAtStart: 0 }).freeTry).toBeNull();
  });

  it("channel share of all visits, and the trend for one channel or all", () => {
    const counts = { freeTry: 0, freeTryLimit: 0, signupStarted: 0, signInChosen: 0, signedInAtStart: 0 };
    const d: Pick<VisitSources, "byChannel" | "daily" | "channel"> = {
      channel: null,
      byChannel: [{ channel: "search", visits: 30, ...counts }, { channel: "direct", visits: 10, ...counts }],
      daily: [
        { day: "2026-12-10", visits: 5, byChannel: { ...zero(), search: 3, direct: 2 } },
        { day: "2026-12-11", visits: 0, byChannel: zero() },
      ],
    };
    expect(channelShare(d, "search")).toBe(0.75);
    expect(channelShare(d, "ai")).toBe(0);
    expect(visitTrend(d)).toEqual({ days: ["2026-12-10", "2026-12-11"], visits: [5, 0] });
    expect(visitTrend({ ...d, channel: "search" }).visits).toEqual([3, 0]);
  });

  it("sample data follows the contract: every day, the channel filter narrows the lists only", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    const all = sampleVisitSources(now, {});
    expect(all.daily).toHaveLength(28);
    expect(all.byChannel[0]?.channel).toBe("search");
    const ai = sampleVisitSources(now, { days: 7, channel: "ai" });
    expect(ai.daily).toHaveLength(7);
    expect(ai.sources.every((s) => s.channel === "ai")).toBe(true);
    expect(ai.campaigns).toEqual([]);
    expect(ai.byChannel).toHaveLength(6);
    expect(ai.daily.every((x) => x.visits === x.byChannel.ai)).toBe(true);
  });
});
