/**
 * Product analytics: collects events in memory and writes them in batches to the
 * configured sink (BigQuery, or nowhere when ANALYTICS_SINK=none — the default).
 *
 * Never blocks or fails a user request: `track()` only queues; writing happens in the
 * background every few seconds, and a failed write is logged and dropped.
 *
 * Privacy: events never contain checked text. If a user has turned analytics consent off,
 * is under 18, or has no profile yet (`consent: false` from user-context), their events are
 * stored without user id, age group or country, and without the ids that would link them
 * back to a person: anon_id, session_id, device model, OS version, request id, and the region
 * and city of their IP address. The IP address itself is never in analytics (only in `safety`).
 */
import { randomUUID } from 'crypto';
import { env } from '../config/env';
import logger from '../utils/logger';
import type { EventName, Platform } from './event-names';

export interface EventRow {
  event_id: string;
  event: EventName;
  ts: string;
  received_at: string;
  source: 'client' | 'server';
  user_id: string | null;
  anon_id: string | null;
  session_id: string | null;
  platform: Platform | null;
  app_version: string | null;
  os_version: string | null;
  device_model: string | null;
  locale: string | null;
  screen: string | null;
  role: string | null;
  tier: string | null;
  group_id: string | null;
  age_group: string | null;
  country: string | null;
  request_id: string | null;
  props: Record<string, unknown> | null;
  ip_country: string | null;
  /** Region and city of the IP: null when consent is off (like the other linkable fields). */
  ip_region: string | null;
  ip_city: string | null;
  client_tz: string | null;
  server_region: string | null;
  user_agent_family: string | null;
}

export type TrackInput = Partial<Omit<EventRow, 'event_id' | 'received_at' | 'event' | 'source'>> & {
  event: EventName;
  source?: 'client' | 'server';
  event_id?: string;
  /** false = store the event unlinkable (see the note at the top). Not stored itself. */
  consent?: boolean;
};

/** One row of the BigQuery `feedback` table (see FeedbackDoc for the meaning of each field). */
export interface FeedbackRow {
  feedback_id: string;
  ts: string;
  user_id: string | null;
  anon_id: string | null;
  platform: string;
  app_version: string | null;
  screen: string | null;
  role: string | null;
  tier: string | null;
  feature: string;
  request_id: string | null;
  rating: string | null;
  issues: string[];
  comment: string | null;
  input_text: string | null;
  output_text: string | null;
  suggestion_original: string | null;
  suggestion_replacement: string | null;
  suggestion_type: string | null;
  expected_text: string | null;
  /** JSON array of {original, replacement, type, status}. */
  suggestions: string | null;
  document_id: string | null;
  document_title: string | null;
  model: string | null;
  provider: string | null;
  meta_source: 'server' | 'client';
  language: string | null;
  source_language: string | null;
  target_language: string | null;
  tone: string | null;
  voice: string | null;
}

/**
 * One row of the BigQuery `check_results` table: the rules and the AI on the same grammar check
 * (docs/analytics/ANALYTICS-PLAN.md §4.1). Counts, rule ids and error types only, never text.
 * `user_id` and `request_id` follow the analytics consent rule (null without consent).
 */
export interface CheckResultRow {
  row_id: string;
  ts: string;
  request_id: string | null;
  user_id: string | null;
  role: string | null;
  tier: string | null;
  platform: string | null;
  /** grammar | grammar_v2 | try_grammar */
  endpoint: string;
  language: string;
  /** Which rules ran: 'bo:<TIBETAN_RULES_VERSION>', 'en:harper', or both joined by '+'. */
  engine_version: string;
  ranged: boolean;
  rules_count: number;
  rules_fix_count: number;
  rules_flag_count: number;
  ai_count: number;
  both_count: number;
  differ_count: number;
  rules_only_count: number;
  ai_only_count: number;
  /** Fixes in the answer the user got (the model's plus the Tibetan rule repairs). */
  final_count: number;
  /** JSON array of {source, kind, rule_id, error_type, outcome}. */
  per_rule: string;
  latency_rules_ms: number;
  latency_ai_ms: number;
  ai_cached: boolean;
  model: string | null;
  provider: string | null;
}

