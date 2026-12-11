import type {
  AfterSlow,
  AnswerOutcome,
  NextAction,
  SlowShareBucket,
  Speed,
  SpeedDim,
  SpeedGroup,
  SpeedStats,
} from "../../../shared/analytics-contract";

/**
 * Display maths for the Speed, AI providers and Waiting & after screens (Analytics/docs/SPEED-DASHBOARD.md).
 * The server sends counts and percentiles; shares, labels and grids are made here so they are tested.
 */

export const TARGET_MS = 3000;

export const DIM_LABEL: Record<SpeedDim, string> = {
  all: "All requests",
  task: "Task",
  language: "Language",
  length: "Text length",
  client: "App",
  model: "Answering model",
  first_model: "First model tried",
};

/** Breakdowns offered for the daily series and the table on the Speed screen. */
export const SPEED_BREAKDOWNS: SpeedDim[] = ["task", "language", "length", "client", "model"];

const LENGTH_LABEL: Record<string, string> = {
  short: "Short (≤ 100 chars)",
  medium: "Medium (≤ 500)",
  long: "Long (≤ 1,500)",
  xlong: "Very long (> 1,500)",
};
const CLIENT_LABEL: Record<string, string> = {
  android: "Android app",
  ios: "iOS app",
  desktop: "Windows app",
  browser: "Browser (website + extension)",
  other: "Other (scripts, tools)",
  unknown: "Unknown",
};

/** Label of one breakdown key. Codes stay codes (tasks, languages, models): they are what staff search for. */
export function keyLabel(dim: SpeedDim, key: string): string {
  if (dim === "all") return "All requests";
  if (dim === "length") return LENGTH_LABEL[key] ?? key;
  if (dim === "client") return CLIENT_LABEL[key] ?? key;
  return key;
}

export interface SpeedParams {
  days: 7 | 28 | 90;
  by: SpeedDim;
  /** One key of `by` for the over-time charts; "*" = all requests. */
  key: string;
}

/** URL params → screen state. Unknown values fall back to the defaults (28 days, by task, all requests). */
export function speedParams(p: Record<string, string>): SpeedParams {
  const d = Number(p.days);
  const days = d === 7 || d === 90 ? d : 28;
  const by = (SPEED_BREAKDOWNS as string[]).includes(p.by ?? "") ? (p.by as SpeedDim) : "task";
  return { days, by, key: p.key || "*" };
}

/** a / b, null when b is 0 (nothing to divide: "no data", not 0 %). */
export function rate(a: number, b: number): number | null {
  return b > 0 ? a / b : null;
}

/** Shares of answered requests within 1 s, 3 s, 10 s. */
export function withinShares(s: SpeedStats): { le1: number | null; le3: number | null; le10: number | null } {
  return { le1: rate(s.within1s, s.answered), le3: rate(s.within3s, s.answered), le10: rate(s.within10s, s.answered) };
}

/** Requests that reached a person's wait (everything but refusals). */
export function waited(s: SpeedStats): number {
  return s.requests - s.refused;
}

/** Fields of later backend steps: present once any row has them. */
export function hasHedgeData(groups: readonly SpeedStats[]): boolean {
  return groups.some((g) => g.chainRequests > 0);
}
export function hasStreamData(groups: readonly SpeedStats[]): boolean {
  return groups.some((g) => g.streamKnown > 0 || g.chunked > 0 || g.firstChunks > 0);
}
export function hasAutoRetryData(groups: readonly SpeedStats[]): boolean {
  return groups.some((g) => g.autoRetries > 0);
}

export interface DayPoint {
  day: string;
  stats: SpeedGroup;
}

/** The daily rows of one key (dim "all" when key is "*"), oldest first. */
export function dailyFor(speed: Speed, key: string): DayPoint[] {
  const rows = key === "*" ? speed.daily.filter((d) => d.dim === "all") : speed.daily.filter((d) => d.dim === speed.by && d.key === key);
  return rows.map((d) => ({ day: d.day, stats: d })).sort((a, b) => a.day.localeCompare(b.day));
}

