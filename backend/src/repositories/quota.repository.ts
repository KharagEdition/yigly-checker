import { firestoreDb } from '../config/firebase';
import type { QuotaStatus } from '../types';

const USER_QUOTAS_COLLECTION = 'user_quotas';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Returns today's UTC date as a Firestore field key, e.g. "2026-02-22". */
function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Returns ISO-8601 string for the start of the next UTC day (quota reset time). */
function nextMidnightUtc(): string {
  const now = new Date();
  const tomorrow = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
  );
  return tomorrow.toISOString();
}

function buildStatus(used: number, limit: number): QuotaStatus {
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    resetAt: nextMidnightUtc(),
    isExceeded: used >= limit,
    period: 'daily',
  };
}

// ─── Repository ───────────────────────────────────────────────────────────────

/**
 * All Firestore reads and writes for the per-user daily AI call quota.
 *
 * Firestore structure:
 *   user_quotas/{uid}  →  { "2026-02-22": 23, "2026-02-23": 5, ... }
 *
 * One UTC-date-keyed counter per active day per user. Old day fields
 * remain but are never read after their date has passed.
 */
export const quotaRepository = {
  /**
   * Returns the current quota status for a user without modifying state.
   * Safe to call from read-only endpoints (quota status check).
   */
  async getStatus(uid: string, limit: number): Promise<QuotaStatus> {
    const key = todayKey();
    const doc = await firestoreDb.collection(USER_QUOTAS_COLLECTION).doc(uid).get();
    const used: number = (doc.data()?.[key] as number | undefined) ?? 0;
    return buildStatus(used, limit);
  },

  /**
   * Atomically checks the quota and increments the counter if within limit.
   *
   * Uses a Firestore transaction so concurrent requests from the same user
   * cannot both pass the check and consume the last quota slot simultaneously.
   *
   * @returns `{ allowed, status }` — if `allowed` is false the quota is exceeded
   *          and the caller should return 429.
   */
  async checkAndConsume(
    uid: string,
    limit: number,
  ): Promise<{ allowed: boolean; status: QuotaStatus }> {
    const key = todayKey();
    const ref = firestoreDb.collection(USER_QUOTAS_COLLECTION).doc(uid);

    let usedAfter = 0;

    const allowed = await firestoreDb.runTransaction(async (t) => {
      const doc = await t.get(ref);
      const current: number = (doc.data()?.[key] as number | undefined) ?? 0;

      if (current >= limit) {
        usedAfter = current;
        return false;
      }

      t.set(ref, { [key]: current + 1 }, { merge: true });
      usedAfter = current + 1;
      return true;
    });

    return { allowed, status: buildStatus(usedAfter, limit) };
  },
};
