import type { Request, Response, NextFunction } from 'express';
import { blocklistRepository } from '../repositories/blocklist.repository';
import { AppError } from './error.middleware';
import logger from '../utils/logger';

/**
 * Rejects requests from suspended accounts with 403 ACCOUNT_SUSPENDED.
 *
 * Must be placed after `authMiddleware` so `req.user` is populated.
 * Uses a cached blocklist to avoid a Firestore read on every request. If a refresh fails the last
 * good list stays in force (security audit 2026-11-04, BE-23); only when Firestore has not been
 * readable since start-up does this fail open and let the request through.
 */
export async function blocklistMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const uid = req.user?.uid;
  if (!uid) return next();

  try {
    const blocked = await blocklistRepository.isBlocked(uid);
    if (blocked) {
      logger.warn('Blocked user attempted access', { uid });
      return next(new AppError('ACCOUNT_SUSPENDED', 'Your account has been suspended.', 403));
    }
  } catch (err) {
    // No list loaded yet and Firestore unreachable: fail open rather than lock everyone out.
    logger.error('Failed to check blocklist, allowing request', { uid, err: (err as Error).message });
  }

  next();
}

// Re-export so existing callers of blocklistRepository keep working
// without needing to update their import paths.
export { blocklistRepository } from '../repositories/blocklist.repository';
