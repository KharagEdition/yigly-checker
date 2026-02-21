import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

const windowMs = parseInt(env.RATE_LIMIT_WINDOW_MS, 10);
const maxRequests = parseInt(env.RATE_LIMIT_MAX_REQUESTS, 10);
const sseMax = parseInt(env.SSE_RATE_LIMIT_MAX, 10);

/** Standard API rate limit — 60 requests/min per IP */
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

/** Strict limit for SSE content generation — 5 requests/min per IP */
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
