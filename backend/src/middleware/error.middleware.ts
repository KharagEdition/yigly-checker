import type { Request, Response, NextFunction } from 'express';
import type { ApiError } from '../types';
import logger from '../utils/logger';
import { env } from '../config/env';

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  /** Extra fields for the client (e.g. plan limits); sent as error.details. */
  public readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, statusCode: number, details?: Record<string, unknown>) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

/** Headers never written to logs, even in development. */
const SECRET_HEADERS = new Set(['authorization', 'cookie', 'proxy-authorization', 'x-admin-key']);

export function redactHeaders(headers: Request['headers']): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(headers)) {
    out[name] = SECRET_HEADERS.has(name.toLowerCase()) ? '[redacted]' : value;
  }
  return out;
}

export function errorMiddleware(err: Error, req: Request, res: Response, _next: NextFunction): void {
  const requestId = (req as Request & { id?: string }).id || 'unknown';
  const isDevelopment = env.NODE_ENV === 'development';

  let code = 'INTERNAL_ERROR';
  let statusCode = 500;
  // Shown to users when we did not expect the failure: no cause, just the type and a way forward.
  let message = 'Something went wrong on our side. Please try again, or contact support if it keeps happening. (Error type: INTERNAL_ERROR)';

  const bodyError = err as Error & { type?: string; status?: number; expose?: boolean };

  if (err instanceof AppError) {
    code = err.code;
    statusCode = err.statusCode;
    message = err.message;
  } else if (
    bodyError.expose === true &&
    typeof bodyError.status === 'number' &&
    bodyError.status >= 400 &&
    bodyError.status < 500 &&
    typeof bodyError.type === 'string'
  ) {
    // body-parser client errors (bad JSON, too large, compressed body): their status, a fixed message.
    code = 'INVALID_REQUEST_BODY';
    statusCode = bodyError.status;
    message = 'The request body could not be read. Send uncompressed JSON under 1 MB.';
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
        // Headers and body only on a developer's machine (NODE_ENV=test or unset must not log them).
        headers: isDevelopment ? redactHeaders(req.headers) : undefined,
        query: req.query,
        body: isDevelopment && req.body ? JSON.stringify(req.body).slice(0, 500) : undefined,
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
    logger.error('Server error', errorDetails);
  } else {
    logger.warn('Client error', errorDetails);
  }

  const body: ApiError = {
    success: false,
    error: {
      code,
      message,
      statusCode,
      // Always include request_id for easier debugging
      request_id: requestId,
      ...(err instanceof AppError && err.details ? { details: err.details } : {}),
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
