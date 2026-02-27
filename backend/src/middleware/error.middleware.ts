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
  const isDevelopment = env.NODE_ENV === 'development';

  let code = 'INTERNAL_ERROR';
  let statusCode = 500;
  let message = 'An unexpected error occurred.';

  if (err instanceof AppError) {
    code = err.code;
    statusCode = err.statusCode;
    message = err.message;
  } else {
    // For non-AppError exceptions, extract more details
    const isProduction = env.NODE_ENV === 'production';

    // Collect error properties safely
    const errorProps: Record<string, unknown> = {
      name: err.name,
      message: err.message,
      constructor: err.constructor?.name,
    };

    // Include any additional properties from the error object
    const errObj = err as unknown as Record<string, unknown>;
    Object.keys(errObj).forEach(key => {
      if (key !== 'stack') {
        const value = errObj[key];
        if (value !== undefined) {
          errorProps[key] = value;
        }
      }
    });

    // Log full error details for debugging
    logger.error('Unhandled server error - FULL DETAILS', {
      request_id: requestId,
      error: {
        name: err.name,
        message: err.message,
        constructor: err.constructor?.name,
        stack: err.stack,
        ...errorProps,
      },
      request: {
        path: req.path,
        method: req.method,
        headers: isProduction ? undefined : req.headers,
        query: req.query,
        body: isProduction ? undefined : (req.body ? JSON.stringify(req.body).slice(0, 500) : undefined),
      },
      user_id: (req as Request & { user?: { uid?: string } }).user?.uid,
    });

    // Use actual error message in development, generic in production
    if (!isProduction) {
      message = err.message || message;
    }
  }

  // Extract additional error details for development
  const errorDetails: Record<string, unknown> = {
    request_id: requestId,
    error_code: code,
    status_code: statusCode,
    message,
    path: req.path,
    method: req.method,
    user_id: (req as Request & { user?: { uid?: string } }).user?.uid,
  };

  // Add raw error details in development
  if (isDevelopment) {
    errorDetails.error_name = err.name;
    errorDetails.raw_message = err.message;
    errorDetails.stack = err.stack;

    // Log request body for debugging (sanitize sensitive fields)
    if (req.body && Object.keys(req.body).length > 0) {
      const sanitizedBody = { ...req.body };
      // Remove sensitive fields
      delete sanitizedBody.password;
      delete sanitizedBody.token;
      delete sanitizedBody.apiKey;
      delete sanitizedBody.api_key;
      errorDetails.body = sanitizedBody;
    }

    // Log query params
    if (req.query && Object.keys(req.query).length > 0) {
      errorDetails.query = req.query;
    }
  }

  // Log all errors with request ID
  if (statusCode >= 500) {
<<<<<<< Updated upstream
    logger.error('Server error', errorDetails);
  } else {
    logger.warn('Client error', errorDetails);
=======
    logger.error('Server error response', {
      request_id: requestId,
      error_code: code,
      status_code: statusCode,
      message,
      path: req.path,
      method: req.method,
      user_id: (req as Request & { user?: { uid?: string } }).user?.uid,
    });
  } else {
    logger.warn('Client error response', {
      request_id: requestId,
      error_code: code,
      status_code: statusCode,
      message,
      path: req.path,
      method: req.method,
      user_id: (req as Request & { user?: { uid?: string } }).user?.uid,
    });
>>>>>>> Stashed changes
  }

  const body: ApiError = {
    success: false,
    error: {
      code,
      message,
      statusCode,
      // Always include request_id for easier debugging
      request_id: requestId,
    },
  };

  // Add additional debug info in development
  if (isDevelopment) {
    body.error.stack = err.stack;
  }

  res.status(statusCode).json(body);
}

export function notFoundMiddleware(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError('NOT_FOUND', `Route ${req.method} ${req.path} not found.`, 404));
}
