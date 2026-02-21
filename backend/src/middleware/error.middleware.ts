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
  let code = 'INTERNAL_ERROR';
  let statusCode = 500;
  let message = 'An unexpected error occurred.';

  if (err instanceof AppError) {
    code = err.code;
    statusCode = err.statusCode;
    message = err.message;
  }

  // Log all 5xx errors; 4xx are client errors and expected
  if (statusCode >= 500) {
    logger.error('Unhandled error', {
      code,
      statusCode,
      message,
      path: req.path,
      method: req.method,
      stack: env.NODE_ENV !== 'production' ? err.stack : undefined,
    });
  }

  const body: ApiError = {
    success: false,
    error: {
      code,
      message,
      statusCode,
    },
  };

  res.status(statusCode).json(body);
}

export function notFoundMiddleware(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError('NOT_FOUND', `Route ${req.method} ${req.path} not found.`, 404));
}
