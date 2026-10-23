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
import {
  estimateUserTokens,
  estimateSystemPromptTokens,
  type EstimateTask
} from '../utils/token-estimator';
import { AppError } from './error.middleware';
import logger from '../utils/logger';

/** In-memory cache for quota status checks to reduce Firestore reads */
interface QuotaCacheEntry {
  allowed: boolean;
  timestamp: number;
}

const quotaCache = new Map<string, QuotaCacheEntry>();

/** Cache TTL in milliseconds (5 seconds) */
const QUOTA_CACHE_TTL = 5_000;

/** Extended Request type with reservation data */
declare global {
  namespace Express {
    interface Request {
      tokenReservation?: {
        reservationId: string;
        estimatedTokens: number;
        estimatedSystemTokens: number;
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
      // Estimate user-only tokens (input + output, excluding system prompts)
      // This ensures users are only charged for their content
      const estimatedUserTokens = await estimateUserTokens(
        req.body.text || req.body.prompt || req.body.content || '',
        options.task,
        {
          language: req.body.language as string | undefined,
          maxLength: req.body.maxLength as number | undefined,
        }
      );

      // Also estimate system prompts for tracking (not charged to user)
      const estimatedSystemTokens = estimateSystemPromptTokens(options.task);

      logger.debug('Estimating tokens for request', {
        request_id: req.id,
        uid,
        task: options.task,
        estimated_user_tokens: estimatedUserTokens,
        estimated_system_tokens: estimatedSystemTokens,
      });

      // Check cache for recent quota status to reduce Firestore reads
      const cacheKey = `${uid}:${options.task}:${estimatedUserTokens}`;
      const cached = quotaCache.get(cacheKey);
      const now = Date.now();

      if (cached && (now - cached.timestamp) < QUOTA_CACHE_TTL) {
        if (!cached.allowed) {
          logger.debug('Quota check blocked by cache', {
            request_id: req.id,
            uid,
            task: options.task,
            cache_age_ms: now - cached.timestamp,
          });
          return next(
            new AppError(
              'TOKEN_QUOTA_EXCEEDED',
              'Daily token limit reached. Please try again tomorrow or upgrade your plan.',
              429,
            ),
          );
        }
        // Cache says allowed, skip Firestore check and proceed to reservation
      }

      // Check and reserve user tokens only
      const { allowed, reservation, status } = await tokenQuotaRepository.checkAndReserve(
        uid,
        estimatedUserTokens,
      );

      // Update cache with result
      quotaCache.set(cacheKey, { allowed, timestamp: Date.now() });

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
            `Daily token limit fully used for ${status.tier} tier (${status.used.totalTokens}/${status.limits.dailyTokens} tokens). Your last request was allowed to complete. Try again tomorrow or upgrade your plan.`,
            429,
          ),
        );
      }

      // Store reservation on request for later correction
      if (reservation) {
        req.tokenReservation = {
          reservationId: reservation.reservationId,
          estimatedTokens: reservation.estimatedTokens,
          estimatedSystemTokens,
          dateKey: reservation.dateKey,
        };

        logger.debug('Tokens reserved for request', {
          request_id: req.id,
          uid,
          task: options.task,
          reservation_id: reservation.reservationId,
          estimated_user_tokens: estimatedUserTokens,
          estimated_system_tokens: estimatedSystemTokens,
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
export const humanizeTokenQuota = () => createTokenQuotaMiddleware({ task: 'humanize' });
export const translationTokenQuota = () => createTokenQuotaMiddleware({ task: 'translation' });
export const contentTokenQuota = () => createTokenQuotaMiddleware({ task: 'content' });

/**
 * Legacy middleware name for backward compatibility.
 * Delegates to grammar middleware as default.
 * @deprecated Use task-specific middleware instead
 */
export const tokenQuotaMiddleware = grammarTokenQuota();
