/**
 * The real BigQueryPort (see warehouse.ts), and the shared Warehouse built from env.
 * Uses the Firebase service account (BigQuery Data Editor + Job User), like the event sink.
 */
import { BigQuery, type TableField } from '@google-cloud/bigquery';
import { env } from '../../config/env';
import { bigQueryCredentials } from '../bigquery.sink';
import { Warehouse, type BigQueryPort } from './warehouse';

export function bigQueryPort(bq: BigQuery): BigQueryPort {
  return {
    async query(req) {
      const [rows] = await bq.query({
        query: req.query,
        params: req.params,
        types: req.types as Record<string, string | string[]> | undefined,
        location: req.location,
        maximumBytesBilled: req.maximumBytesBilled,
        useLegacySql: false,
        ...(req.destination
          ? {
              destination: bq.dataset(req.destination.dataset).table(req.destination.table),
              writeDisposition: 'WRITE_TRUNCATE',
              createDisposition: 'CREATE_IF_NEEDED',
            }
          : {}),
      });
      return rows as Record<string, unknown>[];
    },

    async dryRun(req) {
      const [job] = await bq.createQueryJob({
        query: req.query,
        params: req.params,
        types: req.types as Record<string, string | string[]> | undefined,
        location: req.location,
        useLegacySql: false,
        dryRun: true,
      });
      return Number((job.metadata as { statistics?: { totalBytesProcessed?: string } }).statistics?.totalBytesProcessed ?? 0);
    },

    async load(target, file, schema: TableField[]) {
      await bq.dataset(target.dataset).table(target.table).load(file, {
        sourceFormat: 'NEWLINE_DELIMITED_JSON',
        writeDisposition: 'WRITE_TRUNCATE',
        schema: { fields: schema },
      });
    },

    async ensurePartitionedTable(target, spec) {
      const table = bq.dataset(target.dataset).table(target.table);
      const [exists] = await table.exists();
      if (exists) {
        // New nullable columns may be added in place (same rule as the event sink).
        const [meta] = await table.getMetadata();
        const have = new Set(((meta.schema?.fields ?? []) as TableField[]).map((f) => f.name));
        const missing = spec.schema.filter((f) => !have.has(f.name) && f.mode !== 'REQUIRED');
        if (missing.length) {
          await table.setMetadata({ schema: { fields: [...((meta.schema?.fields ?? []) as TableField[]), ...missing] } });
        }
        return;
      }
      await bq.dataset(target.dataset).createTable(target.table, {
        schema: { fields: spec.schema },
        timePartitioning: {
          type: spec.partitionType,
          field: spec.partitionField,
          ...(spec.expirationMs ? { expirationMs: String(spec.expirationMs) } : {}),
        },
        ...(spec.clustering?.length ? { clustering: { fields: spec.clustering } } : {}),
        description: spec.description,
      });
    },
  };
}

let shared: Warehouse | null = null;

/** The warehouse for jobs and the dashboard API; null when BigQuery is not configured. */
export function getWarehouse(): Warehouse | null {
  if (env.ANALYTICS_SINK !== 'bigquery' || !env.FIREBASE_PROJECT_ID) return null;
  if (!shared) {
    const bq = new BigQuery({ projectId: env.FIREBASE_PROJECT_ID, credentials: bigQueryCredentials(), location: env.BIGQUERY_LOCATION });
    shared = new Warehouse(bigQueryPort(bq), {
      projectId: env.FIREBASE_PROJECT_ID,
      analyticsDataset: env.BIGQUERY_DATASET,
      safetyDataset: env.BIGQUERY_SAFETY_DATASET,
      location: env.BIGQUERY_LOCATION,
      maxBytesBilled: env.ANALYTICS_MAX_BYTES_BILLED,
    });
  }
  return shared;
}
