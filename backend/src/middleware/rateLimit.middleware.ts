import rateLimit from 'express-rate-limit';
import type { Request } from 'express';
import { env } from '../config/env';
import { SharedCounterStore } from '../utils/shared-counter';

const windowMs = parseInt(env.RATE_LIMIT_WINDOW_MS, 10);
const maxRequests = parseInt(env.RATE_LIMIT_MAX_REQUESTS, 10);
const sseMax = parseInt(env.SSE_RATE_LIMIT_MAX, 10);
const userMax = parseInt(env.USER_RATE_LIMIT_MAX, 10);
// `|| 60`: test env mocks that predate this setting leave it undefined.
const quickMax = parseInt(env.QUICK_RATE_LIMIT_MAX, 10) || 60;

/** Standard API rate limit — 60 requests/min per IP (applied at /v1 prefix). */
export const apiRateLimiter = rateLimit({
  windowMs,
  store: new SharedCounterStore('api'),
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
  store: new SharedCounterStore('sse'),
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
 * All limiters here count in Redis when it is connected, so restarts don't reset them, and in
 * memory otherwise (utils/shared-counter.ts; security audit 2026-11-04, BE-25).
 */
export const userRateLimiter = rateLimit({
  windowMs,
  store: new SharedCounterStore('user'),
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

/**
 * Per-user limit for `POST /v1/grammar/quick` (rules only, no model, no words): its own counter
 * (`quick:<uid>`), so a client that calls it on every typing pause never uses up the
 * USER_RATE_LIMIT_MAX bucket of the paid checks. Higher, because each call is cheap.
 */
export const quickRateLimiter = rateLimit({
  windowMs,
  store: new SharedCounterStore('quick'),
  max: quickMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.user?.uid ?? req.ip ?? 'unknown',
  message: {
    success: false,
    error: {
      code: 'USER_RATE_LIMIT_EXCEEDED',
      message: `Too many quick checks for this account. Limit: ${quickMax} per ${windowMs / 1000}s.`,
      statusCode: 429,
    },
  },
});
