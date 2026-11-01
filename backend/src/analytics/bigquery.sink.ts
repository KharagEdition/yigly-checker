/**
 * Writes analytics rows to BigQuery (dataset `analytics`, table `events` by default).
 *
 * Uses the same service account as Firestore, which needs the roles
 * "BigQuery Data Editor" and "BigQuery Job User". The table is created on first use,
 * partitioned by day on `ts` and clustered by event and user, so queries stay cheap.
 */
import fs from 'fs';
import path from 'path';
import { BigQuery, type TableField } from '@google-cloud/bigquery';
import { env } from '../config/env';
import type { EventRow } from './analytics.service';

export const EVENTS_TABLE_SCHEMA: TableField[] = [
  { name: 'event_id', type: 'STRING', mode: 'REQUIRED' },
  { name: 'event', type: 'STRING', mode: 'REQUIRED' },
  { name: 'ts', type: 'TIMESTAMP', mode: 'REQUIRED', description: 'When it happened (client clock for client events)' },
  { name: 'received_at', type: 'TIMESTAMP', mode: 'REQUIRED' },
  { name: 'source', type: 'STRING', mode: 'REQUIRED', description: 'client | server' },
  { name: 'user_id', type: 'STRING', description: 'Empty when signed out or analytics consent is off' },
  { name: 'anon_id', type: 'STRING', description: 'Random id per install/browser' },
  { name: 'session_id', type: 'STRING' },
  { name: 'platform', type: 'STRING', description: 'web | android | ios | server' },
  { name: 'app_version', type: 'STRING' },
  { name: 'os_version', type: 'STRING' },
  { name: 'device_model', type: 'STRING' },
  { name: 'locale', type: 'STRING' },
  { name: 'screen', type: 'STRING' },
  { name: 'role', type: 'STRING' },
  { name: 'tier', type: 'STRING' },
  { name: 'group_id', type: 'STRING' },
  { name: 'age_group', type: 'STRING' },
  { name: 'country', type: 'STRING' },
  { name: 'request_id', type: 'STRING' },
  { name: 'props', type: 'JSON', description: 'Event-specific fields' },
];

function credentials(): { client_email: string; private_key: string } | undefined {
  if (env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    const raw = fs.readFileSync(path.resolve(process.cwd(), env.FIREBASE_SERVICE_ACCOUNT_PATH), 'utf8');
    const json = JSON.parse(raw) as { client_email: string; private_key: string };
    return { client_email: json.client_email, private_key: json.private_key };
  }
  if (env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return { client_email: env.FIREBASE_CLIENT_EMAIL, private_key: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') };
  }
  return undefined;
}

export class BigQuerySink {
  private readonly bq: BigQuery;
  private tableReady: Promise<void> | null = null;

  constructor(
    private readonly datasetId = env.BIGQUERY_DATASET,
    private readonly tableId = env.BIGQUERY_EVENTS_TABLE,
  ) {
    this.bq = new BigQuery({
      projectId: env.FIREBASE_PROJECT_ID,
      credentials: credentials(),
      location: env.BIGQUERY_LOCATION,
    });
  }

  /** Creates the events table if it does not exist (the dataset must exist already). */
  ensureTable(): Promise<void> {
    if (!this.tableReady) {
      this.tableReady = (async () => {
        const table = this.bq.dataset(this.datasetId).table(this.tableId);
        const [exists] = await table.exists();
        if (exists) return;
        await this.bq.dataset(this.datasetId).createTable(this.tableId, {
          schema: { fields: EVENTS_TABLE_SCHEMA },
          timePartitioning: { type: 'DAY', field: 'ts' },
          clustering: { fields: ['event', 'user_id', 'platform'] },
          description: 'Yigly Checker product analytics events (see backend/src/analytics).',
        });
      })().catch((err) => {
        this.tableReady = null; // retry next time
        throw err;
      });
    }
    return this.tableReady;
  }

  async write(rows: EventRow[]): Promise<void> {
    if (rows.length === 0) return;
    await this.ensureTable();
    await this.bq
      .dataset(this.datasetId)
      .table(this.tableId)
      .insert(
        rows.map((r) => ({ insertId: r.event_id, json: { ...r, props: r.props ? JSON.stringify(r.props) : null } })),
        { raw: true },
      );
  }
}
