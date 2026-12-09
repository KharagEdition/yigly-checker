/**
 * Account deletion (DELETE /v1/user). Removes everything the backend keeps about one user,
 * in an order that leaves the account unusable first and the sign-in last, so a failure part
 * way can be retried by calling the endpoint again:
 *
 *   1. Tombstone in `blocked_users` — routes behind blocklistMiddleware refuse the user's
 *      still-valid access tokens at once. Expires by Firestore TTL on `expireAt`.
 *   2. `users/{uid}` with its `documents` sub-collection — refresh then fails, because
 *      auth.service refuses a refresh for a user with no `users` doc.
 *   3. Per-user docs: profile, word/token/legacy quotas, limit override.
 *   4. Every `feedback` record with this uid (verdicts and any text). Google Play purchase records
 *      (`play_purchases`) lose the uid and are marked ownerDeleted: the subscription runs on in
 *      Google Play until the user cancels it there, and can be restored into a new account.
 *      Referral records lose the uid (the code stops working; the phone's hash stays so the same
 *      phone cannot claim an invite again).
 *   5. BigQuery rows with this user id, in `analytics` and in `safety` (requests, sign-ins,
 *      texts). BigQuery refuses to delete rows still in the
 *      streaming buffer, so a failure is queued in `pending_erasures` and the retention job
 *      retries it.
 *   6. The Firebase Auth user (which also revokes its Firebase refresh tokens).
 *   7. In-memory caches, and one audit entry that the erasure happened, keyed by a hash of
 *      the uid rather than the uid (so it can confirm a deletion without keeping the id).
 *
 * Kept on purpose: `audit_log` entries about admin actions on this user (accountability;
 * they expire with the audit-log retention), and `ai_usage` (provider totals, no user).
 */
import { createHash } from 'crypto';
import * as admin from 'firebase-admin';
import { firestoreDb, firebaseAuth } from '../../config/firebase';
import { blocklistRepository } from '../../repositories/blocklist.repository';
import { feedbackRepository } from '../../repositories/feedback.repository';
import { playPurchaseRepository } from '../../repositories/play-purchase.repository';
import { referralRepository } from '../../repositories/referral.repository';
import { auditRepository } from '../../repositories/audit.repository';
import { accessService } from '../../services/access.service';
import { analytics } from '../../analytics/analytics.service';
import { forgetEventUserContext } from '../../analytics/user-context';
import { safety } from '../../safety/safety.service';
import { forgetSafetyUserSnapshot } from '../../safety/user-snapshot';
import logger from '../../utils/logger';

/** Collections keyed by uid that hold one doc per user. */
export const PER_USER_COLLECTIONS = [
  'user_profiles',
  'user_word_usage',
  'user_token_quotas',
  'user_quotas',
  'user_limit_overrides',
] as const;

export const PENDING_ERASURES_COLLECTION = 'pending_erasures';

/** Longer than the 30-day refresh token, so every token minted before deletion has expired. */
const TOMBSTONE_DAYS = 31;

export interface ErasureResult {
  feedbackDeleted: number;
  analytics: 'erased' | 'queued';
}

export const accountService = {
  async erase(uid: string): Promise<ErasureResult> {
    await blocklistRepository.blockUser(uid, 'account_deleted');
    await firestoreDb
      .collection('blocked_users')
      .doc(uid)
      .set({ expireAt: admin.firestore.Timestamp.fromMillis(Date.now() + TOMBSTONE_DAYS * 86_400_000) }, { merge: true });

    const userRef = firestoreDb.collection('users').doc(uid);
    await firestoreDb.recursiveDelete(userRef);
    await Promise.all(PER_USER_COLLECTIONS.map((c) => firestoreDb.collection(c).doc(uid).delete()));
    const feedbackDeleted = await feedbackRepository.deleteByUid(uid);
    await playPurchaseRepository.forgetOwner(uid);
    await referralRepository.forgetUser(uid);

    let analyticsStatus: ErasureResult['analytics'] = 'erased';
    try {
      await analytics.eraseUser(uid);
      await safety.eraseUser(uid);
    } catch (err) {
      analyticsStatus = 'queued';
      await firestoreDb.collection(PENDING_ERASURES_COLLECTION).doc(uid).set({ requestedAt: new Date().toISOString() });
      logger.warn('Analytics erasure queued for retry', { err: (err as Error).message });
    }

    try {
      await firebaseAuth.deleteUser(uid);
    } catch (err) {
      if ((err as { code?: string }).code !== 'auth/user-not-found') throw err;
    }
    // A login that raced the steps above could have re-created the user doc.
    await userRef.delete();

    accessService.invalidate(uid);
    forgetEventUserContext(uid);
    forgetSafetyUserSnapshot(uid);
    const uidHash = createHash('sha256').update(uid).digest('hex');
    await auditRepository.record({
      actor: 'self',
      action: 'user.erase',
      targetType: 'user',
      targetId: `sha256:${uidHash}`,
      after: { feedbackDeleted, analytics: analyticsStatus },
    });
    return { feedbackDeleted, analytics: analyticsStatus };
  },

  /** Retries BigQuery erasures that failed earlier. Returns how many are still pending. */
  async retryPendingErasures(): Promise<number> {
    const snap = await firestoreDb.collection(PENDING_ERASURES_COLLECTION).get();
    let pending = 0;
    for (const d of snap.docs) {
      try {
        await analytics.eraseUser(d.id);
        await safety.eraseUser(d.id);
        await d.ref.delete();
      } catch {
        pending++;
      }
    }
    return pending;
  },
};
