/**
 * Hourly analytics aggregation (plan §6, §10 step 12): rebuilds the agg_* tables the dashboard
 * reads. See analytics/agg/aggregate.service.ts.
 *
 *   node dist/jobs/analytics-aggregate.js              — every hour (Heroku Scheduler)
 *   node dist/jobs/analytics-aggregate.js --dry-run    — validate every query and print the bytes
 *                                                        it would bill; runs and writes nothing
 *   node dist/jobs/analytics-aggregate.js --only=funnel,retention
 *
 * Does nothing (exit 0) unless ANALYTICS_SINK=bigquery. Exit 1 if any aggregate failed (the
 * others still ran); aggregates whose source table is not built yet fail until it is.
 */
import { getWarehouse } from '../analytics/warehouse/bigquery-port';
import { dryRunAggregates, runAggregates } from '../analytics/agg/aggregate.service';

async function main(): Promise<void> {
  const warehouse = getWarehouse();
  if (!warehouse) {
    console.log(JSON.stringify({ skipped: 'ANALYTICS_SINK is not bigquery' }));
    process.exit(0);
  }
  if (process.argv.includes('--dry-run')) {
    const result = await dryRunAggregates(warehouse);
    console.log(JSON.stringify({ dryRun: result }));
    process.exit(result.every((r) => r.ok) ? 0 : 1);
  }
  const only = process.argv
    .find((a) => a.startsWith('--only='))
    ?.slice('--only='.length)
    .split(',')
    .filter(Boolean);
  const result = await runAggregates(warehouse, new Date(), only);
  console.log(JSON.stringify(result));
  process.exit(result.ok ? 0 : 1);
}

main().catch((err: Error) => {
  console.error('Analytics aggregation failed:', err.message);
  process.exit(1);
});
