import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/jwt';
import { AppError } from './error.middleware';

export function authMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('INVALID_TOKEN', 'Authorization header missing or malformed.', 401));
  }

  const token = authHeader.slice(7);

  try {
    const payload = verifyAccessToken(token);
    req.user = {
      uid: payload.uid,
      email: payload.email,
      name: payload.name,
      picture: payload.picture,
    };
    next();
  } catch {
    next(new AppError('INVALID_TOKEN', 'Token is expired or invalid.', 401));
  }
}