export interface AnalyticsSink {
  write(rows: EventRow[]): Promise<void>;
  writeFeedback?(rows: FeedbackRow[]): Promise<void>;
  writeCheckResults?(rows: CheckResultRow[]): Promise<void>;
  ensureTable?(): Promise<void>;
  /** Account deletion: remove every row with this user id. */
  eraseUser?(uid: string): Promise<void>;
  /** Retention: null the text of old feedback rows. */
  stripOldFeedbackText?(): Promise<void>;
}

const FLUSH_INTERVAL_MS = 5_000;
const MAX_BATCH = 500;
/** Drop the oldest events past this, so a long sink outage cannot exhaust memory. */
const MAX_QUEUE = 10_000;

let sink: AnalyticsSink | null | undefined; // undefined = not resolved yet
let queue: EventRow[] = [];
let checkQueue: CheckResultRow[] = [];
let timer: NodeJS.Timeout | null = null;
let flushing: Promise<void> | null = null;

function resolveSink(): AnalyticsSink | null {
  if (sink !== undefined) return sink;
  if (env.ANALYTICS_SINK === 'bigquery') {
    // Lazy require keeps the BigQuery client out of tests and of deployments that don't use it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { BigQuerySink } = require('./bigquery.sink') as typeof import('./bigquery.sink');
    sink = new BigQuerySink();
  } else {
    sink = null;
  }
  return sink;
}

function toRow(input: TrackInput): EventRow {
  const now = new Date().toISOString();
  const linkable = input.consent !== false;
  return {
    event_id: input.event_id ?? randomUUID(),
    event: input.event,
    ts: input.ts ?? now,
    received_at: now,
    source: input.source ?? 'server',
    user_id: linkable ? (input.user_id ?? null) : null,
    anon_id: linkable ? (input.anon_id ?? null) : null,
    session_id: linkable ? (input.session_id ?? null) : null,
    platform: input.platform ?? (input.source === 'client' ? null : 'server'),
    app_version: input.app_version ?? null,
    os_version: linkable ? (input.os_version ?? null) : null,
    device_model: linkable ? (input.device_model ?? null) : null,
    locale: input.locale ?? null,
    screen: input.screen ?? null,
    role: input.role ?? null,
    tier: input.tier ?? null,
    group_id: input.group_id ?? null,
    age_group: linkable ? (input.age_group ?? null) : null,
    country: linkable ? (input.country ?? null) : null,
    request_id: linkable ? (input.request_id ?? null) : null,
    props: input.props ?? null,
    ip_country: input.ip_country ?? null,
    ip_region: linkable ? (input.ip_region ?? null) : null,
    ip_city: linkable ? (input.ip_city ?? null) : null,
    client_tz: input.client_tz ?? null,
    server_region: input.server_region ?? null,
    user_agent_family: input.user_agent_family ?? null,
  };
}

/** Check results are dropped (logged) on failure without failing the events batch. */
async function writeChecks(target: AnalyticsSink, rows: CheckResultRow[]): Promise<void> {
  if (!rows.length || !target.writeCheckResults) return;
  try {
    await target.writeCheckResults(rows);
  } catch (err) {
    const e = err as Error & { errors?: unknown[] };
    logger.error('Check results write failed; rows dropped', {
      count: rows.length,
      err: e.message,
      firstError: JSON.stringify(e.errors?.[0] ?? null).slice(0, 300),
    });
  }
}

function schedule(): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void analytics.flush();
  }, FLUSH_INTERVAL_MS);
  timer.unref();
}

