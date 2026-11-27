/**
 * Daily analytics snapshot (plan §10 step 10): Firestore accounts → analytics.users_daily, and
 * anon_id ↔ user_id pairs → analytics.identities. See analytics/snapshot/snapshot.service.ts.
 *
 *   node dist/jobs/analytics-snapshot.js     — once a day (Heroku Scheduler, e.g. 00:30 UTC)
 *
 * Does nothing (exit 0) unless ANALYTICS_SINK=bigquery. Re-running the same day replaces that day.
 */
import { getWarehouse } from '../analytics/warehouse/bigquery-port';
import { runAnalyticsSnapshot } from '../analytics/snapshot/snapshot.service';
import { firestoreUserSource } from '../analytics/snapshot/firestore-user-source';

async function main(): Promise<void> {
  const warehouse = getWarehouse();
  if (!warehouse) {
    console.log(JSON.stringify({ skipped: 'ANALYTICS_SINK is not bigquery' }));
    process.exit(0);
  }
  const result = await runAnalyticsSnapshot(warehouse, firestoreUserSource);
  console.log(JSON.stringify(result));
  process.exit(result.ok ? 0 : 1);
}

main().catch((err: Error) => {
  console.error('Analytics snapshot failed:', err.message);
  process.exit(1);
});
