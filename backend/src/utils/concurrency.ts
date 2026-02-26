/**
 * Concurrency control utilities.
 *
 * Limits concurrent AI requests to prevent resource exhaustion and budget overrun.
 */

export class Semaphore {
  private permits: number;
  private waitQueue: Array<(permit: void) => void> = [];

  constructor(permits: number) {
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

    return new Promise<void>((resolve) => {
      this.waitQueue.push(resolve);
    });
  }

  release(): void {
    if (this.waitQueue.length > 0) {
      const resolve = this.waitQueue.shift()!;
      resolve();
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
 * Global AI request concurrency limiter (max 10 concurrent).
 */
export const aiRequestLimiter = new Semaphore(10);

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
