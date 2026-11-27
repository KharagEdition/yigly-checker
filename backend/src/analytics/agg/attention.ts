/**
 * Overview KPIs and the attention list (plan §6; idea from Kuration's pulse signals): the few
 * numbers that moved most, each against a stated baseline, with one sentence saying why it is
 * listed. Pure, unit-tested; daily values come from sql/kpis-daily.sql.ts.
 */
import type { AttentionItem, Kpi, KpiUnit } from '../../modules/analytics-admin/contract';
import { changePct, mean, round, stdDev } from './stats';

/** Daily metrics the job computes (agg_kpis_daily.metric). */
export const METRICS = [
  'active_users',
  'signups',
  'checks',
  'words',
  'suggestions_shown',
  'suggestions_accepted',
  'client_errors',
  'ai_failures',
  'bad_feedback',
  'p95_latency_ms',
] as const;
export type Metric = (typeof METRICS)[number];

export interface KpiDay {
  day: string; // YYYY-MM-DD
  metric: Metric;
  value: number;
}

interface MetricInfo {
  label: string;
  unit: KpiUnit;
  higherIsWorse: boolean;
  /** How a window combines days: 'sum' for counts, 'mean' for per-day levels (users, latency). */
  combine: 'sum' | 'mean';
  /** Below this on both sides a change is noise and never listed. */
  minVolume: number;
  screen: AttentionItem['screen'];
}

export const METRIC_INFO: Record<Metric, MetricInfo> = {
  active_users: { label: 'Active users (per day)', unit: 'count', higherIsWorse: false, combine: 'mean', minVolume: 10, screen: 'usage' },
  signups: { label: 'Sign-ups', unit: 'count', higherIsWorse: false, combine: 'sum', minVolume: 5, screen: 'funnel' },
  checks: { label: 'Checks', unit: 'count', higherIsWorse: false, combine: 'sum', minVolume: 20, screen: 'usage' },
  words: { label: 'Words checked', unit: 'words', higherIsWorse: false, combine: 'sum', minVolume: 500, screen: 'usage' },
  suggestions_shown: { label: 'Suggestions shown', unit: 'count', higherIsWorse: false, combine: 'sum', minVolume: 50, screen: 'rules' },
  suggestions_accepted: { label: 'Suggestions accepted', unit: 'count', higherIsWorse: false, combine: 'sum', minVolume: 20, screen: 'rules' },
  client_errors: { label: 'Errors shown to users', unit: 'count', higherIsWorse: true, combine: 'sum', minVolume: 5, screen: 'errors' },
  ai_failures: { label: 'AI failures', unit: 'count', higherIsWorse: true, combine: 'sum', minVolume: 5, screen: 'errors' },
  bad_feedback: { label: 'Thumbs-down', unit: 'count', higherIsWorse: true, combine: 'sum', minVolume: 3, screen: 'rules' },
  p95_latency_ms: { label: 'p95 latency', unit: 'ms', higherIsWorse: true, combine: 'mean', minVolume: 1, screen: 'where' },
};

/** The KPIs on the Overview, in order. accept_rate is derived from two metrics. */
const KPI_IDS: Array<{ id: string; metric: Metric | 'accept_rate' }> = [
  { id: 'active_users', metric: 'active_users' },
  { id: 'new_signups', metric: 'signups' },
  { id: 'checks', metric: 'checks' },
  { id: 'accept_rate', metric: 'accept_rate' },
  { id: 'words', metric: 'words' },
  { id: 'client_errors', metric: 'client_errors' },
  { id: 'ai_failures', metric: 'ai_failures' },
  { id: 'bad_feedback', metric: 'bad_feedback' },
  { id: 'p95_latency_ms', metric: 'p95_latency_ms' },
];

export const MAX_ATTENTION_ITEMS = 6;

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Value per day for one metric over [from, to], missing days = 0, plus whether any day had a row. */
function series(rows: readonly KpiDay[], metric: Metric, from: string, to: string): { points: Array<{ day: string; value: number }>; any: boolean } {
  const byDay = new Map(rows.filter((r) => r.metric === metric).map((r) => [r.day, r.value]));
  const points: Array<{ day: string; value: number }> = [];
  let any = false;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (byDay.has(d)) any = true;
    points.push({ day: d, value: byDay.get(d) ?? 0 });
  }
  return { points, any };
}

function combine(info: MetricInfo, values: number[]): number {
  return info.combine === 'sum' ? values.reduce((a, b) => a + b, 0) : round(mean(values), 2);
}

/**
 * Overview KPIs for the `days` ending with `lastDay` (the last complete UTC day the job saw),
 * against the `days` before. `baseline` is null when the earlier window has no data at all.
 */
