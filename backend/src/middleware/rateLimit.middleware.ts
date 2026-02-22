import rateLimit from 'express-rate-limit';
import type { Request } from 'express';
import { env } from '../config/env';

const windowMs = parseInt(env.RATE_LIMIT_WINDOW_MS, 10);
const maxRequests = parseInt(env.RATE_LIMIT_MAX_REQUESTS, 10);
const sseMax = parseInt(env.SSE_RATE_LIMIT_MAX, 10);
const userMax = parseInt(env.USER_RATE_LIMIT_MAX, 10);

/** Standard API rate limit — 60 requests/min per IP (applied at /v1 prefix). */
export const apiRateLimiter = rateLimit({
  windowMs,
  max: maxRequests,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: `Too many requests. Limit: ${maxRequests} per ${windowMs / 1000}s.`,
      statusCode: 429,
    },
  },
});

/** Strict limit for SSE content generation — 5 requests/min per IP. */
export const sseRateLimiter = rateLimit({
  windowMs,
  max: sseMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: `Too many streaming requests. Limit: ${sseMax} per ${windowMs / 1000}s.`,
      statusCode: 429,
    },
  },
});

/**
 * Per-authenticated-user rate limit — applied after authMiddleware so req.user is available.
 * Uses the user's uid as the key, ensuring mobile users on shared IPs are isolated.
 * Falls back to IP if uid is somehow absent (should not happen on authenticated routes).
 *
 * Note: the default MemoryStore is per-process. For a multi-instance deployment
 * replace it with a Redis-backed store (e.g. rate-limit-redis).
 */
export const userRateLimiter = rateLimit({
  windowMs,
  max: userMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.user?.uid ?? req.ip ?? 'unknown',
  message: {
    success: false,
    error: {
      code: 'USER_RATE_LIMIT_EXCEEDED',
      message: `Too many requests for this account. Limit: ${userMax} per ${windowMs / 1000}s.`,
      statusCode: 429,
    },
  },
});
