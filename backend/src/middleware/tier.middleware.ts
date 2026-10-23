import type { Request, Response, NextFunction } from 'express';
import { tokenQuotaRepository } from '../repositories/token-quota.repository';
import { AppError } from './error.middleware';

/**
 * Restricts a route to paid (Premium) users with 403 PREMIUM_REQUIRED.
 *
 * Must be placed after `authMiddleware`. Fails closed: getUserTier falls back
 * to the default (free) tier when Firestore is unavailable, so a lookup error
 * never unlocks a paid feature.
 */
export function requirePaidTier(featureName: string) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const uid = req.user?.uid;
    if (!uid) {
      return next(new AppError('INVALID_TOKEN', 'Authorization header missing or malformed.', 401));
    }

    try {
      const tier = await tokenQuotaRepository.getUserTier(uid);
      if (tier !== 'paid') {
        return next(
          new AppError('PREMIUM_REQUIRED', `${featureName} is available on the Premium plan.`, 403),
        );
      }
      next();
    } catch (err) {
      // Express 4 doesn't catch async rejections; pass it on so the request fails, not hangs.
      next(err);
    }
  };
}
