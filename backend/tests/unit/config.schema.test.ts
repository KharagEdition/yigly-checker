/**
 * Config schema validation tests
 */

// Mock Firebase before importing modules that use it
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {
    collection: jest.fn(),
  },
  initFirebase: jest.fn(),
}));

import { DEFAULT_CONFIG } from '../../src/config/schema';
import { validateConfig } from '../../src/repositories/config.repository';

describe('Config Schema Validation', () => {
  describe('validateConfig', () => {
    it('should accept valid AI config', () => {
      const result = validateConfig({
        ai: {
          provider: 'gemini',
          model: 'gemini-2.5-flash-lite',
          maxTokens: 8192,
          temperature: 0.7,
          topP: 0.9,
          topK: 40,
        },
      });

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject invalid AI provider', () => {
      const result = validateConfig({
        ai: {
          provider: 'invalid' as any,
          model: 'test',
          maxTokens: 1000,
          temperature: 0.5,
          topP: 0.9,
          topK: 40,
        },
      });

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Invalid AI provider: invalid');
    });

    it('should reject temperature outside range', () => {
      const result = validateConfig({
        ai: {
          provider: 'gemini',
          model: 'test',
          maxTokens: 1000,
          temperature: 3, // Invalid: > 2
          topP: 0.9,
          topK: 40,
        },
      });

      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes('temperature'))).toBe(true);
    });

    it('should reject negative maxTokens', () => {
      const result = validateConfig({
        ai: {
          provider: 'gemini',
          model: 'test',
          maxTokens: -100,
          temperature: 0.5,
          topP: 0.9,
          topK: 40,
        },
      });

      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes('maxTokens'))).toBe(true);
    });

    it('should accept valid limits config', () => {
      const result = validateConfig({
        limits: {
          userDailyQuota: 100,
          userRateLimitPerWindow: 20,
          maxConcurrentRequests: 10,
          maxTextLength: 5000,
          maxPromptLength: 2000,
        },
      });

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject negative userDailyQuota', () => {
      const result = validateConfig({
        limits: {
          userDailyQuota: -10,
          userRateLimitPerWindow: 20,
          maxConcurrentRequests: 10,
          maxTextLength: 5000,
          maxPromptLength: 2000,
        },
      });

      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes('userDailyQuota'))).toBe(true);
    });

    it('should accept valid features config', () => {
      const result = validateConfig({
        features: {
          grammar: { enabled: true, languages: [], maxLength: 5000 },
          tone: { enabled: true, languages: [], maxLength: 5000 },
          translation: { enabled: true, languages: [], maxLength: 5000 },
          content: { enabled: true, languages: [], maxLength: 2000 },
        },
      });

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject non-boolean enabled flag', () => {
      const result = validateConfig({
        features: {
          grammar: { enabled: 'true' as any, languages: [], maxLength: 5000 },
          tone: { enabled: true, languages: [], maxLength: 5000 },
          translation: { enabled: true, languages: [], maxLength: 5000 },
          content: { enabled: true, languages: [], maxLength: 2000 },
        },
      });

      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes('grammar.enabled'))).toBe(true);
    });

    it('should accept valid rateLimits config', () => {
      const result = validateConfig({
        rateLimits: {
          windowMs: 60000,
          maxRequests: 60,
          sseMaxRequests: 5,
          userRateLimitMax: 20,
        },
      });

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject rateLimits windowMs less than 1000', () => {
      const result = validateConfig({
        rateLimits: {
          windowMs: 500, // Invalid: < 1000
          maxRequests: 60,
          sseMaxRequests: 5,
          userRateLimitMax: 20,
        },
      });

      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes('windowMs'))).toBe(true);
    });

    it('should accept partial updates (multiple sections)', () => {
      const result = validateConfig({
        ai: {
          provider: 'openai',
          model: 'gpt-4o',
          maxTokens: 8192,
          temperature: 0.7,
          topP: 0.9,
          topK: 40,
        },
        limits: {
          userDailyQuota: 100,
          userRateLimitPerWindow: 20,
          maxConcurrentRequests: 10,
          maxTextLength: 5000,
          maxPromptLength: 2000,
        },
      });

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe('DEFAULT_CONFIG', () => {
    it('should have all required fields', () => {
      expect(DEFAULT_CONFIG).toHaveProperty('ai');
      expect(DEFAULT_CONFIG).toHaveProperty('limits');
      expect(DEFAULT_CONFIG).toHaveProperty('features');
      expect(DEFAULT_CONFIG).toHaveProperty('rateLimits');
      expect(DEFAULT_CONFIG).toHaveProperty('version');
      expect(DEFAULT_CONFIG).toHaveProperty('updatedAt');
      expect(DEFAULT_CONFIG).toHaveProperty('updatedBy');
    });

    it('should have valid AI config', () => {
      expect(DEFAULT_CONFIG.ai.provider).toMatch(/^(gemini|openai|anthropic)$/);
      expect(DEFAULT_CONFIG.ai.maxTokens).toBeGreaterThan(0);
      expect(DEFAULT_CONFIG.ai.temperature).toBeGreaterThanOrEqual(0);
      expect(DEFAULT_CONFIG.ai.temperature).toBeLessThanOrEqual(2);
      expect(DEFAULT_CONFIG.ai.topP).toBeGreaterThanOrEqual(0);
      expect(DEFAULT_CONFIG.ai.topP).toBeLessThanOrEqual(1);
    });

    it('should have valid limits config', () => {
      expect(DEFAULT_CONFIG.limits.userDailyQuota).toBeGreaterThan(0);
      expect(DEFAULT_CONFIG.limits.userRateLimitPerWindow).toBeGreaterThan(0);
      expect(DEFAULT_CONFIG.limits.maxConcurrentRequests).toBeGreaterThan(0);
      expect(DEFAULT_CONFIG.limits.maxTextLength).toBeGreaterThan(0);
      expect(DEFAULT_CONFIG.limits.maxPromptLength).toBeGreaterThan(0);
    });

    it('should have valid features config', () => {
      expect(DEFAULT_CONFIG.features).toHaveProperty('grammar');
      expect(DEFAULT_CONFIG.features).toHaveProperty('tone');
      expect(DEFAULT_CONFIG.features).toHaveProperty('translation');
      expect(DEFAULT_CONFIG.features).toHaveProperty('content');

      Object.values(DEFAULT_CONFIG.features).forEach((feature) => {
        expect(typeof feature.enabled).toBe('boolean');
        expect(Array.isArray(feature.languages)).toBe(true);
        expect(feature.maxLength).toBeGreaterThan(0);
      });
    });

    it('should have valid rateLimits config', () => {
      expect(DEFAULT_CONFIG.rateLimits.windowMs).toBeGreaterThanOrEqual(1000);
      expect(DEFAULT_CONFIG.rateLimits.maxRequests).toBeGreaterThan(0);
      expect(DEFAULT_CONFIG.rateLimits.sseMaxRequests).toBeGreaterThan(0);
      expect(DEFAULT_CONFIG.rateLimits.userRateLimitMax).toBeGreaterThan(0);
    });
  });
});
