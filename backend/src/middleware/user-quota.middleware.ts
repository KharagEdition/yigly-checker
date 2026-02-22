import type { Request, Response, NextFunction } from 'express';
import { quotaRepository } from '../repositories/quota.repository';
import { configRepository } from '../repositories/config.repository';
import { AppError } from './error.middleware';
import logger from '../utils/logger';

/**
 * Enforces a per-user daily AI call quota.
 *
 * - Quota limit is read from Firestore `app_config/settings` (cached; see configRepository).
 *   Update it at runtime via `PATCH /admin/config` without redeploying.
 * - Uses a Firestore transaction to prevent over-consumption under concurrent requests.
 * - Fail-open: allows requests through if quota tracking itself fails, so a Firestore
 *   outage does not lock out all users.
 *
 * Must be placed after `authMiddleware` and `validate` so only authenticated,
 * valid requests count against the quota.
 */
export async function userQuotaMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const uid = req.user?.uid;
  if (!uid) return next();

  try {
    const { userDailyQuota: limit } = await configRepository.get();
    const { allowed, status } = await quotaRepository.checkAndConsume(uid, limit);

    if (!allowed) {
      logger.warn('User daily quota exceeded', { uid, used: status.used, limit: status.limit });
      return next(
        new AppError(
          'DAILY_QUOTA_EXCEEDED',
          `Daily AI request limit reached (${status.limit}/day). Try again tomorrow.`,
          429,
        ),
      );
    }

    next();
  } catch (err) {
    // Fail-open: allow the request rather than blocking all users if quota tracking fails.
    logger.error('Failed to check user quota', { uid, err });
    next();
  }
}
