/**
 * Product analytics: collects events in memory and writes them in batches to the
 * configured sink (BigQuery, or nowhere when ANALYTICS_SINK=none — the default).
 *
 * Never blocks or fails a user request: `track()` only queues; writing happens in the
 * background every few seconds, and a failed write is logged and dropped.
 *
 * Privacy: events never contain checked text. If a user has turned analytics consent off
 * (or is under 18 and has not turned it on) their events are stored without user id,
 * age group or country.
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
}

export type TrackInput = Partial<Omit<EventRow, 'event_id' | 'received_at' | 'event' | 'source'>> & {
  event: EventName;
  source?: 'client' | 'server';
  event_id?: string;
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

export interface AnalyticsSink {
  write(rows: EventRow[]): Promise<void>;
  writeFeedback?(rows: FeedbackRow[]): Promise<void>;
  ensureTable?(): Promise<void>;
}

const FLUSH_INTERVAL_MS = 5_000;
const MAX_BATCH = 500;
/** Drop the oldest events past this, so a long sink outage cannot exhaust memory. */
const MAX_QUEUE = 10_000;

let sink: AnalyticsSink | null | undefined; // undefined = not resolved yet
let queue: EventRow[] = [];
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
  return {
    event_id: input.event_id ?? randomUUID(),
    event: input.event,
    ts: input.ts ?? now,
    received_at: now,
    source: input.source ?? 'server',
    user_id: input.user_id ?? null,
    anon_id: input.anon_id ?? null,
    session_id: input.session_id ?? null,
    platform: input.platform ?? (input.source === 'client' ? null : 'server'),
    app_version: input.app_version ?? null,
    os_version: input.os_version ?? null,
    device_model: input.device_model ?? null,
    locale: input.locale ?? null,
    screen: input.screen ?? null,
    role: input.role ?? null,
    tier: input.tier ?? null,
    group_id: input.group_id ?? null,
    age_group: input.age_group ?? null,
    country: input.country ?? null,
    request_id: input.request_id ?? null,
    props: input.props ?? null,
  };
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
    if (!target || queue.length === 0) return;
    if (flushing) return flushing;

    const batch = queue.splice(0, MAX_BATCH);
    flushing = target
      .write(batch)
      .catch((err: Error & { errors?: unknown[] }) => {
        logger.error('Analytics write failed; events dropped', {
          count: batch.length,
          err: err.message,
          firstError: JSON.stringify(err.errors?.[0] ?? null).slice(0, 300),
        });
      })
      .finally(() => {
        flushing = null;
        if (queue.length > 0) schedule();
      });
    return flushing;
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
    if (timer) clearTimeout(timer);
    timer = null;
    flushing = null;
  },
  _queueLengthForTests(): number {
    return queue.length;
  },
};
