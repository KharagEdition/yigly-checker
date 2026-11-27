/**
 * Safety layer (plan §4.2, owner decisions D2/D4): one row per API call and per sign-in, for
 * everyone regardless of analytics consent, with the raw IP. Written to the locked-down `safety`
 * BigQuery dataset when SAFETY_SINK=bigquery; with 'none' (default) nothing is kept.
 *
 * Works like analytics.service: `record()` only queues; batches are written in the background
 * and a failed write is logged and dropped. It never blocks or fails a user request.
 */
import { env } from '../config/env';
import logger from '../utils/logger';
import type { Platform } from '../analytics/event-names';
import { textCrypto } from './text-crypto';

export interface DecryptedText {
  request_id: string;
  ts: string;
  uid: string | null;
  feature: string;
  language: string | null;
  research_ok: boolean;
  under_18: boolean | null;
  input: string | null;
  output: string | null;
  rules: string | null;
  ai: string | null;
}

/** Decrypts every text column of a `safety.texts` row (see text-crypto for the binding to the row). */
export function decryptTextRow(row: SafetyTextRow): DecryptedText {
  const d = (col: 'input_enc' | 'output_enc' | 'rules_enc' | 'ai_enc') =>
    textCrypto.decrypt(row[col], row.key_version, row.request_id, col);
  return {
    request_id: row.request_id,
    ts: row.ts,
    uid: row.uid,
    feature: row.feature,
    language: row.language,
    research_ok: row.research_ok,
    under_18: row.under_18,
    input: d('input_enc'),
    output: d('output_enc'),
    rules: d('rules_enc'),
    ai: d('ai_enc'),
  };
}

export type SafetyTable = 'requests' | 'signins' | 'texts';

interface GeoColumns {
  ip: string | null;
  ip_hash: string | null;
  ip_country: string | null;
  ip_region: string | null;
  ip_city: string | null;
  asn: number | null;
  asn_org: string | null;
  is_datacenter: boolean | null;
  user_agent: string | null;
  platform: Platform | null;
  app_version: string | null;
  client_tz: string | null;
}

export interface SafetyRequestRow extends GeoColumns {
  request_id: string;
  ts: string;
  uid: string | null;
  anon_id: string | null;
  server_region: string | null;
  method: string;
  endpoint: string;
  status: number;
  latency_ms: number;
  words_charged: number | null;
  text_chars: number | null;
  text_hash: string | null;
  language: string | null;
  model: string | null;
  provider: string | null;
  fallback: string | null;
  consent_analytics: boolean;
  consent_research: boolean;
  age_group: string | null;
}

export interface SafetySigninRow extends GeoColumns {
  signin_id: string;
  ts: string;
  uid: string;
  kind: 'signup' | 'login';
  provider: string | null;
  request_id: string | null;
}

/**
 * One AI request with the user's text (plan §4.2). The *_enc columns are AES-256-GCM ciphertext
 * (safety/text-crypto.ts); BigQuery never sees the text.
 */
export interface SafetyTextRow {
  request_id: string;
  ts: string;
  uid: string | null;
  feature: string;
  language: string | null;
  /** The request body as JSON (the text and the options sent with it). */
  input_enc: string | null;
  /** The answer as JSON (or the generated text for streamed content). */
  output_enc: string | null;
  /** Rule fixes and AI fixes with spans: filled by the rules-vs-AI capture (plan step 4). */
  rules_enc: string | null;
  ai_enc: string | null;
  key_version: string;
  /** Adult with research consent at the time: only these rows may be used for research (D4.3). */
  research_ok: boolean;
  /** Under-18 at the time (null = age unknown): kept for safety only, never research (D4.4). */
  under_18: boolean | null;
}

interface RowByTable {
  requests: SafetyRequestRow;
  signins: SafetySigninRow;
  texts: SafetyTextRow;
}

export interface SafetySink {
  write(table: SafetyTable, rows: Array<RowByTable[SafetyTable]>): Promise<void>;
  eraseUser(uid: string): Promise<void>;
  /** The stored text row of one request, still encrypted (null if none). */
  readText?(requestId: string): Promise<SafetyTextRow | null>;
}

const FLUSH_INTERVAL_MS = 5_000;
const MAX_BATCH = 500;
/** Per table. Past this the oldest rows are dropped, so a long outage or a flood cannot exhaust memory. */
const MAX_QUEUE = 10_000;
/**
 * Byte limits, which matter for `texts` (a row can be ~200 KB of ciphertext): BigQuery refuses a
 * streaming insert over 10 MB (the whole batch would be lost), and an outage must not let the
 * queue grow to gigabytes. Sizes are estimated from the row's string lengths.
 */
export const MAX_BATCH_BYTES = 5_000_000;
export const MAX_QUEUE_BYTES = 50_000_000;

