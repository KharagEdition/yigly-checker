import type { VisitChannel, VisitCounts, VisitSources } from "../../../shared/analytics-contract";
import type { VisitFilters } from "../api/provider";

/** "Where visitors come from": filters from the URL, labels and the per-visit rates. Pure. */

export const VISIT_CHANNELS: readonly VisitChannel[] = ["search", "ai", "social", "campaign", "referral", "direct"];

export const CHANNEL_LABEL: Record<VisitChannel, string> = {
  search: "Search engines",
  ai: "AI assistants",
  social: "Social sites",
  campaign: "Campaign links (utm)",
  referral: "Other websites",
  direct: "Direct / unknown",
};

/** Filters live in the URL (`#/sources?days=90&channel=search`); unknown values fall back to the defaults. */
export function visitFiltersFromParams(p: Record<string, string>): VisitFilters {
  const days = Number(p.days);
  return {
    days: days === 7 || days === 28 || days === 90 ? days : undefined,
    channel: (VISIT_CHANNELS as readonly string[]).includes(p.channel ?? "") ? (p.channel as VisitChannel) : undefined,
  };
}

export interface VisitRates {
  freeTry: number | null;
  freeTryLimit: number | null;
  signupStarted: number | null;
  signInChosen: number | null;
  signedInAtStart: number | null;
}

/** Each next step as a share of the visits (0..1); null when there were no visits. */
export function visitRates(c: VisitCounts): VisitRates {
  const of = (n: number) => (c.visits > 0 ? Math.min(1, n / c.visits) : null);
  return {
    freeTry: of(c.freeTry),
    freeTryLimit: of(c.freeTryLimit),
    signupStarted: of(c.signupStarted),
    signInChosen: of(c.signInChosen),
    signedInAtStart: of(c.signedInAtStart),
  };
}

/** Share of all visits in the window that each channel brought (0..1). */
export function channelShare(d: Pick<VisitSources, "byChannel">, channel: VisitChannel): number {
  const all = d.byChannel.reduce((s, c) => s + c.visits, 0);
  const one = d.byChannel.find((c) => c.channel === channel)?.visits ?? 0;
  return all > 0 ? one / all : 0;
}

/** The trend series: visits per day for the filtered channel, or all channels together. */
export function visitTrend(d: Pick<VisitSources, "daily" | "channel">): { days: string[]; visits: number[] } {
  return {
    days: d.daily.map((x) => x.day),
    visits: d.daily.map((x) => (d.channel ? x.byChannel[d.channel] ?? 0 : x.visits)),
  };
}
