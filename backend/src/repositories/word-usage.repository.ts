/**
 * Word usage per user — what plan limits are checked against.
 *
 * Firestore structure:
 *   user_word_usage/{uid}
 *     days:   { "2026-11-02": 1250, ... }   words used per UTC day
 *     months: { "2026-11": 48200, ... }     words used per UTC month
 *     updatedAt: ISO
 *
 * Both counters are bumped on every request, so switching a user between daily and
 * monthly plans needs no migration.
 */
import * as admin from 'firebase-admin';
import { firestoreDb } from '../config/firebase';
import { periodKey, periodResetAt, type Plan, type PlanLimits } from '../domain/plans';

const WORD_USAGE_COLLECTION = 'user_word_usage';

export interface WordUsageStatus {
  plan: Plan;
  period: PlanLimits['period'];
  /** Words used this period. */
  used: number;
  /** Words allowed this period; null = unlimited. */
  limit: number | null;
  /** null = unlimited. */
  remaining: number | null;
  /** Characters allowed per request; null = no plan cap. */
  maxChars: number | null;
  resetAt: string;
  isExceeded: boolean;
  /** Words used today (also returned for monthly plans). */
  usedToday: number;
}

export interface UsageCounts {
  today: number;
  thisMonth: number;
}

export const wordUsageRepository = {
  async getCounts(uid: string, now = new Date()): Promise<UsageCounts> {
    const doc = await firestoreDb.collection(WORD_USAGE_COLLECTION).doc(uid).get();
    const data = doc.data();
    return {
      today: data?.days?.[periodKey('day', now)] ?? 0,
      thisMonth: data?.months?.[periodKey('month', now)] ?? 0,
    };
  },

  async add(uid: string, words: number, now = new Date()): Promise<void> {
    if (words <= 0) return;
    await firestoreDb
      .collection(WORD_USAGE_COLLECTION)
      .doc(uid)
      .set(
        {
          days: { [periodKey('day', now)]: admin.firestore.FieldValue.increment(words) },
          months: { [periodKey('month', now)]: admin.firestore.FieldValue.increment(words) },
          updatedAt: now.toISOString(),
        },
        { merge: true },
      );
  },
};

/** Pure: turn counts + limits into the status the apps show. */
export function buildWordStatus(plan: Plan, limits: PlanLimits, counts: UsageCounts, now = new Date()): WordUsageStatus {
  const used = limits.period === 'day' ? counts.today : counts.thisMonth;
  const limit = limits.words;
  return {
    plan,
    period: limits.period,
    used,
    limit,
    remaining: limit === null ? null : Math.max(0, limit - used),
    maxChars: limits.maxChars,
    resetAt: periodResetAt(limits.period, now),
    isExceeded: limit !== null && used >= limit,
    usedToday: counts.today,
  };
}
