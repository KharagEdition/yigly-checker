import type { Request, Response, NextFunction } from 'express';
import type { ApiError } from '../types';
import logger from '../utils/logger';
import { env } from '../config/env';

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    Error.captureStackTrace(this, this.constructor);
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorMiddleware(err: Error, req: Request, res: Response, _next: NextFunction): void {
  const requestId = (req as Request & { id?: string }).id || 'unknown';

  let code = 'INTERNAL_ERROR';
  let statusCode = 500;
  let message = 'An unexpected error occurred.';

  if (err instanceof AppError) {
    code = err.code;
    statusCode = err.statusCode;
    message = err.message;
  }

  // Log all errors with request ID
  if (statusCode >= 500) {
    logger.error('Server error', {
      request_id: requestId,
      error_code: code,
      status_code: statusCode,
      message,
      path: req.path,
      method: req.method,
      user_id: (req as Request & { user?: { uid?: string } }).user?.uid,
      stack: env.NODE_ENV !== 'production' ? err.stack : undefined,
    });
  } else {
    logger.warn('Client error', {
      request_id: requestId,
      error_code: code,
      status_code: statusCode,
      message,
      path: req.path,
      method: req.method,
      user_id: (req as Request & { user?: { uid?: string } }).user?.uid,
    });
  }

  const body: ApiError = {
    success: false,
    error: {
      code,
      message,
      statusCode,
      ...(env.NODE_ENV !== 'production' && { request_id: requestId }),
    },
  };

  res.status(statusCode).json(body);
}

export function notFoundMiddleware(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError('NOT_FOUND', `Route ${req.method} ${req.path} not found.`, 404));
}
