/**
 * Word usage per user — what plan limits are checked against.
 *
 * Firestore structure:
 *   user_word_usage/{uid}
 *     days:   { "2026-11-02": 1250, ... }   words used per UTC day
 *     months: { "2026-11": 48200, ... }     words used per UTC month
 *     extrasDays / extrasMonths: same, only for the extra tools (tone, translation, content)
 *     hours:  { "2026-11-26T13": 900, ... } words per UTC hour, last 24 hours only (older keys are
 *             deleted on the next write): the rolling fair-use windows (domain/fair-use.ts)
 *     enDays / enMonths: non-Tibetan words, and boDays / boMonths: Tibetan syllables (unweighted),
 *             per UTC day and month. Written only while NEW_PLANS_ENABLED is on: the new plans'
 *             allowance (domain/allowance.ts) is checked against them
 *     updatedAt: ISO
 *
 * Both counters are bumped on every request, so switching a user between daily and
 * monthly plans needs no migration. Requests are charged up front by `reserve` (check and
 * charge in one transaction) and refunded by `release` if they fail.
 */
import * as admin from 'firebase-admin';
import { firestoreDb } from '../config/firebase';
import { periodKey, periodResetAt, type Plan, type PlanLimits } from '../domain/plans';
import { fairUseStatus, hourKey, staleHourKeys, type HourlyWords } from '../domain/fair-use';
import type { LangCounts, LangSplit } from '../domain/allowance';
import { withTransactionTimeout } from '../utils/database';

/** How long the check-and-charge transaction may take before the request goes on without it. */
export const RESERVE_TIMEOUT_MS = 4000;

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
  /**
   * Fair use on unlimited plans, if the plan has it: whether AI is paused and until when. The caps
   * themselves are not shown (owner, 2026-11-26: a message and the reset time only).
   */
  fairUse?: { limited: boolean; windowHours: number; resetAt: string | null };
}

export interface UsageCounts {
  today: number;
  thisMonth: number;
  extrasToday: number;
  extrasThisMonth: number;
  /** Words per UTC hour, for the rolling fair-use windows. */
  hours: HourlyWords;
  /** English words and Tibetan syllables, for the new plans' allowance (domain/allowance.ts). */
  lang?: LangCounts;
}

/** Words taken by `reserve`, to give back with `release` if the request fails. */
export interface WordReservation {
  uid: string;
  words: number;
  extra: boolean;
  /** The periods the words were counted in (a request can finish after midnight UTC). */
  day: string;
  month: string;
  hour: string;
  /** The words by language, also counted for the new plans' allowance; absent while that is off. */
  split?: LangSplit;
}

function countsFrom(data: admin.firestore.DocumentData | undefined, day: string, month: string): UsageCounts {
  return {
    today: data?.days?.[day] ?? 0,
    thisMonth: data?.months?.[month] ?? 0,
    extrasToday: data?.extrasDays?.[day] ?? 0,
    extrasThisMonth: data?.extrasMonths?.[month] ?? 0,
    hours: { ...(data?.hours ?? {}) },
    lang: {
      enToday: data?.enDays?.[day] ?? 0,
      enMonth: data?.enMonths?.[month] ?? 0,
      boToday: data?.boDays?.[day] ?? 0,
      boMonth: data?.boMonths?.[month] ?? 0,
    },
  };
}

/**
 * The update for `words` more (or fewer) words. `stale` hour keys are deleted in the same write, so
 * the hours map never holds more than about 24 entries.
 */
function incrementFields(
  words: number,
  day: string,
  month: string,
  hour: string,
  extra: boolean,
  now: Date,
  stale: string[] = [],
  split?: LangSplit,
  sign: 1 | -1 = 1,
) {
  const inc = admin.firestore.FieldValue.increment(words);
  const by = (n: number) => admin.firestore.FieldValue.increment(sign * n);
  const hours: Record<string, admin.firestore.FieldValue> = {};
  for (const k of stale) if (k !== hour) hours[k] = admin.firestore.FieldValue.delete();
  hours[hour] = inc;
  return {
    days: { [day]: inc },
    months: { [month]: inc },
    hours,
    ...(extra ? { extrasDays: { [day]: inc }, extrasMonths: { [month]: inc } } : {}),
    ...(split && split.en > 0 ? { enDays: { [day]: by(split.en) }, enMonths: { [month]: by(split.en) } } : {}),
    ...(split && split.bo > 0 ? { boDays: { [day]: by(split.bo) }, boMonths: { [month]: by(split.bo) } } : {}),
    updatedAt: now.toISOString(),
  };
}

export const wordUsageRepository = {
  async getCounts(uid: string, now = new Date()): Promise<UsageCounts> {
    const doc = await firestoreDb.collection(WORD_USAGE_COLLECTION).doc(uid).get();
    return countsFrom(doc.data(), periodKey('day', now), periodKey('month', now));
  },

  /**
   * Add a request's words; `extra` also counts them against the extra tools' allowance, `split` (new
   * plans only) against the per-language counters.
   */
  async add(uid: string, words: number, now = new Date(), extra = false, split?: LangSplit): Promise<void> {
    if (words <= 0) return;
    await firestoreDb
      .collection(WORD_USAGE_COLLECTION)
      .doc(uid)
      .set(incrementFields(words, periodKey('day', now), periodKey('month', now), hourKey(now), extra, now, [], split), { merge: true });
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
    split?: LangSplit,
  ): Promise<{ refused: R } | { reservation: WordReservation; counts: UsageCounts }> {
    const day = periodKey('day', now);
    const month = periodKey('month', now);
    const hour = hourKey(now);
    const ref = firestoreDb.collection(WORD_USAGE_COLLECTION).doc(uid);
    // Time limit (timeout plan Step 1): a stuck transaction used to hold the request with no end,
    // eating the AI's time. On timeout the middleware lets the request through (fails open).
    return withTransactionTimeout(() => firestoreDb.runTransaction(async (tx) => {
      const counts = countsFrom((await tx.get(ref)).data(), day, month);
      const refused = refuse(counts);
      if (refused !== null) return { refused };
      if (words > 0) {
        tx.set(ref, incrementFields(words, day, month, hour, extra, now, staleHourKeys(counts.hours, now), split), { merge: true });
      }
      return { reservation: { uid, words, extra, day, month, hour, ...(split ? { split } : {}) }, counts };
    }), { timeoutMs: RESERVE_TIMEOUT_MS, operation: 'word usage reserve' });
  },

  /** Give back a reservation's words (the request failed). */
  async release(r: WordReservation, now = new Date()): Promise<void> {
    if (r.words <= 0) return;
    await firestoreDb
      .collection(WORD_USAGE_COLLECTION)
      .doc(r.uid)
      .set(incrementFields(-r.words, r.day, r.month, r.hour, r.extra, now, [], r.split, -1), { merge: true });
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
    ...(limit === null && limits.fairUse
      ? (() => {
          const f = fairUseStatus(limits.fairUse, counts.hours, now);
          return { fairUse: { limited: f.limited, windowHours: f.windowHours, resetAt: f.resetAt } };
        })()
      : {}),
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
