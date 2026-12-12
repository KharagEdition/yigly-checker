import type {
  AnalyticsResponse,
  AttentionItem,
  Experiment,
  Funnel,
  FunnelStep,
  Kpi,
  Overview,
  Platform,
  ResponseMeta,
  SegmentFilters,
  StaffMe,
} from "../../../../shared/analytics-contract";
import type { DataProvider } from "../provider";
import { sampleBots, sampleErrors, sampleHealth, samplePayments, sampleRetention, sampleRulesVsAi, sampleUsage, sampleVisitSources, sampleWhoWhere } from "./screens";
import { sampleAfterSlow, sampleSpeed } from "./speed";
import { sampleReveal, sampleTimeline, sampleUser, sampleUsers } from "./users";
import { hashString, lastDays, mondayOf, seededRandom, sleep } from "./random";

/**
 * Built-in sample data that follows the contract, for development before the backend endpoints
 * exist and for demos. Made-up numbers and made-up people only; every response says `sample: true`
 * and the app shows a SAMPLE banner.
 */

const PLATFORMS: Platform[] = ["web", "android", "ios", "desktop", "extension"];
const COUNTRIES = ["IN", "NP", "US", "CA", "CH", "BT", "AU", "GB"];
const SOURCES = ["play_store", "facebook", "friend", "google", "youtube", "monastery", "utm:newsletter"];

function meta(now: Date, days: number, source: string): ResponseMeta {
  const computedAt = new Date(now.getTime() - 17 * 60_000).toISOString();
  return {
    computedAt,
    window: { from: new Date(now.getTime() - days * 86_400_000).toISOString(), to: now.toISOString() },
    source,
    stale: false,
    sqlVersion: `${source.replace(/^sample:/, "")}@sample`,
    sample: true,
  };
}

function series(days: string[], rnd: () => number, base: number, trend: number, noise: number): { day: string; value: number }[] {
  return days.map((day, i) => {
    const weekday = new Date(day + "T00:00:00Z").getUTCDay();
    const weekend = weekday === 0 || weekday === 6 ? 0.82 : 1;
    const v = base * (1 + trend * (i / days.length)) * weekend * (1 + (rnd() - 0.5) * noise);
    return { day, value: Math.max(0, Math.round(v)) };
  });
}

function sum(xs: { value: number }[]): number {
  return xs.reduce((a, b) => a + b.value, 0);
}

export function sampleOverview(now: Date): Overview {
  const rnd = seededRandom(20261127);
  const days = lastDays(14, now);
  const mk = (
    id: string,
    label: string,
    unit: Kpi["unit"],
    base: number,
    trend: number,
    opts: { higherIsWorse?: boolean; rate?: boolean } = {},
  ): Kpi => {
    const daily = series(days, rnd, base, trend, 0.25);
    const cur = daily.slice(7);
    const prev = daily.slice(0, 7);
    const agg = (xs: { value: number }[]) => (opts.rate ? sum(xs) / xs.length / 1000 : sum(xs));
    return {
      id,
      label,
      unit,
      value: agg(cur),
      baseline: agg(prev),
      baselineLabel: "previous 7 days",
      daily: opts.rate ? daily.map((d) => ({ day: d.day, value: d.value / 1000 })) : daily,
      higherIsWorse: opts.higherIsWorse,
    };
  };
  const kpis: Kpi[] = [
    mk("active_users", "Active users", "count", 180, 0.12),
    mk("new_signups", "New sign-ups", "count", 22, -0.18),
    mk("checks", "Checks", "count", 1450, 0.08),
    mk("accept_rate", "Fixes accepted", "rate", 610, 0.04, { rate: true }),
    mk("words", "Words checked", "words", 61000, 0.1),
    mk("ai_cost", "AI cost", "usd", 4, 0.3, { higherIsWorse: true }),
  ];
  const at = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const attention: AttentionItem[] = [
    {
      id: "signup-drop-android",
      severity: "critical",
      title: "Android sign-ups down 41% this week",
      why: "13 vs usual 20–24 a week (last 8 weeks). Sign-in errors on Android doubled on the same day.",
      screen: "funnel",
      params: { platform: "android" },
      since: at(52),
    },
    {
      id: "bot-ip-cluster",
      severity: "critical",
      title: "7 new accounts from one data-centre IP",
      why: "Hetzner AS24940, all within 9 minutes; usual is at most 2 accounts per IP a day.",
      screen: "bots",
      since: at(6),
    },
    {
      id: "tibetan-rule-false-alarms",
      severity: "warn",
      title: "Tibetan rule bo.particle.gi: AI disagrees 38% of the time",
      why: "Up from 12% last week, after engine 0.14 shipped. Accept rate for this rule fell to 41%.",
      screen: "rules",
      params: { language: "bo" },
      since: at(30),
    },
    {
      id: "latency-np-evening",
      severity: "warn",
      title: "Nepal evening latency 2.4 s median",
      why: "18:00–22:00 UTC, vs 0.9 s for India at the same hours.",
      screen: "where",
      since: at(20),
    },
    {
      id: "premium-near-limit",
      severity: "info",
      title: "9 Premium users hit the fair-use window twice this week",
      why: "Usual is 2–3. Mostly desktop users checking long documents.",
      screen: "usage",
      since: at(12),
    },
  ];
  return { kpis, attention };
}

