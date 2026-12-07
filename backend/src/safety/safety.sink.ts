/**
 * Writes safety rows to BigQuery: dataset SAFETY_DATASET (default `safety`), separate from
 * `analytics` so access can be granted separately (plan §4.2). The backend writes; nobody gets
 * direct read access; reads go through audited admin endpoints (later PRs).
 *
 * Same service account and batching style as analytics/bigquery.sink.ts. The dataset and tables
 * are created on first use (partitioned by day on `ts`, no partition expiry: retention is an open
 * owner decision, D2/D4; it can be added later as a partition expiry).
 */
import { BigQuery, type TableField } from '@google-cloud/bigquery';
import { env } from '../config/env';
import { bigQueryCredentials } from '../analytics/bigquery.sink';
import type { SafetyRequestRow, SafetySigninRow, SafetySink, SafetyTable, SafetyTextRow } from './safety.service';

const GEO_FIELDS: TableField[] = [
  { name: 'ip', type: 'STRING', description: 'Raw client IP (personal data: staff-only, audited)' },
  { name: 'ip_hash', type: 'STRING', description: 'HMAC of the IP, to group without reading it' },
  { name: 'ip_country', type: 'STRING', description: 'ISO country of the IP (DB-IP Lite)' },
  { name: 'ip_region', type: 'STRING' },
  { name: 'ip_city', type: 'STRING' },
  { name: 'asn', type: 'INTEGER', description: 'Network (autonomous system) of the IP' },
  { name: 'asn_org', type: 'STRING' },
  { name: 'is_datacenter', type: 'BOOLEAN', description: 'ASN is a hosting / cloud / VPN provider' },
  { name: 'user_agent', type: 'STRING' },
  { name: 'platform', type: 'STRING', description: 'web | android | ios | desktop | extension (as the client says)' },
  { name: 'app_version', type: 'STRING' },
  { name: 'client_tz', type: 'STRING', description: 'Time zone the client reports' },
];

export const REQUESTS_TABLE_SCHEMA: TableField[] = [
  { name: 'request_id', type: 'STRING', mode: 'REQUIRED' },
  { name: 'ts', type: 'TIMESTAMP', mode: 'REQUIRED' },
  { name: 'uid', type: 'STRING', description: 'Signed-in user, for everyone (consent does not apply here)' },
  { name: 'anon_id', type: 'STRING' },
  ...GEO_FIELDS,
  { name: 'server_region', type: 'STRING' },
  { name: 'method', type: 'STRING' },
  { name: 'endpoint', type: 'STRING', description: 'Path without query string' },
  { name: 'status', type: 'INTEGER' },
  { name: 'latency_ms', type: 'INTEGER' },
  { name: 'words_charged', type: 'INTEGER' },
  { name: 'text_chars', type: 'INTEGER' },
  { name: 'text_hash', type: 'STRING', description: 'HMAC of the text (no text): same text from many accounts' },
  { name: 'language', type: 'STRING' },
  { name: 'model', type: 'STRING' },
  { name: 'provider', type: 'STRING' },
  { name: 'fallback', type: 'STRING' },
  { name: 'consent_analytics', type: 'BOOLEAN', description: 'Analytics consent at the time' },
  { name: 'consent_research', type: 'BOOLEAN', description: 'Research consent at the time' },
  { name: 'age_group', type: 'STRING', description: 'Age group at the time' },
  { name: 'superseded', type: 'INTEGER', description: 'Earlier versions of this text (typing pauses) this row replaced; null = not a typing check' },
];

export const SIGNINS_TABLE_SCHEMA: TableField[] = [
  { name: 'signin_id', type: 'STRING', mode: 'REQUIRED' },
  { name: 'ts', type: 'TIMESTAMP', mode: 'REQUIRED' },
  { name: 'uid', type: 'STRING', mode: 'REQUIRED' },
  { name: 'kind', type: 'STRING', mode: 'REQUIRED', description: 'signup | login' },
  { name: 'provider', type: 'STRING', description: 'Firebase sign-in provider' },
  { name: 'request_id', type: 'STRING' },
  ...GEO_FIELDS,
];

export const TEXTS_TABLE_SCHEMA: TableField[] = [
  { name: 'request_id', type: 'STRING', mode: 'REQUIRED', description: 'Joins to requests.request_id' },
  { name: 'ts', type: 'TIMESTAMP', mode: 'REQUIRED' },
  { name: 'uid', type: 'STRING' },
  { name: 'feature', type: 'STRING', mode: 'REQUIRED', description: 'grammar | tone | translation | humanize | content | reply | assist' },
  { name: 'language', type: 'STRING' },
  { name: 'input_enc', type: 'STRING', description: 'AES-256-GCM, base64(iv|ciphertext|tag): request body JSON' },
  { name: 'output_enc', type: 'STRING', description: 'AES-256-GCM: the answer' },
  { name: 'rules_enc', type: 'STRING', description: 'AES-256-GCM: rule fixes with spans' },
  { name: 'ai_enc', type: 'STRING', description: 'AES-256-GCM: AI fixes with spans' },
  { name: 'key_version', type: 'STRING', mode: 'REQUIRED', description: 'Which SAFETY_TEXT_KEY encrypted the row' },
  { name: 'research_ok', type: 'BOOLEAN', mode: 'REQUIRED', description: 'Adult with research consent at the time' },
  { name: 'under_18', type: 'BOOLEAN', description: 'Under 18 at the time (null = unknown): safety use only' },
  { name: 'superseded', type: 'INTEGER', description: 'Earlier versions of this text (typing pauses) this row replaced: only the final text is kept' },
];

