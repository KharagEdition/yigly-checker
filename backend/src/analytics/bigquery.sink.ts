/**
 * Writes analytics rows to BigQuery (dataset `analytics`, tables `events` and `feedback`
 * by default).
 *
 * Uses the same service account as Firestore, which needs the roles
 * "BigQuery Data Editor" and "BigQuery Job User". The table is created on first use,
 * partitioned by day on `ts` and clustered by event and user, so queries stay cheap.
 *
 * Retention (docs/privacy/RETENTION.md): partitions expire after ANALYTICS_RETENTION_DAYS,
 * set on create and on existing tables; feedback text is nulled after
 * FEEDBACK_TEXT_RETENTION_DAYS by stripOldFeedbackText (run by the retention job).
 */
import fs from 'fs';
import path from 'path';
import { BigQuery, type TableField } from '@google-cloud/bigquery';
import { env } from '../config/env';
import { FEEDBACK_TEXT_RETENTION_DAYS } from '../domain/feedback';
import type { CheckResultRow, EventRow, FeedbackRow } from './analytics.service';

/** Days a BigQuery partition (one day of events or feedback) is kept: about 13 months. */
export const ANALYTICS_RETENTION_DAYS = 400;
export const PARTITION_EXPIRATION_MS = ANALYTICS_RETENTION_DAYS * 86_400_000;

/** The feedback columns that can hold the user's text. */
export const FEEDBACK_TEXT_COLUMNS = [
  'comment',
  'input_text',
  'output_text',
  'suggestion_original',
  'suggestion_replacement',
  'expected_text',
  'suggestions',
  'document_title',
] as const;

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
  { name: 'ip_country', type: 'STRING', description: 'Country of the request IP (DB-IP Lite); never the IP itself' },
  { name: 'ip_region', type: 'STRING', description: 'Empty when analytics consent is off' },
  { name: 'ip_city', type: 'STRING', description: 'Empty when analytics consent is off' },
  { name: 'client_tz', type: 'STRING', description: 'Time zone the client reports' },
  { name: 'server_region', type: 'STRING', description: 'Region of the backend that answered' },
  { name: 'user_agent_family', type: 'STRING', description: 'chrome | safari | android_app | curl | …' },
];

/**
 * Rules vs AI: one row per AI grammar check (docs/analytics/ANALYTICS-PLAN.md §4.1). Counts and rule ids
 * only; the fixes' text is never here (it goes, encrypted, to the safety layer).
 */
export const CHECK_RESULTS_TABLE_SCHEMA: TableField[] = [
  { name: 'row_id', type: 'STRING', mode: 'REQUIRED' },
  { name: 'ts', type: 'TIMESTAMP', mode: 'REQUIRED' },
  { name: 'request_id', type: 'STRING', description: 'Joins to events.request_id (api_request); empty without consent' },
  { name: 'user_id', type: 'STRING', description: 'Empty when signed out or analytics consent is off' },
  { name: 'role', type: 'STRING' },
  { name: 'tier', type: 'STRING' },
  { name: 'platform', type: 'STRING' },
  { name: 'endpoint', type: 'STRING', mode: 'REQUIRED', description: 'grammar | grammar_v2 | try_grammar' },
  { name: 'language', type: 'STRING', mode: 'REQUIRED' },
  { name: 'engine_version', type: 'STRING', description: "Rules that ran: 'bo:<version>', 'en:harper'" },
  { name: 'ranged', type: 'BOOLEAN', description: 'A selection-assist check (compared on the whole text)' },
  { name: 'rules_count', type: 'INTEGER', mode: 'REQUIRED', description: 'Rule fixes + rule flags' },
  { name: 'rules_fix_count', type: 'INTEGER' },
  { name: 'rules_flag_count', type: 'INTEGER' },
  { name: 'ai_count', type: 'INTEGER', mode: 'REQUIRED', description: "The model's own fixes" },
  { name: 'both_count', type: 'INTEGER', mode: 'REQUIRED', description: 'Rule items the AI made the same' },
  { name: 'differ_count', type: 'INTEGER', description: 'Rule items the AI changed differently' },
  { name: 'rules_only_count', type: 'INTEGER', mode: 'REQUIRED' },
  { name: 'ai_only_count', type: 'INTEGER', mode: 'REQUIRED' },
  { name: 'final_count', type: 'INTEGER', description: 'Fixes in the answer the user got' },
  { name: 'per_rule', type: 'JSON', description: '[{source, kind, rule_id, error_type, outcome}]' },
  { name: 'latency_rules_ms', type: 'INTEGER' },
  { name: 'latency_ai_ms', type: 'INTEGER', description: '0 when the cache answered' },
  { name: 'ai_cached', type: 'BOOLEAN' },
  { name: 'model', type: 'STRING' },
  { name: 'provider', type: 'STRING' },
];

