/**
 * agg_speed and agg_after_slow rows → the dashboard's Speed and AfterSlow shapes
 * (modules/analytics-admin/contract.ts). Pure and unit-tested, like screens.ts; the router only
 * fetches rows. Counts and percentiles only: shares are computed by the dashboard.
 */
import type {
  AfterSlow,
  AnalyticsResponse,
  AnswerOutcome,
  NextAction,
  SlowShareBucket,
  Speed,
  SpeedDim,
  SpeedGroup,
  SpeedStats,
} from '../../modules/analytics-admin/contract';
import { meta, num, plain, str } from './screens';
import { RETURN_DAYS, RETRY_WINDOW_S, SESSION_GAP_S, SLOW_MS, VERY_SLOW_MS } from './sql/after-slow.sql';

type Row = Record<string, unknown>;

/** Busiest keys of the `by` breakdown kept in the daily series (the rest would be unreadable lines). */
export const DAILY_TOP_KEYS = 8;

export const SPEED_DIMS: readonly SpeedDim[] = ['all', 'task', 'language', 'length', 'client', 'model', 'first_model'];
const OUTCOMES: readonly AnswerOutcome[] = ['fast', 'slow', 'very_slow', 'failed', 'abandoned'];
const ACTIONS: readonly NextAction[] = ['app_retry', 'rerun', 'other_task', 'kept_using', 'left'];
const BUCKETS: readonly SlowShareBucket[] = ['none', 'some', 'many', 'most'];

const numOrNull = (v: unknown): number | null => {
  const p = plain(v);
  if (p === null) return null;
  const n = Number(p);
  return Number.isFinite(n) ? n : null;
};
const day = (v: unknown): string => String(plain(v) ?? '').slice(0, 10);

export function statsOf(r: Row): SpeedStats {
  return {
    requests: num(r.n),
    answered: num(r.answered),
    failed: num(r.failed),
    abandoned: num(r.abandoned),
    refused: num(r.refused),
    within1s: num(r.le_1s),
    within3s: num(r.le_3s),
    within10s: num(r.le_10s),
    p50Ms: numOrNull(r.p50_ms),
    p90Ms: numOrNull(r.p90_ms),
    p95Ms: numOrNull(r.p95_ms),
    p99Ms: numOrNull(r.p99_ms),
    waitP50Ms: numOrNull(r.wait_p50_ms),
    waitP90Ms: numOrNull(r.wait_p90_ms),
    waitP99Ms: numOrNull(r.wait_p99_ms),
    aiP50Ms: numOrNull(r.ai_p50_ms),
    aiP95Ms: numOrNull(r.ai_p95_ms),
    firstAttempts: num(r.first_n),
    firstAttemptP50Ms: numOrNull(r.first_p50_ms),
    firstAttemptP95Ms: numOrNull(r.first_p95_ms),
    chainRequests: num(r.chain_n),
    hedgeFired: num(r.hedge_fired),
    hedgeWon: num(r.hedge_won),
    fellBack: num(r.fell_back),
    chainFailed: num(r.chain_failed),
    rulesFallback: num(r.rules_fallback),
    cacheHits: num(r.cache_hits),
    autoRetries: num(r.auto_retries),
    streamKnown: num(r.stream_known),
    streamed: num(r.streamed),
    chunked: num(r.chunked),
    chunks: num(r.chunks),
    chunkCacheHits: num(r.chunk_hits),
    firstChunks: num(r.ttfc_n),
    firstChunkP50Ms: numOrNull(r.ttfc_p50_ms),
    firstChunkP95Ms: numOrNull(r.ttfc_p95_ms),
  };
}

function groupOf(r: Row): SpeedGroup | null {
  const dim = str(r.dim) as SpeedDim | null;
  if (!dim || !SPEED_DIMS.includes(dim)) return null;
  return { dim, key: str(r.val) ?? 'unknown', provider: str(r.val2), ...statsOf(r) };
}

const byRequests = <T extends { requests: number }>(a: T, b: T) => b.requests - a.requests;

