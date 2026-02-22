import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { AppError } from './error.middleware';

/**
 * Protects admin routes with a static shared secret.
 * Pass the secret via the  X-Admin-Key  request header.
 * If ADMIN_SECRET is not configured the endpoint always returns 401.
 */
export function adminMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const key = req.headers['x-admin-key'];

  if (!env.ADMIN_SECRET || key !== env.ADMIN_SECRET) {
    return next(new AppError('UNAUTHORIZED', 'Invalid or missing admin key.', 401));
  }

  next();
}