const STEP_LABELS: [FunnelStep["id"], string, number][] = [
  ["visit", "Visited the website", 1],
  ["signup_started", "Started sign-up", 0.31],
  ["signed_up", "Signed up", 0.74],
  ["first_check", "First check", 0.81],
  ["first_accept", "First fix accepted", 0.66],
  ["active_d2_7", "Came back (day 2–7)", 0.52],
  ["paywall_viewed", "Saw the paywall", 0.38],
  ["purchase_completed", "Paid", 0.06],
];

export function sampleFunnel(now: Date, f: SegmentFilters): Funnel {
  const key = `${f.platform ?? ""}|${f.country ?? ""}|${f.source ?? ""}|${f.week ?? ""}`;
  const rnd = seededRandom(hashString(key));
  const narrowing = [f.platform, f.country, f.source, f.week].filter(Boolean).length;
  let users = Math.round(5200 / Math.pow(3.2, narrowing) * (0.8 + rnd() * 0.4));
  const steps: FunnelStep[] = STEP_LABELS.map(([id, label, rate], i) => {
    if (i > 0) users = Math.round(users * Math.min(1, rate * (0.85 + rnd() * 0.3)));
    return { id, label, users };
  });
  const weeks: string[] = [];
  for (let i = 0; i < 8; i++) weeks.push(mondayOf(new Date(now.getTime() - i * 7 * 86_400_000)));
  const experiments: Experiment[] = [
    {
      id: "onboarding-tour",
      name: "Onboarding tour vs none",
      goal: "first_accept",
      startedAt: new Date(now.getTime() - 21 * 86_400_000).toISOString(),
      variants: [
        { name: "No tour (control)", users: 1240, conversions: 409 },
        { name: "3-step tour", users: 1225, conversions: 478 },
      ],
    },
    {
      id: "paywall-copy",
      name: "Paywall copy: words vs features",
      goal: "purchase_completed",
      startedAt: new Date(now.getTime() - 4 * 86_400_000).toISOString(),
      variants: [
        { name: "Features (control)", users: 84, conversions: 4 },
        { name: "Words left", users: 79, conversions: 6 },
      ],
    },
  ];
  return { steps, options: { platforms: PLATFORMS, countries: COUNTRIES, sources: SOURCES, weeks }, experiments };
}

export const SAMPLE_STAFF: StaffMe = {
  uid: "sample-owner",
  email: "staff@example.com",
  role: "owner",
  canRevealText: true,
};

export function sampleProvider(opts: { delayMs?: number; now?: () => Date } = {}): DataProvider {
  const delay = opts.delayMs ?? 250;
  const now = opts.now ?? (() => new Date());
  async function reply<T>(days: number, source: string, data: T | (() => T)): Promise<AnalyticsResponse<T>> {
    if (delay) await sleep(delay);
    return { meta: meta(now(), days, source), data: typeof data === "function" ? (data as () => T)() : data };
  }
  return {
    kind: "sample",
    me: () => reply(0, "sample", SAMPLE_STAFF),
    overview: () => reply(7, "sample:agg_overview_daily", sampleOverview(now())),
    funnel: (f) => reply(56, "sample:agg_funnel_weekly", sampleFunnel(now(), f)),
    users: (q) => reply(28, "sample:users_daily", () => ({ users: sampleUsers(now(), q) })),
    user: (uid) => reply(28, "sample:users_daily+safety.requests", () => sampleUser(now(), uid)),
    userTimeline: (uid, cursor) => reply(90, "sample:events+check_results", () => sampleTimeline(now(), uid, cursor)),
    revealText: (uid, requestId, reason) => reply(0, "sample:safety.texts", () => sampleReveal(now(), uid, requestId, reason)),
    retention: (f) => reply(84, "sample:agg_retention_weekly", () => sampleRetention(now(), f)),
    health: () => reply(28, "sample:agg_health_daily", () => sampleHealth(now())),
    rulesVsAi: (language) => reply(28, "sample:agg_rules_vs_ai", () => sampleRulesVsAi(language)),
    whoWhere: () => reply(28, "sample:agg_geo", sampleWhoWhere),
    bots: () => reply(7, "sample:agg_risk_flags", () => sampleBots(now())),
    usage: () => reply(28, "sample:agg_usage_daily", () => sampleUsage(now())),
    errors: () => reply(14, "sample:agg_errors_daily", () => sampleErrors(now())),
    payments: () => reply(28, "sample:events", samplePayments),
    visitSources: (f) => reply(f.days ?? 28, "sample:agg_visit_sources", () => sampleVisitSources(now(), f)),
    speed: (days, by) => reply(days, "sample:agg_speed", () => sampleSpeed(now(), days, by)),
    afterSlow: (days) => reply(days, "sample:agg_after_slow", () => sampleAfterSlow(days)),
  };
}