interface TableSpec {
  id: SafetyTable;
  schema: TableField[];
  clustering: string[];
  description: string;
  insertId: (row: Record<string, unknown>) => string;
}

export const SAFETY_TABLES: Record<SafetyTable, TableSpec> = {
  requests: {
    id: 'requests',
    schema: REQUESTS_TABLE_SCHEMA,
    clustering: ['uid', 'ip_hash', 'endpoint'],
    description: 'Yigly safety layer: one row per API call, with raw IP, geo and network (backend/src/safety).',
    insertId: (r) => String(r.request_id),
  },
  signins: {
    id: 'signins',
    schema: SIGNINS_TABLE_SCHEMA,
    clustering: ['uid', 'kind'],
    description: 'Yigly safety layer: one row per sign-up / login, with raw IP, geo and network.',
    insertId: (r) => String(r.signin_id),
  },
  texts: {
    id: 'texts',
    schema: TEXTS_TABLE_SCHEMA,
    clustering: ['uid', 'feature'],
    description: 'Yigly safety layer: the text of AI requests, encrypted in the backend (AES-256-GCM).',
    insertId: (r) => String(r.request_id),
  },
};

/** BigQuery's answer when the table (or dataset) does not exist yet. */
function isNotFound(err: unknown): boolean {
  const e = err as { code?: number; message?: string };
  return e.code === 404 || /not found: (table|dataset)/i.test(e.message ?? '');
}

export class SafetyBigQuerySink implements SafetySink {
  private readonly bq: BigQuery;
  private dataset: Promise<void> | null = null;
  private readonly ready = new Map<string, Promise<void>>();

  constructor(private readonly datasetId = env.SAFETY_DATASET) {
    this.bq = new BigQuery({
      projectId: env.FIREBASE_PROJECT_ID,
      credentials: bigQueryCredentials(),
      location: env.BIGQUERY_LOCATION,
    });
  }

  private ensureDataset(): Promise<void> {
    if (!this.dataset) {
      this.dataset = (async () => {
        const ds = this.bq.dataset(this.datasetId);
        const [exists] = await ds.exists();
        if (!exists) {
          await this.bq.createDataset(this.datasetId, {
            location: env.BIGQUERY_LOCATION,
            description:
              'Yigly safety layer (raw IP, encrypted text). Backend writes only; no direct human access. See docs/analytics/ANALYTICS-PLAN.md §4.2.',
          });
        }
      })().catch((err) => {
        this.dataset = null;
        throw err;
      });
    }
    return this.dataset;
  }

  private ensure(spec: TableSpec): Promise<void> {
    let p = this.ready.get(spec.id);
    if (!p) {
      p = (async () => {
        await this.ensureDataset();
        const table = this.bq.dataset(this.datasetId).table(spec.id);
        const [exists] = await table.exists();
        if (exists) {
          const [meta] = await table.getMetadata();
          const have = new Set(((meta.schema?.fields ?? []) as TableField[]).map((f) => f.name));
          const missing = spec.schema.filter((f) => !have.has(f.name) && f.mode !== 'REQUIRED');
          if (missing.length) {
            await table.setMetadata({ schema: { fields: [...((meta.schema?.fields ?? []) as TableField[]), ...missing] } });
          }
          return;
        }
        await this.bq.dataset(this.datasetId).createTable(spec.id, {
          schema: { fields: spec.schema },
          timePartitioning: { type: 'DAY', field: 'ts' },
          clustering: { fields: spec.clustering },
          description: spec.description,
        });
      })().catch((err) => {
        this.ready.delete(spec.id);
        throw err;
      });
      this.ready.set(spec.id, p);
    }
    return p;
  }

  async write(table: SafetyTable, rows: Array<SafetyRequestRow | SafetySigninRow | SafetyTextRow>): Promise<void> {
    if (rows.length === 0) return;
    const spec = SAFETY_TABLES[table];
    await this.ensure(spec);
    await this.bq
      .dataset(this.datasetId)
      .table(spec.id)
      .insert(
        rows.map((r) => ({ insertId: spec.insertId(r as unknown as Record<string, unknown>), json: r })),
        { raw: true },
      );
  }

  async readText(requestId: string): Promise<SafetyTextRow | null> {
    try {
      const [rows] = await this.bq.query({
        query: `SELECT * FROM \`${this.bq.projectId}.${this.datasetId}.texts\` WHERE request_id = @requestId LIMIT 1`,
        params: { requestId },
        location: env.BIGQUERY_LOCATION,
      });
      const r = rows[0] as (Omit<SafetyTextRow, 'ts'> & { ts: { value: string } | string }) | undefined;
      if (!r) return null;
      return { ...r, ts: typeof r.ts === 'string' ? r.ts : r.ts.value };
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  /** Account deletion: every safety row with this uid, in every table. A missing table is fine. */
  async eraseUser(uid: string): Promise<void> {
    for (const spec of Object.values(SAFETY_TABLES)) {
      try {
        await this.bq.query({
          query: `DELETE FROM \`${this.bq.projectId}.${this.datasetId}.${spec.id}\` WHERE uid = @uid`,
          params: { uid },
          location: env.BIGQUERY_LOCATION,
        });
      } catch (err) {
        if (!isNotFound(err)) throw err;
      }
    }
  }
}