/** One row per feedback: the input and output text, the model, and the user's verdict. */
export const FEEDBACK_TABLE_SCHEMA: TableField[] = [
  { name: 'feedback_id', type: 'STRING', mode: 'REQUIRED' },
  { name: 'ts', type: 'TIMESTAMP', mode: 'REQUIRED' },
  { name: 'user_id', type: 'STRING', description: 'Empty when signed out or analytics consent is off' },
  { name: 'anon_id', type: 'STRING' },
  { name: 'platform', type: 'STRING' },
  { name: 'app_version', type: 'STRING' },
  { name: 'screen', type: 'STRING' },
  { name: 'role', type: 'STRING' },
  { name: 'tier', type: 'STRING' },
  { name: 'feature', type: 'STRING', mode: 'REQUIRED' },
  { name: 'request_id', type: 'STRING', description: 'Joins to events.request_id (api_request)' },
  { name: 'rating', type: 'STRING', description: 'up | down' },
  { name: 'issues', type: 'STRING', mode: 'REPEATED' },
  { name: 'comment', type: 'STRING' },
  { name: 'input_text', type: 'STRING' },
  { name: 'output_text', type: 'STRING' },
  { name: 'suggestion_original', type: 'STRING' },
  { name: 'suggestion_replacement', type: 'STRING' },
  { name: 'suggestion_type', type: 'STRING' },
  { name: 'expected_text', type: 'STRING', description: 'What the user says the result should have been' },
  { name: 'suggestions', type: 'JSON', description: 'Every suggestion of the reported check: [{original, replacement, type, status}]' },
  { name: 'document_id', type: 'STRING', description: 'The document the text belongs to' },
  { name: 'document_title', type: 'STRING' },
  { name: 'model', type: 'STRING' },
  { name: 'provider', type: 'STRING' },
  { name: 'meta_source', type: 'STRING', description: 'server = model from our request log; client = as the app reported' },
  { name: 'language', type: 'STRING' },
  { name: 'source_language', type: 'STRING' },
  { name: 'target_language', type: 'STRING' },
  { name: 'tone', type: 'STRING' },
  { name: 'voice', type: 'STRING' },
];

