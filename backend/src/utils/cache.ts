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

/**
 * Initialize Redis connection (called once on startup)
 */
export async function initCache(): Promise<void> {
  if (!env.REDIS_URL) {
    logger.info('Redis URL not configured - cache disabled');
    return;
  }

  if (redisClient) return;

  try {
    // Trim whitespace and detect Upstash
    let redisUrl = env.REDIS_URL.trim();
    const isUpstash = redisUrl.includes('upstash.io');

    // Convert redis:// to rediss:// for Upstash (requires TLS)
    if (isUpstash && !redisUrl.startsWith('rediss://')) {
      redisUrl = redisUrl.replace('redis://', 'rediss://');
    }

    // Create client with proper socket configuration
    if (isUpstash) {
      redisClient = createClient({
        url: redisUrl,
        socket: { tls: true },
      }) as RedisClient;
    } else {
      redisClient = createClient({ url: redisUrl }) as RedisClient;
    }

    redisClient.on('error', (err) => {
      logger.error('Redis client error', { error: err.message });
      metrics.errors++;
    });

    await redisClient.connect();
    logger.info('Redis cache initialized', {
      provider: isUpstash ? 'upstash' : 'redis',
      tls_enabled: isUpstash,
    });
  } catch (err) {
    logger.error('Failed to initialize Redis cache', { error: (err as Error).message });
    // Don't throw - allow app to start without cache (graceful degradation)
    redisClient = null;
  }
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
  if (!redisClient) {
    metrics.misses++;
    return null;
  }

  try {
    const data = await redisClient.get(key);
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
  if (!redisClient) return;

  try {
    const ttl = service ? CACHE_TTL[service] ?? 21600 : 21600;
    await redisClient.setEx(key, ttl, JSON.stringify(value));
  } catch (err) {
    logger.warn('Cache set failed', { key, error: (err as Error).message });
    metrics.errors++;
  }
}

/**
 * Delete cached value.
 */
export async function cacheDel(key: string): Promise<void> {
  if (!redisClient) return;

  try {
    await redisClient.del(key);
  } catch (err) {
    logger.warn('Cache delete failed', { key, error: (err as Error).message });
    metrics.errors++;
  }
}

/**
 * Check if cache is available.
 */
export function isCacheAvailable(): boolean {
  return redisClient?.isOpen ?? false;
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
