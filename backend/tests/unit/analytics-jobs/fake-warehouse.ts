/** A fake BigQueryPort for the analytics job and API tests: records calls, never reaches Google. */
import fs from 'fs';
import type { BigQueryPort } from '../../../src/analytics/warehouse/warehouse';

export const CFG = { projectId: 'yigly-checker', analyticsDataset: 'analytics', safetyDataset: 'safety', location: 'US', maxBytesBilled: 5e9 };

export function fakePort(rows: Record<string, unknown>[] | ((query: string) => Record<string, unknown>[]) = []) {
  const calls: { query: Parameters<BigQueryPort['query']>[0][]; load: Array<{ target: unknown; content: string }>; ensure: unknown[] } = {
    query: [],
    load: [],
    ensure: [],
  };
  const port: BigQueryPort = {
    query: jest.fn(async (req) => {
      calls.query.push(req);
      return typeof rows === 'function' ? rows(req.query) : rows;
    }),
    load: jest.fn(async (target, file) => {
      calls.load.push({ target, content: fs.readFileSync(file, 'utf8') });
    }),
    dryRun: jest.fn(async () => 0),
    ensurePartitionedTable: jest.fn(async (target, spec) => {
      calls.ensure.push({ target, spec });
    }),
  };
  return { port, calls };
}