/** Speed screen. `by` picks the breakdown of the daily series (besides "all"). */
export function speedFrom(rows: readonly Row[], days: number, by: SpeedDim, now: Date): AnalyticsResponse<Speed> {
  const m = meta(rows, now, 'agg_speed', days);
  const to = (m.computedAt ?? now.toISOString()).slice(0, 10);
  const since = new Date(Date.parse(`${to}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const inWindow = (r: Row) => num(r.window_days) === days;
  const kind = (k: string) => rows.filter((r) => str(r.kind) === k);

  // Daily: "all" and the busiest DAILY_TOP_KEYS keys of `by` (ranked by requests over the window).
  const daily = kind('daily')
    .filter((r) => day(r.day) >= since)
    .map((r) => {
      const g = groupOf(r);
      return g && { ...g, day: day(r.day) };
    })
    .filter((g): g is SpeedGroup & { day: string } => g !== null && (g.dim === 'all' || g.dim === by));
  const totals = new Map<string, number>();
  for (const g of daily) if (g.dim === by && by !== 'all') totals.set(g.key, (totals.get(g.key) ?? 0) + g.requests);
  const top = new Set([...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, DAILY_TOP_KEYS).map(([k]) => k));

  return {
    meta: m,
    data: {
      by,
      daily: daily.filter((g) => g.dim === 'all' || top.has(g.key)).sort((a, b) => a.day.localeCompare(b.day) || byRequests(a, b)),
      groups: kind('window')
        .filter(inWindow)
        .map(groupOf)
        .filter((g): g is SpeedGroup => g !== null)
        .sort(byRequests),
      hourly: kind('hour')
        .filter(inWindow)
        .map((r) => {
          const g = groupOf(r);
          return g && { ...g, hour: num(r.hour) };
        })
        .filter((g): g is SpeedGroup & { hour: number } => g !== null && g.hour >= 0 && g.hour < 24)
        .sort((a, b) => a.hour - b.hour || byRequests(a, b)),
      weekHour: kind('dow_hour')
        .filter(inWindow)
        .map((r) => ({
          dow: num(r.dow),
          hour: num(r.hour),
          requests: num(r.n),
          p50Ms: numOrNull(r.p50_ms),
          p95Ms: numOrNull(r.p95_ms),
          abandoned: num(r.abandoned),
        }))
        .filter((c) => c.dow >= 1 && c.dow <= 7 && c.hour >= 0 && c.hour < 24)
        .sort((a, b) => a.dow - b.dow || a.hour - b.hour),
    },
  };
}

/** After-slow screen. */
export function afterSlowFrom(rows: readonly Row[], days: number, now: Date): AnalyticsResponse<AfterSlow> {
  const m = meta(rows, now, 'agg_after_slow', days);
  const inWindow = (r: Row) => num(r.window_days) === days;
  const next: AfterSlow['next'] = [];
  for (const r of rows) {
    if (str(r.kind) !== 'next' || !inWindow(r)) continue;
    const dim = str(r.dim);
    const outcome = str(r.outcome) as AnswerOutcome;
    const action = str(r.next_action) as NextAction;
    if ((dim !== 'all' && dim !== 'task' && dim !== 'client') || !OUTCOMES.includes(outcome) || !ACTIONS.includes(action)) continue;
    next.push({ dim, key: str(r.val) ?? 'unknown', outcome, action, answers: num(r.n), users: num(r.users) });
  }
  const comeBack: AfterSlow['comeBack'] = [];
  for (const r of rows) {
    if (str(r.kind) !== 'come_back' || !inWindow(r)) continue;
    const bucket = str(r.bucket) as SlowShareBucket;
    if (!BUCKETS.includes(bucket)) continue;
    comeBack.push({ bucket, users: num(r.users), returned: num(r.returned), answers: num(r.n) });
  }
  comeBack.sort((a, b) => BUCKETS.indexOf(a.bucket) - BUCKETS.indexOf(b.bucket));
  return {
    meta: m,
    data: {
      thresholds: { slowMs: SLOW_MS, verySlowMs: VERY_SLOW_MS, retryWindowS: RETRY_WINDOW_S, sessionGapS: SESSION_GAP_S, returnDays: RETURN_DAYS },
      next: next.sort((a, b) => b.answers - a.answers),
      comeBack,
    },
  };
}