function rowBytes(row: object): number {
  let n = 64;
  for (const v of Object.values(row)) n += typeof v === 'string' ? v.length : 8;
  return n;
}

function queueBytes(queue: object[]): number {
  return queue.reduce<number>((sum, r) => sum + rowBytes(r), 0);
}

/** How many rows from the head of the queue fit in one insert (at least one). */
function batchSize(queue: object[]): number {
  let bytes = 0;
  let n = 0;
  while (n < queue.length && n < MAX_BATCH) {
    bytes += rowBytes(queue[n]);
    if (n > 0 && bytes > MAX_BATCH_BYTES) break;
    n++;
  }
  return n;
}

let sink: SafetySink | null | undefined;
const queues: { [T in SafetyTable]: Array<RowByTable[T]> } = { requests: [], signins: [], texts: [] };
let timer: NodeJS.Timeout | null = null;
const flushing = new Map<SafetyTable, Promise<void>>();
const bytes: Record<SafetyTable, number> = { requests: 0, signins: 0, texts: 0 };

function resolveSink(): SafetySink | null {
  if (sink !== undefined) return sink;
  if (env.SAFETY_SINK === 'bigquery') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { SafetyBigQuerySink } = require('./safety.sink') as typeof import('./safety.sink');
    sink = new SafetyBigQuerySink();
  } else {
    sink = null;
  }
  return sink;
}

function schedule(): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void safety.flush();
  }, FLUSH_INTERVAL_MS);
  timer.unref();
}

function flushTable(target: SafetySink, table: SafetyTable): Promise<void> {
  const running = flushing.get(table);
  if (running) return running;
  const queue = queues[table] as Array<RowByTable[SafetyTable]>;
  if (queue.length === 0) return Promise.resolve();
  const batch = queue.splice(0, batchSize(queue));
  bytes[table] = Math.max(0, bytes[table] - queueBytes(batch));
  const p = target
    .write(table, batch)
    .catch((err: Error & { errors?: unknown[] }) => {
      logger.error('Safety write failed; rows dropped', {
        table,
        count: batch.length,
        err: err.message,
        firstError: JSON.stringify(err.errors?.[0] ?? null).slice(0, 300),
      });
    })
    .finally(() => {
      flushing.delete(table);
      if (queues[table].length > 0) schedule();
    });
  flushing.set(table, p);
  return p;
}

export const safety = {
  enabled(): boolean {
    return resolveSink() !== null;
  },

  /** Queue a row. Cheap and synchronous; safe to call anywhere. */
  record<T extends SafetyTable>(table: T, row: RowByTable[T]): void {
    if (!resolveSink()) return;
    const queue = queues[table] as Array<RowByTable[T]>;
    queue.push(row);
    bytes[table] += rowBytes(row);
    while (queue.length > 1 && (queue.length > MAX_QUEUE || bytes[table] > MAX_QUEUE_BYTES)) {
      bytes[table] -= rowBytes(queue.shift()!);
    }
    if (queue.length >= MAX_BATCH || bytes[table] >= MAX_BATCH_BYTES) void flushTable(resolveSink()!, table);
    else schedule();
  },

  async flush(): Promise<void> {
    const target = resolveSink();
    if (!target) return;
    await Promise.all((Object.keys(queues) as SafetyTable[]).map((t) => flushTable(target, t)));
  },

  /**
   * Account deletion: drops this user's queued rows, then deletes their stored rows. Throws when
   * BigQuery refuses (streaming buffer); the caller queues a retry. No-op without a sink.
   */
  async eraseUser(uid: string): Promise<void> {
    for (const t of Object.keys(queues) as SafetyTable[]) {
      const q = queues[t] as Array<{ uid: string | null }>;
      for (let i = q.length - 1; i >= 0; i--) if (q[i].uid === uid) q.splice(i, 1);
      bytes[t] = queueBytes(q);
    }
    await resolveSink()?.eraseUser(uid);
  },

  /**
   * Decrypts the stored text of one request, for the audited staff endpoint (later PR: it must
   * check the staff role, record who read what and why in text_access_log / audit_log, and only
   * then call this). Null when there is no row or no sink. Throws when the key is missing or the
   * row does not decrypt (altered, or moved from another row).
   */
  async readText(requestId: string): Promise<DecryptedText | null> {
    const row = await resolveSink()?.readText?.(requestId);
    return row ? decryptTextRow(row) : null;
  },

  /** Test hooks. */
  _setSinkForTests(s: SafetySink | null): void {
    sink = s;
    for (const t of Object.keys(queues) as SafetyTable[]) {
      queues[t].length = 0;
      bytes[t] = 0;
    }
    if (timer) clearTimeout(timer);
    timer = null;
    flushing.clear();
  },
  _queueBytesForTests(table: SafetyTable): number {
    return bytes[table];
  },
  _queueLengthForTests(table: SafetyTable): number {
    return queues[table].length;
  },
};
