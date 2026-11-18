/**
 * Concurrency control utilities.
 *
 * Limits concurrent AI requests to prevent resource exhaustion and budget overrun.
 */

import { AppError } from '../middleware/error.middleware';
import { customerMessage } from './ai.error';

/** How long a request may wait for a free global AI slot before it is refused (API-4). */
export const AI_QUEUE_MAX_WAIT_MS = 3_000;

export class Semaphore {
  private permits: number;
  private waitQueue: Array<() => void> = [];

  /**
   * @param maxWaitMs when set, a caller that has waited this long for a permit is refused with
   *   503 AI_UNAVAILABLE instead of waiting on (audit 2026-11-17, API-4: the queue had no limit,
   *   so a burst kept requests waiting past the 30 s router cut-off, still charged).
   */
  constructor(permits: number, private readonly maxWaitMs?: number) {
    if (permits <= 0) {
      throw new Error('Semaphore permits must be positive');
    }
    this.permits = permits;
  }

  async acquire(): Promise<void> {
    if (this.permits > 0) {
      this.permits--;
      return;
    }

    return new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waiter = (): void => {
        if (timer) clearTimeout(timer);
        resolve();
      };
      if (this.maxWaitMs !== undefined) {
        timer = setTimeout(() => {
          const i = this.waitQueue.indexOf(waiter);
          if (i >= 0) this.waitQueue.splice(i, 1);
          reject(new AppError('AI_UNAVAILABLE', customerMessage('AI_UNAVAILABLE'), 503));
        }, this.maxWaitMs);
      }
      this.waitQueue.push(waiter);
    });
  }

  release(): void {
    if (this.waitQueue.length > 0) {
      const next = this.waitQueue.shift()!;
      next();
    } else {
      this.permits++;
    }
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await fn();
    } finally {
      this.release();
    }
  }

  available(): number {
    return this.permits;
  }

  waiting(): number {
    return this.waitQueue.length;
  }
}

/**
 * Per-user concurrency limiter.
 */
export class ConcurrencyLimiter {
  private userSemaphores = new Map<string, Semaphore>();
  private readonly maxPerUser: number;

  constructor(maxPerUser: number = 10) {
    this.maxPerUser = maxPerUser;
  }

  private getSemaphore(userId: string): Semaphore {
    if (!this.userSemaphores.has(userId)) {
      this.userSemaphores.set(userId, new Semaphore(this.maxPerUser));
    }
    return this.userSemaphores.get(userId)!;
  }

  async execute<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    const semaphore = this.getSemaphore(userId);
    return semaphore.execute(fn);
  }

  cleanup(): void {
    for (const [userId, semaphore] of this.userSemaphores.entries()) {
      if (semaphore.available() === this.maxPerUser && semaphore.waiting() === 0) {
        this.userSemaphores.delete(userId);
      }
    }
  }
}

/**
 * Global AI request concurrency limiter (max 10 concurrent; a request waits at most
 * AI_QUEUE_MAX_WAIT_MS for a slot, then gets 503 AI_UNAVAILABLE and its words back).
 */
export const aiRequestLimiter = new Semaphore(10, AI_QUEUE_MAX_WAIT_MS);

/**
 * Per-user AI request concurrency limiter (max 5 per user).
 */
export const userAiLimiter = new ConcurrencyLimiter(5);

/**
 * Periodic cleanup of concurrency limiters.
 */
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    userAiLimiter.cleanup();
  }, 300_000); // Every 5 minutes
}
