/**
 * Daily retention job (see services/retention.service.ts).
 *
 *   node dist/jobs/retention.js               — the daily run (Heroku Scheduler)
 *   node dist/jobs/retention.js --backfill    — once, after deploy: give feedback written
 *                                               before this job existed an expiry date, and
 *                                               documents a word count (for /v1/user/stats)
 */
import { retentionService } from '../services/retention.service';
import { feedbackRepository } from '../repositories/feedback.repository';
import { backfillWordCounts } from './backfill-word-counts';

async function main(): Promise<void> {
  if (process.argv.includes('--backfill')) {
    const feedback = await feedbackRepository.backfillTextExpiry();
    const documents = await backfillWordCounts();
    console.log(JSON.stringify({ backfill: { feedback, documents } }));
  }
  const result = await retentionService.run();
  console.log(JSON.stringify(result));
  process.exit(result.ok ? 0 : 1);
}

main().catch((err: Error) => {
  console.error('Retention job failed:', err.message);
  process.exit(1);
});