export const analytics = {
  enabled(): boolean {
    return resolveSink() !== null;
  },

  /** Queue an event. Cheap and synchronous; safe to call anywhere. */
  track(input: TrackInput): void {
    if (!resolveSink()) return;
    queue.push(toRow(input));
    if (queue.length > MAX_QUEUE) queue = queue.slice(queue.length - MAX_QUEUE);
    if (queue.length >= MAX_BATCH) void analytics.flush();
    else schedule();
  },

  /** Write everything queued now. Called on a timer, when the batch is full, and on shutdown. */
  async flush(): Promise<void> {
    const target = resolveSink();
    if (!target || (queue.length === 0 && checkQueue.length === 0)) return;
    if (flushing) return flushing;

    const batch = queue.splice(0, MAX_BATCH);
    const checks = checkQueue.splice(0, MAX_BATCH);
    flushing = Promise.all([
      writeChecks(target, checks),
      batch.length ? target.write(batch) : Promise.resolve(),
    ])
      .then(() => undefined)
      .catch((err: Error & { errors?: unknown[] }) => {
        logger.error('Analytics write failed; events dropped', {
          count: batch.length,
          err: err.message,
          firstError: JSON.stringify(err.errors?.[0] ?? null).slice(0, 300),
        });
      })
      .finally(() => {
        flushing = null;
        if (queue.length > 0 || checkQueue.length > 0) schedule();
      });
    return flushing;
  },

  /** Queue one rules-vs-AI row (check_results). Cheap and synchronous, like track(). */
  trackCheckResult(row: CheckResultRow): void {
    if (!resolveSink()) return;
    checkQueue.push(row);
    if (checkQueue.length > MAX_QUEUE) checkQueue = checkQueue.slice(checkQueue.length - MAX_QUEUE);
    if (checkQueue.length >= MAX_BATCH) void analytics.flush();
    else schedule();
  },

  /**
   * Writes one feedback row to BigQuery straight away (feedback is rare and worth not
   * losing to a queue). Never throws: Firestore holds the record of truth.
   */
  async writeFeedback(row: FeedbackRow): Promise<void> {
    const target = resolveSink();
    if (!target?.writeFeedback) return;
    try {
      await target.writeFeedback([row]);
    } catch (err) {
      const e = err as Error & { errors?: unknown[] };
      logger.error('Feedback write to BigQuery failed', {
        feedbackId: row.feedback_id,
        err: e.message,
        firstError: JSON.stringify(e.errors?.[0] ?? null).slice(0, 300),
      });
    }
  },

  /**
   * Account deletion: removes this user's rows from the sink. Events still queued here are
   * dropped first. Throws when the sink refuses (the caller retries later); does nothing
   * when there is no sink.
   */
  async eraseUser(uid: string): Promise<void> {
    queue = queue.filter((r) => r.user_id !== uid);
    checkQueue = checkQueue.filter((r) => r.user_id !== uid);
    await resolveSink()?.eraseUser?.(uid);
  },

  /** Retention: nulls the text of feedback rows past their retention. No-op without a sink. */
  async stripOldFeedbackText(): Promise<void> {
    await resolveSink()?.stripOldFeedbackText?.();
  },

  /** Writes one test event straight away and reports what happened (admin health check). */
  async selfTest(): Promise<{ sink: string; ok: boolean; error?: string; eventId?: string }> {
    const target = resolveSink();
    if (!target) return { sink: 'none', ok: false, error: 'ANALYTICS_SINK is not "bigquery".' };
    const row = toRow({ event: 'analytics_selftest', props: { note: 'admin health check' } });
    try {
      await target.ensureTable?.();
      await target.write([row]);
      return { sink: env.ANALYTICS_SINK, ok: true, eventId: row.event_id };
    } catch (err) {
      const e = err as Error & { errors?: unknown[] };
      return {
        sink: env.ANALYTICS_SINK,
        ok: false,
        error: `${e.message}${e.errors ? ` ${JSON.stringify(e.errors[0]).slice(0, 300)}` : ''}`,
      };
    }
  },

  /** Test hooks. */
  _setSinkForTests(s: AnalyticsSink | null): void {
    sink = s;
    queue = [];
    checkQueue = [];
    if (timer) clearTimeout(timer);
    timer = null;
    flushing = null;
  },
  _queueLengthForTests(): number {
    return queue.length;
  },
};
