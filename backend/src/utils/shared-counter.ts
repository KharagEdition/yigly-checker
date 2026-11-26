/**
 * Fixed-window counters shared by every dyno, for rate limits and daily caps.
 *
 * In Redis (REDIS_URL, see utils/cache.ts) while it is connected, so the counts survive restarts
 * and deploys (security audit 2026-11-04, BE-25). Without Redis, or while it is down, they fall
 * back to this process's memory: the old behaviour, never a reason to refuse or let through
 * everything.
 */
import crypto from 'crypto';
import type { ClientRateLimitInfo, Options, Store } from 'express-rate-limit';
import { readyClient } from './cache';
import logger from './logger';

const KEY_PREFIX = 'yigly:rl:';

/** Keys hold IPs and uids; Redis only ever sees a hash of them. */
function redisKey(key: string): string {
  return KEY_PREFIX + crypto.createHash('sha256').update(key).digest('base64url').slice(0, 32);
}

/** INCR, and start the window on the first hit (or if a key somehow lost its expiry). */
const INCR_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {count, ttl}
`;

export interface CounterHit {
  /** Hits in the current window, this one included. */
  count: number;
  resetAt: Date;
}

const memory = new Map<string, { count: number; resetAt: number }>();
const MEMORY_MAX_KEYS = 100_000;

function memoryIncrement(key: string, windowMs: number, by: number, now = Date.now()): CounterHit {
  let entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    if (memory.size >= MEMORY_MAX_KEYS) sweepMemory(now);
    entry = { count: 0, resetAt: now + windowMs };
    memory.set(key, entry);
  }
  entry.count = Math.max(0, entry.count + by);
  return { count: entry.count, resetAt: new Date(entry.resetAt) };
}

function sweepMemory(now: number): void {
  for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
  // Still full (a flood of distinct keys): start over rather than grow without bound.
  if (memory.size >= MEMORY_MAX_KEYS) memory.clear();
}

let lastErrorLogAt = 0;
function logRedisError(err: unknown): void {
  const now = Date.now();
  if (now - lastErrorLogAt < 60_000) return;
  lastErrorLogAt = now;
  logger.warn('Shared counter: Redis failed, using memory', { error: (err as Error).message });
}

export const sharedCounter = {
  /** Count one hit on `key` in a window of `windowMs` that starts at the key's first hit. */
  async increment(key: string, windowMs: number): Promise<CounterHit> {
    const client = readyClient();
    if (client) {
      try {
        const [count, ttl] = (await client.eval(INCR_SCRIPT, {
          keys: [redisKey(key)],
          arguments: [String(windowMs)],
        })) as [number, number];
        return { count: Number(count), resetAt: new Date(Date.now() + Number(ttl)) };
      } catch (err) {
        logRedisError(err);
      }
    }
    return memoryIncrement(key, windowMs, 1);
  },

  /** Take back one hit (express-rate-limit's skipFailedRequests and friends). */
  async decrement(key: string): Promise<void> {
    const client = readyClient();
    if (client) {
      try {
        await client.decr(redisKey(key));
        return;
      } catch (err) {
        logRedisError(err);
      }
    }
    const entry = memory.get(key);
    if (entry) entry.count = Math.max(0, entry.count - 1);
  },

  async reset(key: string): Promise<void> {
    memory.delete(key);
    const client = readyClient();
    if (!client) return;
    try {
      await client.del(redisKey(key));
    } catch (err) {
      logRedisError(err);
    }
  },

  /** Tests only: forget every in-memory count. */
  clearMemory(): void {
    memory.clear();
  },
};

/**
 * An express-rate-limit store on the shared counter. Each limiter needs its own instance with a
 * distinct `name` (express-rate-limit refuses a store used by two limiters).
 */
export class SharedCounterStore implements Store {
  windowMs = 60_000;
  /** Counts are shared across processes when Redis is up. */
  localKeys = false;
  /**
   * The namespace of this store's counts. Must be public: express-rate-limit compares class name +
   * prefix + key to spot a double count, so without it two per-IP limiters on one request looked
   * like one counter hit twice (ERR_ERL_DOUBLE_COUNT).
   */
  readonly prefix: string;

  constructor(name: string) {
    this.prefix = `${name}:`;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private key(key: string): string {
    return this.prefix + key;
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const hit = await sharedCounter.increment(this.key(key), this.windowMs);
    return { totalHits: hit.count, resetTime: hit.resetAt };
  }

  async decrement(key: string): Promise<void> {
    await sharedCounter.decrement(this.key(key));
  }

  async resetKey(key: string): Promise<void> {
    await sharedCounter.reset(this.key(key));
  }
}
