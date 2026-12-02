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
  /**
   * Rule results with spans. Today: the rules run on the device (POST /v1/rules/results), as
   * `{ device: DeviceRules[] }`, joined into the AI row of the same text or in a 'rules' row.
   */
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
/** Rules rows: one per paragraph of a field, so a document needs more (all wait for the AI check to join). */
const RULES_PER_SOURCE = 64;
/** All waiting rows: past either limit the oldest is written (never dropped). */
const HOLD_MAX_ROWS = 5_000;
const HOLD_MAX_BYTES = 20_000_000;

/**
 * Rules results from the device (POST /v1/rules/results, owner decision 2026-12-02): `safety.texts`
 * rows with this feature. When the same account's AI check of a text that contains the paragraph is
 * still waiting here (or arrives while the rules row waits), the rules go into that check's
 * `rules_enc` instead of a row of their own, so rules and AI sit side by side. Only rows within this
 * time of each other are joined.
 */
export const RULES_FEATURE = 'rules';
export const RULES_JOIN_WINDOW_MS = 10 * 60_000;

/** One device rules result as stored in `rules_enc` (a JSON `{ device: DeviceRules[] }`). */
export interface DeviceRules {
  /** UTF-16 offset of the paragraph in the row's text (input). */
  offset: number;
  text_chars: number;
  [key: string]: unknown;
}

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
  /** Rows from one request (one rules batch): never versions of each other. */
  batch?: string;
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

function isRulesRow(row: RowByTable[HeldTable]): boolean {
  return (row as SafetyTextRow).feature === RULES_FEATURE;
}

/** Device rules from a rules row's `rules_enc` (decrypted in memory), or null when it cannot be read. */
function deviceRulesOf(row: SafetyTextRow): DeviceRules[] | null {
  try {
    const plain = textCrypto.decrypt(row.rules_enc, row.key_version, row.request_id, 'rules_enc');
    const parsed = plain ? (JSON.parse(plain) as { device?: unknown }) : null;
    return Array.isArray(parsed?.device) ? (parsed.device as DeviceRules[]) : [];
  } catch {
    return null;
  }
}

/**
 * Whether a rules row (paragraph `rulesText`) may join an AI row (text `aiText`): same account, both
 * written with the current key, within the join window, and the paragraph is in the AI's text.
 * Returns the paragraph's offset in the AI text, or -1.
 */
function joinOffset(ai: Held, rulesRow: SafetyTextRow, rulesText: string): number {
  const aiRow = ai.row as SafetyTextRow;
  if (ai.table !== 'texts' || isRulesRow(aiRow) || ai.uid === null || ai.uid !== rulesRow.uid) return -1;
  if (aiRow.key_version !== rulesRow.key_version || aiRow.key_version !== textCrypto.keyVersion()) return -1;
  if (Math.abs(Date.parse(aiRow.ts) - Date.parse(rulesRow.ts)) > RULES_JOIN_WINDOW_MS) return -1;
  return paragraphAt(ai.text, rulesText);
}

/** CR, LF, LINE SEPARATOR, PARAGRAPH SEPARATOR (the client's paragraph split). */
const LINE_BREAKS = new Set([13, 10, 0x2028, 0x2029]);
const isLineBreak = (ch: string) => LINE_BREAKS.has(ch.charCodeAt(0));

/**
 * Where `para` is a whole paragraph of `text` (clients send exact slices between line breaks), or -1.
 * A paragraph found inside another one ("ok" in "it is ok here") does not count.
 */
export function paragraphAt(text: string, para: string): number {
  if (!para.trim()) return -1;
  for (let at = text.indexOf(para); at >= 0; at = text.indexOf(para, at + 1)) {
    const before = at === 0 || isLineBreak(text[at - 1]);
    const end = at + para.length;
    const after = end === text.length || isLineBreak(text[end]);
    if (before && after) return at;
  }
  return -1;
}

/**
 * Adds device rules to the waiting AI row's `rules_enc` (re-encrypted for that row). False when the
 * rules could not be read; the caller then keeps the rules row on its own.
 */
