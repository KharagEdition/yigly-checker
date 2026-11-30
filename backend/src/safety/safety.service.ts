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
import { sameDraft } from './same-draft';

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
  /** Earlier versions of this text from the same source that this row replaced (see `hold`); null if not held. */
  superseded?: number | null;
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
  /** Earlier versions of this text from the same source that this row replaced (see `hold`); null if not held. */
  superseded?: number | null;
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

/**
 * Only the final text (owner decision 2026-11-30): checks run on every typing pause, so one draft
 * arrives as "i", "i wnat", "i wnat to go", …. Rows passed to `hold` wait in memory per source; a
 * newer version of the same draft (same-draft.ts) replaces the waiting row instead of adding one.
 * A row is written once its source has been quiet for HOLD_IDLE_MS, when the limits below push it
 * out, or on `flush()` (shutdown). Different texts from one source are all kept.
 */
export const HOLD_IDLE_MS = 45_000;
/** Drafts waiting per source (a user switching between a few fields or documents). */
const HOLD_PER_SOURCE = 8;
/** All waiting rows: past either limit the oldest is written (never dropped). */
const HOLD_MAX_ROWS = 5_000;
const HOLD_MAX_BYTES = 20_000_000;

type HeldTable = 'requests' | 'texts';
interface Held {
  table: HeldTable;
  source: string;
  /** The plain text the comparison needs. Memory only, never logged or written. */
  text: string;
  uid: string | null;
  row: RowByTable[HeldTable];
  superseded: number;
  bytes: number;
  timer: NodeJS.Timeout;
}

let sink: SafetySink | null | undefined;
const queues: { [T in SafetyTable]: Array<RowByTable[T]> } = { requests: [], signins: [], texts: [] };
let timer: NodeJS.Timeout | null = null;
const flushing = new Map<SafetyTable, Promise<void>>();
const bytes: Record<SafetyTable, number> = { requests: 0, signins: 0, texts: 0 };
/** Waiting rows by source, and all of them oldest first (Set keeps insertion order). */
const heldBySource = new Map<string, Held[]>();
const heldOrder = new Set<Held>();
let heldBytes = 0;
let holdIdleMs = HOLD_IDLE_MS;

function unhold(h: Held): void {
  clearTimeout(h.timer);
  heldOrder.delete(h);
  heldBytes -= h.bytes;
  const list = heldBySource.get(h.source);
  if (!list) return;
  const i = list.indexOf(h);
  if (i >= 0) list.splice(i, 1);
  if (list.length === 0) heldBySource.delete(h.source);
}

/** Writes a waiting row: it goes to the normal queue with the count of versions it replaced. */
function release(h: Held): void {
  unhold(h);
  safety.record(h.table, { ...h.row, superseded: h.superseded });
}

function releaseAll(): void {
  for (const h of [...heldOrder]) release(h);
}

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
    void flushQueues();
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

/** Writes what is queued; rows waiting in `hold` stay there. */
async function flushQueues(): Promise<void> {
  const target = resolveSink();
  if (!target) return;
  await Promise.all((Object.keys(queues) as SafetyTable[]).map((t) => flushTable(target, t)));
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

  /**
   * Queue a row that carries (a hash of) text checked while typing, keeping only the final version:
   * while a row from `source` waits, a newer one whose `text` is the same draft (same-draft.ts)
   * replaces it. `text` is used for the comparison in memory only. See HOLD_IDLE_MS.
   */
  hold<T extends HeldTable>(table: T, source: string, text: string, row: RowByTable[T]): void {
    if (!resolveSink()) return;
    const list = heldBySource.get(source) ?? [];
    const same = list.find((h) => h.table === table && sameDraft(h.text, text));
    const size = rowBytes(row) + text.length;
    if (same) {
      heldBytes += size - same.bytes;
      same.text = text;
      same.uid = (row as { uid: string | null }).uid;
      same.row = row;
      same.superseded++;
      same.bytes = size;
      heldOrder.delete(same); // now the newest
      heldOrder.add(same);
      same.timer.refresh();
    } else {
      const h: Held = {
        table,
        source,
        text,
        uid: (row as { uid: string | null }).uid,
        row,
        superseded: 0,
        bytes: size,
        timer: setTimeout(() => release(h), holdIdleMs),
      };
      h.timer.unref();
      list.push(h);
      heldBySource.set(source, list);
      heldOrder.add(h);
      heldBytes += size;
      if (list.length > HOLD_PER_SOURCE) release(list[0]);
    }
    while (heldOrder.size > 0 && (heldOrder.size > HOLD_MAX_ROWS || heldBytes > HOLD_MAX_BYTES)) {
      release(heldOrder.values().next().value as Held);
    }
  },

  /** Writes everything now, including rows waiting in `hold` (shutdown). */
  async flush(): Promise<void> {
    if (!resolveSink()) return;
    releaseAll();
    await flushQueues();
  },

  /**
   * Account deletion: drops this user's waiting and queued rows, then deletes their stored rows.
   * Throws when BigQuery refuses (streaming buffer); the caller queues a retry. No-op without a sink.
   */
  async eraseUser(uid: string): Promise<void> {
    for (const h of [...heldOrder]) if (h.uid === uid) unhold(h);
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
    for (const h of [...heldOrder]) unhold(h);
    holdIdleMs = HOLD_IDLE_MS;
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
  _heldCountForTests(): number {
    return heldOrder.size;
  },
  _setHoldIdleMsForTests(ms: number): void {
    holdIdleMs = ms;
  },
};