export function buildKpis(rows: readonly KpiDay[], lastDay: string, days: number): Kpi[] {
  const from = addDays(lastDay, -(days - 1));
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  const baselineLabel = `previous ${days} days`;

  return KPI_IDS.map(({ id, metric }) => {
    if (metric === 'accept_rate') {
      const shown = series(rows, 'suggestions_shown', from, lastDay);
      const accepted = series(rows, 'suggestions_accepted', from, lastDay);
      const prevShown = series(rows, 'suggestions_shown', prevFrom, prevTo);
      const prevAccepted = series(rows, 'suggestions_accepted', prevFrom, prevTo);
      const rate = (a: number[], s: number[]) => {
        const total = s.reduce((x, y) => x + y, 0);
        return total > 0 ? round(a.reduce((x, y) => x + y, 0) / total, 4) : 0;
      };
      return {
        id,
        label: 'Suggestion accept rate',
        unit: 'rate' as const,
        value: rate(accepted.points.map((p) => p.value), shown.points.map((p) => p.value)),
        baseline: prevShown.any ? rate(prevAccepted.points.map((p) => p.value), prevShown.points.map((p) => p.value)) : null,
        baselineLabel,
        daily: shown.points.map((p, i) => ({ day: p.day, value: p.value > 0 ? round(accepted.points[i].value / p.value, 4) : 0 })),
      };
    }
    const info = METRIC_INFO[metric];
    const cur = series(rows, metric, from, lastDay);
    const prev = series(rows, metric, prevFrom, prevTo);
    return {
      id,
      label: info.label,
      unit: info.unit,
      value: combine(info, cur.points.map((p) => p.value)),
      baseline: prev.any ? combine(info, prev.points.map((p) => p.value)) : null,
      baselineLabel,
      daily: cur.points,
      ...(info.higherIsWorse ? { higherIsWorse: true } : {}),
    };
  });
}

function severity(z: number | null, change: number | null): AttentionItem['severity'] {
  const c = Math.abs(change ?? 0);
  const a = Math.abs(z ?? 0);
  if (a >= 3 || c >= 100) return 'critical';
  if (a >= 2 || c >= 50) return 'warn';
  return 'info';
}

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

interface Candidate {
  item: AttentionItem;
  z: number | null;
  change: number | null;
}

/** `today` = the day the job runs (UTC); yesterday is the last complete day. */
export function buildAttention(rows: readonly KpiDay[], today: string): AttentionItem[] {
  const yesterday = addDays(today, -1);
  const out: Candidate[] = [];

  for (const metric of METRICS) {
    const info = METRIC_INFO[metric];
    const s = series(rows, metric, addDays(yesterday, -34), yesterday).points.map((p) => p.value);

    // Day: yesterday vs the 7 days before.
    const prior7 = s.slice(-8, -1);
    const sd = stdDev(prior7);
    const current = s[s.length - 1];
    const base = mean(prior7);
    consider(out, metric, info, 'day', current, base, sd > 0 ? round((current - base) / sd, 2) : null, yesterday);

    // Week: the last 7 days vs each of the 4 weeks before.
    const weeks = [0, 1, 2, 3, 4].map((w) => combine(info, s.slice(s.length - 7 * (w + 1), s.length - 7 * w)));
    const [thisWeek, ...before] = weeks;
    const wMean = mean(before);
    const wSd = stdDev(before);
    consider(out, metric, info, 'week', thisWeek, wMean, wSd > 0 ? round((thisWeek - wMean) / wSd, 2) : null, addDays(yesterday, -6));
  }

  const rank = { critical: 2, warn: 1, info: 0 } as const;
  return out
    .sort(
      (a, b) =>
        rank[b.item.severity] - rank[a.item.severity] ||
        Math.abs(b.z ?? 0) - Math.abs(a.z ?? 0) ||
        Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0),
    )
    .slice(0, MAX_ATTENTION_ITEMS)
    .map((c) => c.item);
}

function consider(
  out: Candidate[],
  metric: Metric,
  info: MetricInfo,
  window: 'day' | 'week',
  currentRaw: number,
  baselineRaw: number,
  z: number | null,
  since: string,
): void {
  if (currentRaw < info.minVolume && baselineRaw < info.minVolume) return;
  if (currentRaw === baselineRaw) return;
  const change = changePct(currentRaw, baselineRaw);
  const sev = severity(z, change);
  if (sev === 'info') return;
  const up = currentRaw > baselineRaw;
  const current = round(currentRaw, 2);
  const baseline = round(baselineRaw, 2);
  const unit = info.unit === 'ms' ? ' ms' : '';
  const pctText = change === null ? 'new' : `${up ? 'up' : 'down'} ${Math.abs(change)}%`;
  out.push({
    z,
    change,
    item: {
      id: `${metric}-${window}`,
      severity: sev,
      title: `${info.label} ${pctText}${(up === info.higherIsWorse) ? '' : ' (good)'}`,
      why:
        window === 'day'
          ? `${fmt(current)}${unit} yesterday vs ${fmt(baseline)}${unit}/day the week before`
          : `${fmt(current)}${unit} in the last 7 days vs ${fmt(baseline)}${unit}/week over the 4 weeks before`,
      screen: info.screen,
      since,
    },
  });
}
