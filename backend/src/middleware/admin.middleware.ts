import { createHash, timingSafeEqual } from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { AppError } from './error.middleware';

/** Hashing both sides gives equal-length buffers, so the compare time does not depend on the key. */
function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/** Constant-time check of a header value against ADMIN_SECRET. */
export function isValidAdminKey(given: unknown, secret: string | undefined = env.ADMIN_SECRET): boolean {
  if (!secret || typeof given !== 'string' || given.length === 0) return false;
  return timingSafeEqual(sha256(given), sha256(secret));
}

/**
 * Protects admin routes with a static shared secret.
 * Pass the secret via the  X-Admin-Key  request header.
 * If ADMIN_SECRET is not configured the endpoint always returns 401.
 * The admin router adds a rate limit in front of this (see admin.router.ts).
 */
export function adminMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (!isValidAdminKey(req.headers['x-admin-key'])) {
    return next(new AppError('UNAUTHORIZED', 'Invalid or missing admin key.', 401));
  }

  next();
}
