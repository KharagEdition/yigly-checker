/**
 * Database operation timeout wrapper.
 *
 * Adds timeout protection to all Firestore operations to prevent
 * indefinite hangs when database becomes slow.
 */

import { AppError } from '../middleware/error.middleware';
import logger from './logger';

export interface DbTimeoutOptions {
  timeoutMs?: number;
  operation?: string;
}

/**
 * Wraps a database promise with a timeout.
 */
export async function withDbTimeout<T>(
  promise: Promise<T>,
  options: DbTimeoutOptions = {}
): Promise<T> {
  const { timeoutMs = 5000, operation = 'database' } = options;

  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new AppError(
            'DATABASE_TIMEOUT',
            `${operation} operation timed out after ${timeoutMs}ms`,
            504
          )),
          timeoutMs
        );
      }),
    ]);
  } finally {
    // Now on every AI request's path (word usage reserve): don't leave a live timer behind each one.
    clearTimeout(timer);
  }
}

/**
 * Wraps a Firestore transaction with timeout.
 */
export async function withTransactionTimeout<T>(
  transactionFn: () => Promise<T>,
  options: DbTimeoutOptions = {}
): Promise<T> {
  const { timeoutMs = 10000, operation = 'transaction' } = options;

  return withDbTimeout(transactionFn(), { timeoutMs, operation });
}

/**
 * Retry wrapper for transient database errors.
 */
export async function withDbRetry<T>(
  operationFn: () => Promise<T>,
  options: {
    maxRetries?: number;
    retryDelayMs?: number;
    operation?: string;
  } = {}
): Promise<T> {
  const { maxRetries = 3, retryDelayMs = 1000, operation = 'database' } = options;

  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operationFn();
    } catch (err) {
      lastError = err as Error;

      if (!isRetryableError(err as Error) || attempt === maxRetries) {
        throw err;
      }

      logger.warn(`${operation} operation failed, retrying...`, {
        attempt: attempt + 1,
        maxRetries: maxRetries + 1,
        error: (err as Error).message,
      });

      await new Promise(resolve =>
        setTimeout(resolve, retryDelayMs * Math.pow(2, attempt))
      );
    }
  }

  throw lastError;
}

/**
 * Check if an error is retryable (transient network issues, etc.)
 */
function isRetryableError(error: Error): boolean {
  const message = error.message.toLowerCase();

  const retryablePatterns = [
    'deadline exceeded',
    'timeout',
    'network',
    'connection',
    'unavailable',
    'resource exhausted',
    '429',
    '503',
  ];

  return retryablePatterns.some(pattern => message.includes(pattern));
}
