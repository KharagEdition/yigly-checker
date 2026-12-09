/**
 * BigQuery access for the analytics jobs and the dashboard API (plan §6, §10 steps 10–12).
 *
 * Rules that keep it safe and inside the free tier:
 * - SQL is fixed text in versioned files. Values only ever travel as query parameters (@name);
 *   table names come from config through {{placeholders}} that must be known names and are
 *   checked against a strict identifier pattern (BigQuery cannot take table names as parameters).
 * - Every query has a bytes-billed cap (ANALYTICS_MAX_BYTES_BILLED): a query that would scan more
 *   fails instead of costing money. The SQL itself reads only recent partitions (@since).
 * - The BigQuery client sits behind the small BigQueryPort interface, so tests use a fake and never
 *   reach Google.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import type { TableField } from '@google-cloud/bigquery';

/** Every table the analytics SQL may name. {{name}} in SQL → `project.dataset.table`. */
export const TABLES = {
  events: 'analytics',
  feedback: 'analytics',
  users_daily: 'analytics',
  identities: 'analytics',
  check_results: 'analytics',
  safety_requests: 'safety',
  safety_signins: 'safety',
  /** Encrypted texts: the user drill-down reads only request_id/uid/ts (which checks have a text), never the text. */
  safety_texts: 'safety',
  /** Bot / abuse flags (aggregation job): names accounts without analytics consent, so safety only. */
  safety_agg_risk: 'safety',
} as const;
export type KnownTable = keyof typeof TABLES | `agg_${string}`;

const PROJECT_ID = /^[a-z][a-z0-9-]{4,61}[a-z0-9]$/;
const DATASET_OR_TABLE = /^[A-Za-z_][A-Za-z0-9_]{0,1023}$/;

export interface WarehouseConfig {
  projectId: string;
  analyticsDataset: string;
  safetyDataset: string;
  location: string;
  /** Hard cap per query; BigQuery refuses (no charge) when a query would bill more. */
  maxBytesBilled: number;
}

export function assertIdentifier(kind: 'project' | 'dataset' | 'table', value: string): string {
  const ok = kind === 'project' ? PROJECT_ID.test(value) : DATASET_OR_TABLE.test(value);
  if (!ok) throw new Error(`Invalid BigQuery ${kind} name: ${JSON.stringify(value)}`);
  return value;
}

/** Physical table name of a {{name}}: safety tables drop their prefix (safety_requests → safety.requests). */
function physical(name: string): { dataset: 'analytics' | 'safety'; table: string } {
  if (name in TABLES) {
    const dataset = TABLES[name as keyof typeof TABLES];
    return { dataset, table: dataset === 'safety' ? name.slice('safety_'.length) : name };
  }
  if (/^agg_[a-z0-9_]+$/.test(name)) return { dataset: 'analytics', table: name };
  throw new Error(`Unknown table placeholder {{${name}}}`);
}

/**
 * Replaces {{table}} placeholders with fully-qualified, backticked table names. Throws on an
 * unknown placeholder, a bad identifier, or any `${` left in the text (a sign someone built SQL
 * with string interpolation).
 */
export function renderSql(sql: string, cfg: Pick<WarehouseConfig, 'projectId' | 'analyticsDataset' | 'safetyDataset'>): string {
  if (sql.includes('${')) throw new Error('SQL must not contain ${…}: pass values as @parameters.');
  const project = assertIdentifier('project', cfg.projectId);
  return sql.replace(/\{\{([^}]*)\}\}/g, (_m, raw: string) => {
    const { dataset, table } = physical(raw.trim());
    const ds = assertIdentifier('dataset', dataset === 'safety' ? cfg.safetyDataset : cfg.analyticsDataset);
    return `\`${project}.${ds}.${assertIdentifier('table', table)}\``;
  });
}

