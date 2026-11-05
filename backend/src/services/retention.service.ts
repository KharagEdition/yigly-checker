/**
 * Data retention (docs/privacy/RETENTION.md). One pass removes what has outlived its
 * retention period; run it daily (src/jobs/retention.ts, Heroku Scheduler).
 *
 *   - Firestore `feedback`: text fields nulled at textExpiresAt (180 days); the verdict stays.
 *   - BigQuery `feedback`: text columns nulled after 180 days. Partitions of both tables
 *     expire after 400 days by table setting (bigquery.sink.ts).
 *   - Firestore `audit_log`: entries older than AUDIT_LOG_RETENTION_DAYS deleted.
 *   - Account deletions whose BigQuery part failed are retried.
 *
 * Each step runs even if an earlier one failed; the result says what happened.
 */
import { firestoreDb } from '../config/firebase';
import { feedbackRepository } from '../repositories/feedback.repository';
import { analytics } from '../analytics/analytics.service';
import { accountService } from '../modules/user/account.service';
import logger from '../utils/logger';

/** Two years: long enough to answer questions about an admin action, then gone. */
export const AUDIT_LOG_RETENTION_DAYS = 730;
const BATCH_SIZE = 400;

export interface RetentionResult {
  feedbackTextStripped: number | null;
  bigqueryFeedbackText: 'done' | 'failed';
  auditLogDeleted: number | null;
  erasuresPending: number | null;
  ok: boolean;
}

async function deleteOldAuditEntries(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - AUDIT_LOG_RETENTION_DAYS * 86_400_000).toISOString();
  let deleted = 0;
  for (;;) {
    const snap = await firestoreDb.collection('audit_log').where('createdAt', '<', cutoff).limit(BATCH_SIZE).get();
    if (snap.empty) return deleted;
    const batch = firestoreDb.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    deleted += snap.size;
  }
}

async function step<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    logger.error('Retention step failed', { step: name, err: (err as Error).message });
    return null;
  }
}

export const retentionService = {
  async run(now = new Date()): Promise<RetentionResult> {
    const feedbackTextStripped = await step('feedback-text', () => feedbackRepository.stripExpiredText(now));
    const bq = await step('bigquery-feedback-text', async () => {
      await analytics.stripOldFeedbackText();
      return true;
    });
    const auditLogDeleted = await step('audit-log', () => deleteOldAuditEntries(now));
    const erasuresPending = await step('pending-erasures', () => accountService.retryPendingErasures());
    const result: RetentionResult = {
      feedbackTextStripped,
      bigqueryFeedbackText: bq ? 'done' : 'failed',
      auditLogDeleted,
      erasuresPending,
      ok: feedbackTextStripped !== null && bq !== null && auditLogDeleted !== null && erasuresPending !== null,
    };
    logger.info('Retention run finished', { ...result });
    return result;
  },
};
