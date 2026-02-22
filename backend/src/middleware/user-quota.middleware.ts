import type { Request, Response, NextFunction } from 'express';
import * as admin from 'firebase-admin';
import { firestoreDb } from '../config/firebase';
import { AppError } from './error.middleware';
import { env } from '../config/env';
import logger from '../utils/logger';

const USER_QUOTAS_COLLECTION = 'user_quotas';

/**
 * Returns today's UTC date as a Firestore field key, e.g. "2026-02-21".
 * Using UTC prevents timezone-related quota inconsistencies across server restarts.
 */
function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Enforces a per-user daily AI call quota stored in Firestore.
 *
 * Firestore structure:
 *   user_quotas/{uid}  →  { "2026-02-21": 23, "2026-02-22": 47, ... }
 *
 * Date-keyed fields accumulate but stay small (one entry per active day per user).
 * Must be placed after authMiddleware and validate so only authenticated, valid
 * requests count against the quota.
 */
export async function userQuotaMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const uid = req.user?.uid;
  if (!uid) return next();

  const key = todayKey();
  const ref = firestoreDb.collection(USER_QUOTAS_COLLECTION).doc(uid);
  const limit = parseInt(env.USER_DAILY_QUOTA, 10);

  try {
    const doc = await ref.get();
    const todayCount: number = (doc.data()?.[key] as number | undefined) ?? 0;

    if (todayCount >= limit) {
      logger.warn('User daily quota exceeded', { uid, todayCount, limit });
      return next(
        new AppError(
          'DAILY_QUOTA_EXCEEDED',
          `Daily AI request limit reached (${limit}/day). Try again tomorrow.`,
          429,
        ),
      );
    }

    // Atomically increment — safe under concurrent requests from the same user.
    await ref.set(
      { [key]: admin.firestore.FieldValue.increment(1) },
      { merge: true },
    );

    next();
  } catch (err) {
    // If quota tracking fails, allow the request rather than blocking all users.
    logger.error('Failed to check user quota', { uid, err });
    next();
  }
}
