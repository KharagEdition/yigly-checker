/**
 * Smart Redis cache utility for AI responses.
 *
 * Provides intelligent caching for AI services with:
 * - Automatic cache key generation
 * - Service-specific TTL configuration (6 hours for all services)
 * - Graceful degradation (continues working without Redis)
 * - Hit/miss metrics for monitoring
 * - Smart deduplication of in-flight requests
 */

import { createClient, type RedisClientType } from 'redis';
import { env } from '../config/env';
import logger from './logger';
import crypto from 'crypto';

type RedisClient = RedisClientType<Record<string, never>, Record<string, never>>;

let redisClient: RedisClient | null = null;

// Cache metrics (in-memory, for monitoring)
const metrics = {
  hits: 0,
  misses: 0,
  errors: 0,
  get hitRate() { return this.hits + this.misses > 0 ? this.hits / (this.hits + this.misses) : 0; },
};

// In-flight request deduplication
const pendingRequests = new Map<string, Promise<unknown>>();

/**
 * Service-specific cache TTL configuration (in seconds)
 *
 * All AI services use 6 hours TTL for optimal balance between
 * freshness and cost savings.
 */
const CACHE_TTL: Record<string, number> = {
  grammar: 21600,      // 6 hours
  tone: 21600,        // 6 hours
  translation: 21600, // 6 hours
  content: 21600,      // 6 hours
};

/** Give up on Redis at startup after this long and run without the cache. */
const CONNECT_TIMEOUT_MS = 5_000;
/** Log repeated Redis errors at most this often. */
const ERROR_LOG_INTERVAL_MS = 60_000;
let lastErrorLogAt = 0;

/**
 * Initialize Redis connection (called once on startup).
 *
 * If Redis can't be reached within CONNECT_TIMEOUT_MS the cache is disabled
 * for this process: the client is closed (no endless reconnect loop) and every
 * AI call runs uncached instead of waiting on Redis.
 */
export async function initCache(): Promise<void> {
  if (!env.REDIS_URL) {
    logger.info('Redis URL not configured - cache disabled');
    return;
  }

  if (redisClient) return;

  let client: RedisClient | null = null;
  try {
    // Trim whitespace and detect Upstash
    let redisUrl = env.REDIS_URL.trim();
    const isUpstash = redisUrl.includes('upstash.io');

    // Convert redis:// to rediss:// for Upstash (requires TLS)
    if (isUpstash && !redisUrl.startsWith('rediss://')) {
      redisUrl = redisUrl.replace('redis://', 'rediss://');
    }

    client = createClient({
      url: redisUrl,
      // Fail commands immediately while disconnected instead of queueing them;
      // a queued GET would block the AI request until Redis came back.
      disableOfflineQueue: true,
      socket: {
        ...(isUpstash ? { tls: true as const } : {}),
        connectTimeout: CONNECT_TIMEOUT_MS,
        // Back off between reconnects after an outage (max 30s).
        reconnectStrategy: (retries: number) => Math.min(retries * 1_000, 30_000),
      },
    }) as RedisClient;

    client.on('error', (err) => {
      metrics.errors++;
      const now = Date.now();
      if (now - lastErrorLogAt >= ERROR_LOG_INTERVAL_MS) {
        lastErrorLogAt = now;
        logger.error('Redis client error', { error: err.message });
      }
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      client.connect(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`could not connect within ${CONNECT_TIMEOUT_MS}ms`)),
          CONNECT_TIMEOUT_MS,
        );
      }),
    ]).finally(() => clearTimeout(timer));

    redisClient = client;
    logger.info('Redis cache initialized', {
      provider: isUpstash ? 'upstash' : 'redis',
      tls_enabled: isUpstash,
    });
  } catch (err) {
    logger.error('Failed to initialize Redis cache - running without cache', {
      error: (err as Error).message,
    });
    // Stop the reconnect loop; don't throw (graceful degradation).
    if (client) await client.disconnect().catch(() => {});
    redisClient = null;
  }
}