function attachRules(ai: Held, device: DeviceRules[]): boolean {
  const aiRow = ai.row as SafetyTextRow;
  const existing = aiRow.rules_enc ? deviceRulesOf(aiRow) : [];
  if (existing === null) return false;
  try {
    // A newer result for the same paragraph replaces the older one.
    const key = (d: DeviceRules) => `${d.offset}:${d.text_chars}`;
    const fresh = new Set(device.map(key));
    const merged = [...existing.filter((d) => !fresh.has(key(d))), ...device];
    const rules_enc = textCrypto.encrypt(JSON.stringify({ device: merged }), aiRow.request_id, 'rules_enc');
    const row: SafetyTextRow = { ...aiRow, rules_enc };
    const size = rowBytes(row) + ai.text.length;
    heldBytes += size - ai.bytes;
    ai.bytes = size;
    ai.row = row;
    return true;
  } catch {
    return false;
  }
}

/** The rules row's results moved to `offset` within the AI text. */
function shifted(rulesRow: SafetyTextRow, offset: number): DeviceRules[] | null {
  const device = deviceRulesOf(rulesRow);
  if (!device) return null;
  return device.map((d) => ({ ...d, offset: offset + (typeof d.offset === 'number' ? d.offset : 0) }));
}

/**
 * The device rules joined to a waiting AI row whose paragraph is still in `newText`, moved to their
 * place there. Read before the row is replaced (they are bound to the old row's id).
 */
function carriedRules(ai: Held, newText: string): DeviceRules[] {
  const aiRow = ai.row as SafetyTextRow;
  if (!aiRow.rules_enc) return [];
  const device = deviceRulesOf(aiRow) ?? [];
  const out: DeviceRules[] = [];
  for (const d of device) {
    const para = ai.text.slice(d.offset, d.offset + d.text_chars);
    const at = paragraphAt(newText, para);
    if (at >= 0) out.push({ ...d, offset: at });
  }
  return out;
}

/**
 * Joins rules and AI rows of one account that are both waiting. `h` was just held (new or replaced).
 * A rules row joins the newest matching AI row and stops waiting itself; an AI row takes every
 * matching rules row. Returns true when `h` (a rules row) was joined and must not stay.
 */
function joinRulesAndAi(h: Held): boolean {
  if (h.table !== 'texts' || h.uid === null) return false;
  const row = h.row as SafetyTextRow;
  if (isRulesRow(row)) {
    const candidates = [...heldOrder].reverse();
    for (const ai of candidates) {
      if (ai === h) continue;
      const at = joinOffset(ai, row, h.text);
      if (at < 0) continue;
      const device = shifted(row, at);
      if (device && attachRules(ai, device)) return true;
    }
    return false;
  }
  for (const r of [...heldOrder]) {
    if (r === h || r.table !== 'texts' || !isRulesRow(r.row)) continue;
    const at = joinOffset(h, r.row as SafetyTextRow, r.text);
    if (at < 0) continue;
    const device = shifted(r.row as SafetyTextRow, at);
    if (device && attachRules(h, device)) unhold(r);
  }
  return false;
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
  hold<T extends HeldTable>(table: T, source: string, text: string, row: RowByTable[T], opts: { batch?: string } = {}): void {
    if (!resolveSink()) return;
    const list = heldBySource.get(source) ?? [];
    const same = list.find((h) => h.table === table && !(opts.batch && h.batch === opts.batch) && sameDraft(h.text, text));
    const size = rowBytes(row) + text.length;
    let h: Held;
    if (same) {
      // An AI row replaced by a newer version keeps the device rules already joined to it whose
      // paragraph is still in the new text (re-encrypted for the new row below).
      const carried = table === 'texts' && !isRulesRow(same.row) ? carriedRules(same, text) : [];
      heldBytes += size - same.bytes;
      same.text = text;
      same.uid = (row as { uid: string | null }).uid;
      same.row = row;
      same.superseded++;
      same.bytes = size;
      same.batch = opts.batch;
      heldOrder.delete(same); // now the newest
      heldOrder.add(same);
      same.timer.refresh();
      if (carried.length) attachRules(same, carried);
      h = same;
    } else {
      const created: Held = {
        table,
        source,
        text,
        uid: (row as { uid: string | null }).uid,
        row,
        superseded: 0,
        bytes: size,
        timer: setTimeout(() => release(created), holdIdleMs),
        batch: opts.batch,
      };
      created.timer.unref();
      list.push(created);
      heldBySource.set(source, list);
      heldOrder.add(created);
      heldBytes += size;
      h = created;
    }
    // Device rules and the AI check of the same text end up in one row (RULES_FEATURE).
    if (joinRulesAndAi(h)) unhold(h);
    else if (list.length > (isRulesRow(row) ? RULES_PER_SOURCE : HOLD_PER_SOURCE)) release(list[0]);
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
