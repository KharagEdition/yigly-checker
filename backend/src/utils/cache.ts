/**
 * Smart Redis cache utility for AI responses.
 *
 * Provides intelligent caching for AI services with:
 * - Automatic cache key generation
 * - Service-specific TTL configuration (1 hour for all services)
 * - Graceful degradation (continues working without Redis)
 * - Hit/miss metrics for monitoring
 * - Smart deduplication of in-flight requests
 *
 * The cache holds users' text (the corrected text is the user's text) at a third party, shared by
 * every user, so (security audit 2026-11-04, DATA-6):
 * - keys are HMAC-SHA256 under a server secret (CACHE_KEY_SECRET), so a Redis dump cannot be
 *   matched to a guessed text without the secret, and nobody outside the server can compute a key;
 * - values are encrypted with AES-256-GCM under a key derived from the same secret, bound to their
 *   key, so a leaked REDIS_URL reads nothing;
 * - entries live 1 hour, not 6;
 * - without CACHE_KEY_SECRET the cache stays off.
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
 * One hour: most hits are the same text checked again soon after (a re-check, the keyboard asking
 * twice), and every extra hour is another hour of users' text held at a third party (DATA-6).
 */
const DEFAULT_TTL_SECONDS = 3600;
const CACHE_TTL: Record<string, number> = {
  grammar: DEFAULT_TTL_SECONDS,
  tone: DEFAULT_TTL_SECONDS,
  translation: DEFAULT_TTL_SECONDS,
  humanize: DEFAULT_TTL_SECONDS,
};

/** Bump to orphan every existing entry (new key and value format). */
const CACHE_FORMAT = 'v2';

/**
 * Keys for the cache, derived from CACHE_KEY_SECRET (HKDF, one key per use). Without the secret
 * a random per-process key is used: keys stay consistent, but initCache keeps the cache off, so
 * nothing is ever written under it.
 */
let derivedKeys: { hmac: Buffer; aes: Buffer } | null = null;
function cacheKeys(): { hmac: Buffer; aes: Buffer } {
  if (derivedKeys) return derivedKeys;
  const secret = env.CACHE_KEY_SECRET ? Buffer.from(env.CACHE_KEY_SECRET, 'utf8') : crypto.randomBytes(32);
  const derive = (info: string) => Buffer.from(crypto.hkdfSync('sha256', secret, Buffer.alloc(0), info, 32));
  derivedKeys = { hmac: derive(`yigly-cache-key-${CACHE_FORMAT}`), aes: derive(`yigly-cache-value-${CACHE_FORMAT}`) };
  return derivedKeys;
}

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** AES-256-GCM, with the cache key as associated data so a value cannot be moved to another key. */
export function encryptCacheValue(key: string, plaintext: string): string {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', cacheKeys().aes, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(key, 'utf8'));
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

/** The plaintext, or null when the value was not written by us under this key and secret. */
export function decryptCacheValue(key: string, stored: string): string | null {
  try {
    const raw = Buffer.from(stored, 'base64');
    if (raw.length < IV_BYTES + TAG_BYTES) return null;
    // Only full 16-byte tags: a shorter tag is far easier to forge (GCM accepts 4 to 16 bytes).
    const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    if (tag.length !== TAG_BYTES) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', cacheKeys().aes, raw.subarray(0, IV_BYTES), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(Buffer.from(key, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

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

  if (!env.CACHE_KEY_SECRET) {
    logger.warn('CACHE_KEY_SECRET not set - cache disabled (it would hold user text unencrypted)');
    return;
  }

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
 * HMAC-SHA256 of the sorted parameters under the server's key: consistent for the same request,
 * and impossible to compute (or to match to a text) without CACHE_KEY_SECRET.
 */
export function generateCacheKey(service: string, params: Record<string, unknown>): string {
  const sortedParams = Object.keys(params)
    .sort()
    .reduce((acc, key) => ({ ...acc, [key]: params[key] }), {});

  const hash = crypto
    .createHmac('sha256', cacheKeys().hmac)
    .update(`${service}
${JSON.stringify(sortedParams)}`)
    .digest('hex');

  return `${service}:${CACHE_FORMAT}:${hash}`;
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
    const stored = await client.get(key);
    const data = stored ? decryptCacheValue(key, stored) : null;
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
    const ttl = service ? CACHE_TTL[service] ?? DEFAULT_TTL_SECONDS : DEFAULT_TTL_SECONDS;
    await client.setEx(key, ttl, encryptCacheValue(key, JSON.stringify(value)));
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
 * @param options.bypass - Neither read nor write the cache (and no deduplication): for requests
 *   that must be new ("3 more" tone versions) or hold one user's own data (a custom-voice sample)
 * @returns Cached or computed result
 */
export async function withCache<T>(
  service: string,
  params: Record<string, unknown>,
  fn: () => Promise<T>,
  options: { bypass?: boolean } = {},
): Promise<T> {
  if (options.bypass) return fn();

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