/** Keys of `by` in the daily series, busiest first (the server sends at most 8). */
export function dailyKeys(speed: Speed): string[] {
  const totals = new Map<string, number>();
  for (const d of speed.daily) if (d.dim === speed.by) totals.set(d.key, (totals.get(d.key) ?? 0) + d.requests);
  return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

export function groupsOf(speed: Speed, dim: SpeedDim): SpeedGroup[] {
  return speed.groups.filter((g) => g.dim === dim).sort((a, b) => b.requests - a.requests);
}

export function overall(speed: Speed): SpeedGroup | null {
  return speed.groups.find((g) => g.dim === "all") ?? null;
}

/** Monday first, as people read a week. `dow` from the server: 1 = Sunday … 7 = Saturday. */
export const WEEK_ROWS: { dow: number; label: string }[] = [
  { dow: 2, label: "Mon" },
  { dow: 3, label: "Tue" },
  { dow: 4, label: "Wed" },
  { dow: 5, label: "Thu" },
  { dow: 6, label: "Fri" },
  { dow: 7, label: "Sat" },
  { dow: 1, label: "Sun" },
];

/** Day-of-week × UTC hour grid of one measure; null = no requests then. */
export function weekGrid(speed: Speed, pick: (c: Speed["weekHour"][number]) => number | null): { label: string; sub: string; values: (number | null)[] }[] {
  return WEEK_ROWS.map(({ dow, label }) => {
    const values: (number | null)[] = Array.from({ length: 24 }, () => null);
    let requests = 0;
    for (const c of speed.weekHour) {
      if (c.dow !== dow || c.hour < 0 || c.hour > 23) continue;
      values[c.hour] = c.requests > 0 ? pick(c) : null;
      requests += c.requests;
    }
    return { label, sub: `${requests.toLocaleString("en")} requests`, values };
  });
}

/** Answering model × UTC hour grid of one measure, busiest models first. */
export function modelHourGrid(speed: Speed, pick: (s: SpeedStats) => number | null, minAnswered = 1): { label: string; sub: string; values: (number | null)[] }[] {
  const byModel = new Map<string, { provider: string | null; values: (number | null)[]; requests: number }>();
  for (const h of speed.hourly) {
    if (h.dim !== "model") continue;
    const m = byModel.get(h.key) ?? { provider: h.provider, values: Array.from({ length: 24 }, () => null), requests: 0 };
    if (h.hour >= 0 && h.hour < 24) m.values[h.hour] = h.answered >= minAnswered ? pick(h) : null;
    m.requests += h.requests;
    byModel.set(h.key, m);
  }
  return [...byModel.entries()]
    .sort((a, b) => b[1].requests - a[1].requests)
    .map(([model, m]) => ({ label: model, sub: `${m.provider ?? "unknown provider"} · ${m.requests.toLocaleString("en")} requests`, values: m.values }));
}

// ---------- after slow answers ----------

export const OUTCOMES: AnswerOutcome[] = ["fast", "slow", "very_slow", "failed", "abandoned"];
export const ACTIONS: NextAction[] = ["app_retry", "rerun", "other_task", "kept_using", "left"];

export function outcomeLabel(o: AnswerOutcome, t: AfterSlow["thresholds"]): string {
  const s = (ms: number) => `${ms / 1000} s`;
  switch (o) {
    case "fast":
      return `Fast (≤ ${s(t.slowMs)})`;
    case "slow":
      return `Slow (${s(t.slowMs)}–${s(t.verySlowMs)})`;
    case "very_slow":
      return `Very slow (> ${s(t.verySlowMs)})`;
    case "failed":
      return "Failed";
    case "abandoned":
      return "Gave up waiting (499)";
  }
}

export function actionLabel(a: NextAction, t: AfterSlow["thresholds"]): string {
  switch (a) {
    case "app_retry":
      return "App retried by itself";
    case "rerun":
      return `Ran the same text again (≤ ${t.retryWindowS} s)`;
    case "other_task":
      return `Another task (≤ ${t.retryWindowS} s)`;
    case "kept_using":
      return `Kept using Yigly (≤ ${Math.round(t.sessionGapS / 60)} min)`;
    case "left":
      return `Left (nothing for ${Math.round(t.sessionGapS / 60)} min)`;
  }
}

export interface OutcomeRow {
  outcome: AnswerOutcome;
  answers: number;
  /** Share of this outcome's answers followed by each action (0..1), null when there are none. */
  shares: Record<NextAction, number | null>;
  /** Same share minus the fast answers' share (percentage points as a fraction); null for the fast row or without data. */
  vsFast: Record<NextAction, number | null>;
}

/** One row per outcome for one breakdown key, with the comparison against fast answers. */
export function nextActionRows(next: AfterSlow["next"], dim: "all" | "task" | "client" = "all", key = "*"): OutcomeRow[] {
  const cell = new Map<string, number>();
  for (const r of next) if (r.dim === dim && r.key === key) cell.set(`${r.outcome}|${r.action}`, (cell.get(`${r.outcome}|${r.action}`) ?? 0) + r.answers);
  const rows = OUTCOMES.map((outcome) => {
    const answers = ACTIONS.reduce((s, a) => s + (cell.get(`${outcome}|${a}`) ?? 0), 0);
    const shares = Object.fromEntries(ACTIONS.map((a) => [a, rate(cell.get(`${outcome}|${a}`) ?? 0, answers)])) as Record<NextAction, number | null>;
    return { outcome, answers, shares };
  });
  const fast = rows[0]!.shares;
  return rows.map((r) => ({
    ...r,
    vsFast: Object.fromEntries(
      ACTIONS.map((a) => {
        const v = r.shares[a];
        const f = fast[a];
        return [a, r.outcome === "fast" || v === null || f === null ? null : v - f];
      }),
    ) as Record<NextAction, number | null>,
  }));
}

/** Keys of a breakdown in the next-action data, busiest first. */
export function nextKeys(next: AfterSlow["next"], dim: "task" | "client"): string[] {
  const totals = new Map<string, number>();
  for (const r of next) if (r.dim === dim) totals.set(r.key, (totals.get(r.key) ?? 0) + r.answers);
  return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

export const BUCKET_LABEL: Record<SlowShareBucket, string> = {
  none: "No slow or failed answers",
  some: "Some (≤ 20 %)",
  many: "Many (20–50 %)",
  most: "Most (> 50 %)",
};

/** Fewer than this many people in a bucket: the come-back share is shown but marked as too few. */
export const MIN_PEOPLE = 20;

/** Labels and values for a LineChart from daily points, skipping days where the measure is unknown. */
export function seriesOf(points: readonly DayPoint[], pick: (s: SpeedStats) => number | null, label: (day: string) => string): { labels: string[]; values: number[] } {
  const labels: string[] = [];
  const values: number[] = [];
  for (const p of points) {
    const v = pick(p.stats);
    if (v === null || !Number.isFinite(v)) continue;
    labels.push(label(p.day));
    values.push(v);
  }
  return { labels, values };
}
