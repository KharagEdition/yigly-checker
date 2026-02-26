/**
 * Cache utility tests - simplified and focused
 */

import {
  generateCacheKey,
  initCache,
  closeCache,
  isCacheAvailable,
  getCacheMetrics
} from '../../src/utils/cache';

describe('Cache Utility - Core Functions', () => {
  describe('generateCacheKey', () => {
    it('should generate consistent keys regardless of param order', () => {
      const params1 = { text: 'hello', language: 'en' };
      const params2 = { language: 'en', text: 'hello' };

      const key1 = generateCacheKey('grammar', params1);
      const key2 = generateCacheKey('grammar', params2);

      expect(key1).toBe(key2);
    });

    it('should include service name in key', () => {
      const key = generateCacheKey('tone', { text: 'test' });

      expect(key).toMatch(/^tone:/);
    });

    it('should generate unique keys for different params', () => {
      const key1 = generateCacheKey('grammar', { text: 'hello' });
      const key2 = generateCacheKey('grammar', { text: 'world' });

      expect(key1).not.toBe(key2);
    });

    it('should generate unique keys for different services', () => {
      const params = { text: 'test' };

      const key1 = generateCacheKey('grammar', params);
      const key2 = generateCacheKey('tone', params);

      expect(key1).not.toBe(key2);
    });

    it('should handle nested objects', () => {
      const key = generateCacheKey('translation', {
        text: 'hello world',
        sourceLang: 'en',
        targetLang: 'es',
        options: { formal: true },
      });

      expect(key).toMatch(/^translation:/);
      expect(typeof key).toBe('string');
      expect(key.length).toBeGreaterThan(10);
    });

    it('should handle empty params', () => {
      const key = generateCacheKey('content', {});

      expect(key).toMatch(/^content:/);
    });

    it('should handle special characters in params', () => {
      const key = generateCacheKey('grammar', {
        text: '你好世界！🌍',
        language: 'zh',
      });

      expect(key).toMatch(/^grammar:/);
    });
  });

  describe('getCacheMetrics', () => {
    it('should return initial metrics', () => {
      const metrics = getCacheMetrics();

      expect(metrics).toHaveProperty('hits');
      expect(metrics).toHaveProperty('misses');
      expect(metrics).toHaveProperty('errors');
      expect(metrics).toHaveProperty('available');
      expect(metrics).toHaveProperty('hitRate');
    });

    it('should have initial values of zero', () => {
      const metrics = getCacheMetrics();

      expect(metrics.hits).toBe(0);
      expect(metrics.misses).toBe(0);
      expect(metrics.errors).toBe(0);
      expect(metrics.hitRate).toBe(0);
    });

    it('should calculate hitRate correctly', () => {
      // Note: This tests the calculation, not actual cache hits
      const metrics = getCacheMetrics();

      // 0 / (0 + 0) = 0
      expect(metrics.hitRate).toBe(0);
    });
  });

  describe('Cache integration (with real Redis if available)', () => {
    const originalRedisUrl = process.env.REDIS_URL;

    afterEach(() => {
      // Restore original env
      if (originalRedisUrl) {
        process.env.REDIS_URL = originalRedisUrl;
      }
    });

    it('should initialize without Redis URL', async () => {
      delete process.env.REDIS_URL;

      await expect(initCache()).resolves.not.toThrow();
    });

    it('should close cache gracefully', async () => {
      await expect(closeCache()).resolves.not.toThrow();
    });

    it('should handle isCacheAvailable when Redis not configured', () => {
      delete process.env.REDIS_URL;

      const available = isCacheAvailable();

      expect(available).toBe(false);
    });
  });
});