/** The Firebase service account's key for BigQuery (shared with the analytics jobs). */
export function bigQueryCredentials(): { client_email: string; private_key: string } | undefined {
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

/** Job-built tables that hold a user id: [table, column]. Account deletion empties them too. */
export const ERASE_JOB_TABLES: ReadonlyArray<readonly [string, string]> = [
  ['users_daily', 'uid'],
  ['identities', 'user_id'],
  // Rebuilt hourly by jobs/analytics-aggregate.ts; erased now so a deleted user does not wait for it.
  ['agg_health', 'uid'],
  ['agg_usage', 'uid'],
];

function isNotFound(err: unknown): boolean {
  const e = err as { code?: number; message?: string };
  return e.code === 404 || /Not found: Table/i.test(e.message ?? '');
}

interface TableSpec {
  id: string;
  schema: TableField[];
  clustering: string[];
  description: string;
}

export class BigQuerySink {
  private readonly bq: BigQuery;
  private readonly ready = new Map<string, Promise<void>>();
  private readonly events: TableSpec;
  private readonly feedback: TableSpec;
  private readonly checkResults: TableSpec;

  constructor(
    private readonly datasetId = env.BIGQUERY_DATASET,
    eventsTableId = env.BIGQUERY_EVENTS_TABLE,
    feedbackTableId = env.BIGQUERY_FEEDBACK_TABLE,
    checkResultsTableId = env.BIGQUERY_CHECK_RESULTS_TABLE ?? 'check_results',
  ) {
    this.bq = new BigQuery({
      projectId: env.FIREBASE_PROJECT_ID,
      credentials: bigQueryCredentials(),
      location: env.BIGQUERY_LOCATION,
    });
    this.events = {
      id: eventsTableId,
      schema: EVENTS_TABLE_SCHEMA,
      clustering: ['event', 'user_id', 'platform'],
      description: 'Yigly Checker product analytics events (see backend/src/analytics).',
    };
    this.feedback = {
      id: feedbackTableId,
      schema: FEEDBACK_TABLE_SCHEMA,
      clustering: ['feature', 'rating', 'model'],
      description: 'User feedback on AI results, with input/output text and model (see backend/src/domain/feedback.ts).',
    };
    this.checkResults = {
      id: checkResultsTableId,
      schema: CHECK_RESULTS_TABLE_SCHEMA,
      clustering: ['language', 'endpoint', 'provider'],
      description: 'Rules vs AI on each AI grammar check: counts and rule ids, no text (see backend/src/analytics/rules-vs-ai.ts).',
    };
  }

  /**
   * Creates the table if it does not exist (the dataset must exist already), or adds the
   * columns of the schema that an existing table is missing (new nullable columns only —
   * BigQuery allows that in place).
   */
  private ensure(spec: TableSpec): Promise<void> {
    let p = this.ready.get(spec.id);
    if (!p) {
      p = (async () => {
        const table = this.bq.dataset(this.datasetId).table(spec.id);
        const [exists] = await table.exists();
        if (exists) {
          const [meta] = await table.getMetadata();
          const have = new Set(((meta.schema?.fields ?? []) as TableField[]).map((f) => f.name));
          const missing = spec.schema.filter((f) => !have.has(f.name) && f.mode !== 'REQUIRED');
          if (missing.length) {
            await table.setMetadata({ schema: { fields: [...((meta.schema?.fields ?? []) as TableField[]), ...missing] } });
          }
          // Tables made before retention existed: give them the partition expiry too.
          const partitioning = meta.timePartitioning as { expirationMs?: string | number } | undefined;
          if (partitioning && Number(partitioning.expirationMs) !== PARTITION_EXPIRATION_MS) {
            await table.setMetadata({
              timePartitioning: { ...partitioning, expirationMs: String(PARTITION_EXPIRATION_MS) },
            });
          }
          return;
        }
        await this.bq.dataset(this.datasetId).createTable(spec.id, {
          schema: { fields: spec.schema },
          timePartitioning: { type: 'DAY', field: 'ts', expirationMs: String(PARTITION_EXPIRATION_MS) },
          clustering: { fields: spec.clustering },
          description: spec.description,
        });
      })().catch((err) => {
        this.ready.delete(spec.id); // retry next time
        throw err;
      });
      this.ready.set(spec.id, p);
    }
    return p;
  }

  ensureTable(): Promise<void> {
    return this.ensure(this.events);
  }

  async write(rows: EventRow[]): Promise<void> {
    if (rows.length === 0) return;
    await this.ensure(this.events);
    await this.bq
      .dataset(this.datasetId)
      .table(this.events.id)
      .insert(
        rows.map((r) => ({ insertId: r.event_id, json: { ...r, props: r.props ? JSON.stringify(r.props) : null } })),
        { raw: true },
      );
  }

  async writeFeedback(rows: FeedbackRow[]): Promise<void> {
    if (rows.length === 0) return;
    await this.ensure(this.feedback);
    await this.bq
      .dataset(this.datasetId)
      .table(this.feedback.id)
      .insert(rows.map((r) => ({ insertId: r.feedback_id, json: r })), { raw: true });
  }

  async writeCheckResults(rows: CheckResultRow[]): Promise<void> {
    if (rows.length === 0) return;
    await this.ensure(this.checkResults);
    await this.bq
      .dataset(this.datasetId)
      .table(this.checkResults.id)
      .insert(rows.map((r) => ({ insertId: r.row_id, json: r })), { raw: true });
  }

  private tableRef(id: string): string {
    return `\`${this.bq.projectId}.${this.datasetId}.${id}\``;
  }

  /**
   * Account deletion: removes every row with this user id from the events, feedback and
   * check_results tables. Throws if
   * BigQuery refuses (rows still in the streaming buffer, for up to ~90 minutes); the
   * caller queues a retry.
   */
  async eraseUser(uid: string): Promise<void> {
    // check_results is newer: create it first, so a DELETE on a missing table cannot fail every retry.
    await this.ensure(this.checkResults);
    for (const spec of [this.events, this.feedback, this.checkResults]) {
      await this.bq.query({
        query: `DELETE FROM ${this.tableRef(spec.id)} WHERE user_id = @uid`,
        params: { uid },
        location: env.BIGQUERY_LOCATION,
      });
    }
    // Tables built by the analytics jobs (jobs/analytics-snapshot.ts). They may not exist yet.
    for (const [table, column] of ERASE_JOB_TABLES) {
      try {
        await this.bq.query({
          query: `DELETE FROM ${this.tableRef(table)} WHERE ${column} = @uid`,
          params: { uid },
          location: env.BIGQUERY_LOCATION,
        });
      } catch (err) {
        if (!isNotFound(err)) throw err;
      }
    }
  }

  /** Retention: nulls the text columns of feedback rows older than FEEDBACK_TEXT_RETENTION_DAYS. */
  async stripOldFeedbackText(): Promise<void> {
    const set = FEEDBACK_TEXT_COLUMNS.map((c) => `${c} = NULL`).join(', ');
    const any = FEEDBACK_TEXT_COLUMNS.map((c) => `${c} IS NOT NULL`).join(' OR ');
    await this.bq.query({
      query:
        `UPDATE ${this.tableRef(this.feedback.id)} SET ${set} ` +
        `WHERE ts < TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL @days DAY) AND (${any})`,
      params: { days: FEEDBACK_TEXT_RETENTION_DAYS },
      location: env.BIGQUERY_LOCATION,
    });
  }
}
