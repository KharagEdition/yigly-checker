import type { Request, Response, NextFunction } from 'express';
import { tokenQuotaRepository } from '../repositories/token-quota.repository';
import { AppError } from './error.middleware';
import logger from '../utils/logger';

/**
 * @deprecated Use token-quota.middleware with task-specific middleware instead.
 * This middleware is kept for backward compatibility during migration.
 *
 * Enforces a per-user daily token quota using a token-based system.
 * - Uses token quota repository for checking limits
 * - Maps legacy call-based quota to token quota (1000 tokens = 1 call)
 * - Fail-open: allows requests through if quota tracking itself fails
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
    // Get token quota status
    const status = await tokenQuotaRepository.getStatus(uid);

    // For legacy compatibility, map tokens to "calls" (1000 tokens = 1 call)
    const TOKENS_PER_CALL = 1000;
    const estimatedRequestTokens = TOKENS_PER_CALL; // Legacy: assume 1000 tokens per request

    // Check if adding this request would exceed the limit
    const wouldExceed = (status.used.totalTokens + estimatedRequestTokens) > status.limits.dailyTokens;

    if (wouldExceed) {
      logger.warn('User token quota exceeded (legacy middleware)', {
        uid,
        usedTokens: status.used.totalTokens,
        limitTokens: status.limits.dailyTokens,
        tier: status.tier,
      });

      return next(
        new AppError(
          'TOKEN_QUOTA_EXCEEDED',
          `Daily token limit reached for ${status.tier} tier. Try again tomorrow or upgrade your plan.`,
          429,
        ),
      );
    }

    // Reserve tokens for this request (fire-and-forget)
    tokenQuotaRepository.checkAndReserve(uid, estimatedRequestTokens).catch(err => {
      logger.error('Failed to reserve tokens in legacy middleware', { uid, err });
    });

    next();
  } catch (err) {
    // Fail-open: allow the request rather than blocking all users if quota tracking fails.
    logger.error('Failed to check user quota in legacy middleware', { uid, err });
    next();
  }
}