/** Names of the @parameters a SQL text uses. */
export function sqlParamNames(sql: string): string[] {
  // One left-to-right pass over strings, quoted names and comments, so a quote inside a comment or
  // "--" inside a string is read correctly.
  const noStrings = sql.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
  return [...new Set([...noStrings.matchAll(/@([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]))].sort();
}

export type ParamValue = string | number | boolean | Date | null | string[] | number[];
export type ParamType = 'STRING' | 'INT64' | 'FLOAT64' | 'BOOL' | 'TIMESTAMP' | 'DATE' | ['STRING'] | ['INT64'];

export interface QueryRequest {
  sql: string;
  params: Record<string, ParamValue>;
  /** Needed for null values and empty arrays (BigQuery cannot infer their type). */
  types?: Record<string, ParamType>;
  /** Write the result to this analytics table instead of returning rows (WRITE_TRUNCATE). */
  destinationTable?: string;
}

/** The part of the BigQuery client the warehouse uses. */
export interface BigQueryPort {
  query(req: {
    query: string;
    params: Record<string, ParamValue>;
    types?: Record<string, ParamType>;
    location: string;
    maximumBytesBilled: string;
    destination?: { dataset: string; table: string };
  }): Promise<Record<string, unknown>[]>;
  load(target: { dataset: string; table: string }, file: string, schema: TableField[]): Promise<void>;
  /** Validates a query and returns the bytes it would bill, without running it. */
  dryRun(req: { query: string; params: Record<string, ParamValue>; types?: Record<string, ParamType>; location: string }): Promise<number>;
  ensurePartitionedTable(
    target: { dataset: string; table: string },
    spec: { schema: TableField[]; partitionField: string; partitionType: 'DAY'; expirationMs?: number; clustering?: string[]; description: string },
  ): Promise<void>;
}

export class Warehouse {
  constructor(
    private readonly bq: BigQueryPort,
    readonly cfg: WarehouseConfig,
  ) {}

  render(sql: string): string {
    return renderSql(sql, this.cfg);
  }

  /**
   * Runs one parameterised query. Every @name in the SQL must have a value and every value must be
   * used, so a typo cannot silently drop a filter (e.g. the recent-partition filter).
   */
  async query<T = Record<string, unknown>>(req: QueryRequest): Promise<T[]> {
    this.checkParams(req.sql, req.params);
    const destination = req.destinationTable
      ? { dataset: assertIdentifier('dataset', this.cfg.analyticsDataset), table: assertIdentifier('table', req.destinationTable) }
      : undefined;
    const rows = await this.bq.query({
      query: this.render(req.sql),
      params: req.params,
      types: req.types,
      location: this.cfg.location,
      maximumBytesBilled: String(this.cfg.maxBytesBilled),
      destination,
    });
    return rows as T[];
  }

  /** Validates the query with BigQuery (free) and returns the bytes it would bill. */
  async dryRun(req: Omit<QueryRequest, 'destinationTable'>): Promise<number> {
    this.checkParams(req.sql, req.params);
    return this.bq.dryRun({ query: this.render(req.sql), params: req.params, types: req.types, location: this.cfg.location });
  }

  /**
   * Replaces a whole small table (the agg_* tables written from TypeScript) through a load job.
   * The load creates the table if needed and replaces its schema too; no partitioning.
   */
  async replaceTable(
    table: string,
    schema: TableField[],
    rows: Record<string, unknown>[],
    opts: { dataset?: 'analytics' | 'safety' } = {},
  ): Promise<number> {
    const dataset = assertIdentifier('dataset', opts.dataset === 'safety' ? this.cfg.safetyDataset : this.cfg.analyticsDataset);
    await this.loadFile({ dataset, table: assertIdentifier('table', table) }, schema, rows);
    return rows.length;
  }

  private async loadFile(target: { dataset: string; table: string }, schema: TableField[], rows: Record<string, unknown>[]): Promise<void> {
    const file = path.join(os.tmpdir(), `yigly-${target.table.replace(/\$/g, '_')}-${randomUUID()}.ndjson`);
    try {
      // Owner-only and must not exist yet: the file holds account data until the load finishes.
      await fs.promises.writeFile(file, rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''), {
        encoding: 'utf8',
        mode: 0o600,
        flag: 'wx',
      });
      await this.bq.load(target, file, schema);
    } finally {
      await fs.promises.rm(file, { force: true });
    }
  }

  private checkParams(sql: string, params: Record<string, ParamValue>): void {
    const used = sqlParamNames(sql);
    const given = Object.keys(params).sort();
    const missing = used.filter((n) => !given.includes(n));
    const unused = given.filter((n) => !used.includes(n));
    if (missing.length || unused.length) {
      throw new Error(`SQL parameters do not match: missing ${missing.join(',') || '-'}, unused ${unused.join(',') || '-'}`);
    }
  }

  /**
   * Replaces a table (or one day partition of it, `partitionDay` = YYYY-MM-DD) with these rows,
   * through a load job (free, unlike streaming inserts, and idempotent: re-running replaces).
   */
  async replaceRows(
    table: string,
    schema: TableField[],
    rows: Record<string, unknown>[],
    opts: { partitionDay?: string; partitionField?: string; clustering?: string[]; description: string; expirationMs?: number },
  ): Promise<number> {
    const dataset = assertIdentifier('dataset', this.cfg.analyticsDataset);
    assertIdentifier('table', table);
    await this.bq.ensurePartitionedTable(
      { dataset, table },
      {
        schema,
        partitionField: opts.partitionField ?? 'day',
        partitionType: 'DAY',
        expirationMs: opts.expirationMs,
        clustering: opts.clustering,
        description: opts.description,
      },
    );
    let target = table;
    if (opts.partitionDay) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.partitionDay)) throw new Error(`Bad partition day ${opts.partitionDay}`);
      target = `${table}$${opts.partitionDay.replace(/-/g, '')}`;
    }
    await this.loadFile({ dataset, table: target }, schema, rows);
    return rows.length;
  }
}
