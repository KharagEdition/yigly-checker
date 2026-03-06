/**
 * Token-based quota middleware.
 *
 * Enforces per-user daily token quotas using a reservation/correction pattern:
 * 1. Estimates tokens from request body
 * 2. Reserves tokens before AI call
 * 3. Stores reservation ID for later correction
 * 4. Returns 429 if quota exceeded
 *
 * Must be placed after `authMiddleware` and `validate` so only authenticated,
 * valid requests count against the quota.
 */

import type { Request, Response, NextFunction } from 'express';
import { tokenQuotaRepository } from '../repositories/token-quota.repository';
import { estimateTokensFromRequest, type EstimateTask } from '../utils/token-estimator';
import { AppError } from './error.middleware';
import logger from '../utils/logger';

/** Extended Request type with reservation data */
declare global {
  namespace Express {
    interface Request {
      tokenReservation?: {
        reservationId: string;
        estimatedTokens: number;
        dateKey: string;
      };
    }
  }
}

/**
 * Middleware options for task-specific token estimation.
 */
interface TokenQuotaMiddlewareOptions {
  /** The AI task being performed (affects output estimation) */
  task: EstimateTask;
}

/**
 * Creates a token quota middleware for a specific task.
 *
 * @param options - Middleware options including task type
 * @returns Express middleware function
 */
export function createTokenQuotaMiddleware(options: TokenQuotaMiddlewareOptions) {
  return async function tokenQuotaMiddleware(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    const uid = req.user?.uid;
    if (!uid) return next();

    try {
      // Estimate tokens from request body
      const estimatedTokens = await estimateTokensFromRequest(req.body, options.task);

      logger.debug('Estimating tokens for request', {
        request_id: req.id,
        uid,
        task: options.task,
        estimated_tokens: estimatedTokens,
      });

      // Check and reserve tokens
      const { allowed, reservation, status } = await tokenQuotaRepository.checkAndReserve(
        uid,
        estimatedTokens,
      );

      if (!allowed) {
        logger.warn('User token quota exceeded', {
          request_id: req.id,
          uid,
          task: options.task,
          used: status.used.totalTokens,
          limit: status.limits.dailyTokens,
          tier: status.tier,
        });

        return next(
          new AppError(
            'TOKEN_QUOTA_EXCEEDED',
            `Daily token limit reached for ${status.tier} tier (${status.used.totalTokens}/${status.limits.dailyTokens} tokens used). Try again tomorrow or upgrade your plan.`,
            429,
          ),
        );
      }

      // Store reservation on request for later correction
      if (reservation) {
        req.tokenReservation = {
          reservationId: reservation.reservationId,
          estimatedTokens: reservation.estimatedTokens,
          dateKey: reservation.dateKey,
        };

        logger.debug('Tokens reserved for request', {
          request_id: req.id,
          uid,
          task: options.task,
          reservation_id: reservation.reservationId,
          estimated_tokens: reservation.estimatedTokens,
        });
      }

      next();
    } catch (err) {
      // Fail-open: allow the request rather than blocking all users if quota tracking fails
      logger.error('Failed to check token quota, allowing request', {
        request_id: req.id,
        uid,
        task: options.task,
        err: (err as Error).message,
      });
      next();
    }
  };
}

/**
 * Task-specific middleware factories for convenience.
 */
export const grammarTokenQuota = () => createTokenQuotaMiddleware({ task: 'grammar' });
export const toneTokenQuota = () => createTokenQuotaMiddleware({ task: 'tone' });
export const translationTokenQuota = () => createTokenQuotaMiddleware({ task: 'translation' });
export const contentTokenQuota = () => createTokenQuotaMiddleware({ task: 'content' });

/**
 * Legacy middleware name for backward compatibility.
 * Delegates to grammar middleware as default.
 * @deprecated Use task-specific middleware instead
 */
export const tokenQuotaMiddleware = grammarTokenQuota();
