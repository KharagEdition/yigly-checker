/**
 * Word usage per user — what plan limits are checked against.
 *
 * Firestore structure:
 *   user_word_usage/{uid}
 *     days:   { "2026-11-02": 1250, ... }   words used per UTC day
 *     months: { "2026-11": 48200, ... }     words used per UTC month
 *     extrasDays / extrasMonths: same, only for the extra tools (tone, translation, content)
 *     updatedAt: ISO
 *
 * Both counters are bumped on every request, so switching a user between daily and
 * monthly plans needs no migration. Requests are charged up front by `reserve` (check and
 * charge in one transaction) and refunded by `release` if they fail.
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
  /** The extra tools' own allowance (Free plan), if the plan has one. */
  extras?: { used: number; limit: number; remaining: number; isExceeded: boolean };
}

export interface UsageCounts {
  today: number;
  thisMonth: number;
  extrasToday: number;
  extrasThisMonth: number;
}

/** Words taken by `reserve`, to give back with `release` if the request fails. */
export interface WordReservation {
  uid: string;
  words: number;
  extra: boolean;
  /** The periods the words were counted in (a request can finish after midnight UTC). */
  day: string;
  month: string;
}

function countsFrom(data: admin.firestore.DocumentData | undefined, day: string, month: string): UsageCounts {
  return {
    today: data?.days?.[day] ?? 0,
    thisMonth: data?.months?.[month] ?? 0,
    extrasToday: data?.extrasDays?.[day] ?? 0,
    extrasThisMonth: data?.extrasMonths?.[month] ?? 0,
  };
}

function incrementFields(words: number, day: string, month: string, extra: boolean, now: Date) {
  const inc = admin.firestore.FieldValue.increment(words);
  return {
    days: { [day]: inc },
    months: { [month]: inc },
    ...(extra ? { extrasDays: { [day]: inc }, extrasMonths: { [month]: inc } } : {}),
    updatedAt: now.toISOString(),
  };
}

export const wordUsageRepository = {
  async getCounts(uid: string, now = new Date()): Promise<UsageCounts> {
    const doc = await firestoreDb.collection(WORD_USAGE_COLLECTION).doc(uid).get();
    return countsFrom(doc.data(), periodKey('day', now), periodKey('month', now));
  },

  /** Add a request's words; `extra` also counts them against the extra tools' allowance. */
  async add(uid: string, words: number, now = new Date(), extra = false): Promise<void> {
    if (words <= 0) return;
    await firestoreDb
      .collection(WORD_USAGE_COLLECTION)
      .doc(uid)
      .set(incrementFields(words, periodKey('day', now), periodKey('month', now), extra, now), { merge: true });
  },

  /**
   * Check and charge in one Firestore transaction (security audit 2026-11-04, BE-6), so parallel
   * requests can't all pass the check before any of them is charged. `refuse` sees the counts
   * before this request and returns why it is refused, or null to charge `words` now.
   */
  async reserve<R>(
    uid: string,
    words: number,
    extra: boolean,
    refuse: (counts: UsageCounts) => R | null,
    now = new Date(),
  ): Promise<{ refused: R } | { reservation: WordReservation; counts: UsageCounts }> {
    const day = periodKey('day', now);
    const month = periodKey('month', now);
    const ref = firestoreDb.collection(WORD_USAGE_COLLECTION).doc(uid);
    return firestoreDb.runTransaction(async (tx) => {
      const counts = countsFrom((await tx.get(ref)).data(), day, month);
      const refused = refuse(counts);
      if (refused !== null) return { refused };
      if (words > 0) tx.set(ref, incrementFields(words, day, month, extra, now), { merge: true });
      return { reservation: { uid, words, extra, day, month }, counts };
    });
  },

  /** Give back a reservation's words (the request failed). */
  async release(r: WordReservation, now = new Date()): Promise<void> {
    if (r.words <= 0) return;
    await firestoreDb
      .collection(WORD_USAGE_COLLECTION)
      .doc(r.uid)
      .set(incrementFields(-r.words, r.day, r.month, r.extra, now), { merge: true });
  },
};

/** Pure: turn counts + limits into the status the apps show. */
export function buildWordStatus(plan: Plan, limits: PlanLimits, counts: UsageCounts, now = new Date()): WordUsageStatus {
  const used = limits.period === 'day' ? counts.today : counts.thisMonth;
  const limit = limits.words;
  const extrasUsed = limits.period === 'day' ? counts.extrasToday : counts.extrasThisMonth;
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
    ...(limits.extrasWords !== undefined
      ? {
          extras: {
            used: extrasUsed,
            limit: limits.extrasWords,
            remaining: Math.max(0, limits.extrasWords - extrasUsed),
            isExceeded: extrasUsed >= limits.extrasWords,
          },
        }
      : {}),
  };
}