/** The client, only while it can serve commands right now (also used by utils/shared-counter). */
export function readyClient(): RedisClient | null {
  return redisClient?.isReady ? redisClient : null;
}

/**
 * Close Redis connection (called during graceful shutdown)
 */
export async function closeCache(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
      logger.info('Redis cache closed');
    } catch (err) {
      logger.error('Error closing Redis cache', { error: (err as Error).message });
    }
    redisClient = null;
  }
}

/**
 * Generate a cache key from service name and parameters.
 *
 * Uses MD5 hash of sorted parameters for consistent key generation.
 */
export function generateCacheKey(service: string, params: Record<string, unknown>): string {
  const sortedParams = Object.keys(params)
    .sort()
    .reduce((acc, key) => ({ ...acc, [key]: params[key] }), {});

  const hash = crypto
    .createHash('md5')
    .update(JSON.stringify(sortedParams))
    .digest('hex');

  return `${service}:${hash}`;
}

/**
 * Get cached value with metrics tracking.
 */
export async function cacheGet<T>(key: string): Promise<T | null> {
  const client = readyClient();
  if (!client) {
    metrics.misses++;
    return null;
  }

  try {
    const data = await client.get(key);
    if (!data) {
      metrics.misses++;
      return null;
    }

    metrics.hits++;
    return JSON.parse(data) as T;
  } catch (err) {
    logger.warn('Cache get failed', { key, error: (err as Error).message });
    metrics.errors++;
    metrics.misses++;
    return null;
  }
}

/**
 * Set cached value with service-specific TTL.
 */
export async function cacheSet(
  key: string,
  value: unknown,
  service?: string
): Promise<void> {
  const client = readyClient();
  if (!client) return;

  try {
    const ttl = service ? CACHE_TTL[service] ?? 21600 : 21600;
    await client.setEx(key, ttl, JSON.stringify(value));
  } catch (err) {
    logger.warn('Cache set failed', { key, error: (err as Error).message });
    metrics.errors++;
  }
}

/**
 * Delete cached value.
 */
export async function cacheDel(key: string): Promise<void> {
  const client = readyClient();
  if (!client) return;

  try {
    await client.del(key);
  } catch (err) {
    logger.warn('Cache delete failed', { key, error: (err as Error).message });
    metrics.errors++;
  }
}

/**
 * Check if cache is available.
 */
export function isCacheAvailable(): boolean {
  return redisClient?.isReady ?? false;
}

/**
 * Get cache metrics for monitoring.
 */
export function getCacheMetrics() {
  return {
    ...metrics,
    available: isCacheAvailable(),
  };
}

/**
 * Execute a function with caching and request deduplication.
 *
 * This is the primary caching function for AI services:
 * 1. Check cache - return if hit
 * 2. Check for in-flight request - wait if exists
 * 3. Execute function and cache result
 *
 * @template T The result type
 * @param service - Service name for TTL selection
 * @param params - Parameters to generate cache key
 * @param fn - Async function to execute if cache miss
 * @returns Cached or computed result
 */
export async function withCache<T>(
  service: string,
  params: Record<string, unknown>,
  fn: () => Promise<T>
): Promise<T> {
  const cacheKey = generateCacheKey(service, params);

  // Try cache first
  const cached = await cacheGet<T>(cacheKey);
  if (cached) {
    logger.debug(`Cache hit for ${service}`, { key: cacheKey });
    return cached;
  }

  // Check for in-flight request (deduplication)
  if (pendingRequests.has(cacheKey)) {
    logger.debug(`Waiting for in-flight request for ${service}`, { key: cacheKey });
    return pendingRequests.get(cacheKey)! as Promise<T>;
  }

  // Execute and cache
  const promise = fn().then(async (result) => {
    await cacheSet(cacheKey, result, service);
    return result;
  }).finally(() => {
    pendingRequests.delete(cacheKey);
  });

  pendingRequests.set(cacheKey, promise);
  return promise as Promise<T>;
}
