/**
 * Config repository tests
 */

import { configRepository } from '../../src/repositories/config.repository';
import { firestoreDb } from '../../src/config/firebase';

// Mock Firestore
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {
    collection: jest.fn(),
  },
}));

describe('Config Repository', () => {
  const mockDoc = {
    exists: false,
    data: jest.fn(),
    set: jest.fn(),
    update: jest.fn(),
    get: jest.fn(),
  };

  const mockCollection = {
    doc: jest.fn().mockReturnValue(mockDoc),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (firestoreDb.collection as jest.Mock).mockReturnValue(mockCollection);

    // Mock doc.get() to return a resolved promise with the doc itself
    mockDoc.get.mockResolvedValue(mockDoc);
  });

  describe('initialize', () => {
    it('should create default config when document does not exist', async () => {
      mockDoc.exists = false;

      await configRepository.initialize();

      expect(mockDoc.set).toHaveBeenCalledWith(
        expect.objectContaining({
          ai: expect.any(Object),
          limits: expect.any(Object),
          features: expect.any(Object),
          rateLimits: expect.any(Object),
          version: expect.any(Number),
          updatedBy: 'system',
        })
      );
    });

    it('should skip initialization when document exists', async () => {
      mockDoc.exists = true;
      // Mock data() to return a config with tokenLimits
      mockDoc.data.mockReturnValue({
        tokenLimits: {
          defaultTier: 'free',
          tiers: {
            free: { dailyTokens: 500, maxRequestTokens: 500 },
            paid: { dailyTokens: 999999999, maxRequestTokens: 65536 },
          },
          tokenMultiplier: 1.1,
        },
      });

      await configRepository.initialize();

      expect(mockDoc.set).not.toHaveBeenCalled();
    });
  });

  describe('get', () => {
    it('should return config from Firestore', async () => {
      const mockConfig = {
        ai: {
          provider: 'gemini' as const,
          model: 'gemini-2.5-flash-lite',
          maxTokens: 8192,
          temperature: 0.7,
          topP: 0.9,
          topK: 40,
        },
        limits: {
          userDailyQuota: 50,
          userRateLimitPerWindow: 20,
          maxConcurrentRequests: 10,
          maxTextLength: 5000,
          maxPromptLength: 2000,
        },
        features: {
          grammar: { enabled: true, languages: [], maxLength: 5000 },
          tone: { enabled: true, languages: [], maxLength: 5000 },
          translation: { enabled: true, languages: [], maxLength: 5000 },
          content: { enabled: true, languages: [], maxLength: 2000 },
        },
        rateLimits: {
          windowMs: 60000,
          maxRequests: 60,
          sseMaxRequests: 5,
          userRateLimitMax: 20,
        },
        version: 1,
        updatedAt: new Date().toISOString(),
        updatedBy: 'system',
      };

      mockDoc.exists = true;
      mockDoc.data.mockReturnValue(mockConfig);

      const config = await configRepository.get();

      expect(config).toEqual(mockConfig);
    });

    it('should return default config when document does not exist', async () => {
      mockDoc.exists = false;

      const config = await configRepository.get();

      expect(config).toHaveProperty('ai');
      expect(config).toHaveProperty('limits');
      expect(config).toHaveProperty('features');
      expect(config).toHaveProperty('rateLimits');
      expect(config.updatedBy).toBe('system');
    });

    it('should cache config for 5 minutes', async () => {
      mockDoc.exists = true;
      mockDoc.data.mockReturnValue({
        ai: { provider: 'gemini' as const, model: 'test', maxTokens: 1000, temperature: 0.5, topP: 0.9, topK: 40 },
        limits: { userDailyQuota: 50, userRateLimitPerWindow: 20, maxConcurrentRequests: 10, maxTextLength: 5000, maxPromptLength: 2000 },
        features: { grammar: { enabled: true, languages: [], maxLength: 5000 }, tone: { enabled: true, languages: [], maxLength: 5000 }, translation: { enabled: true, languages: [], maxLength: 5000 }, content: { enabled: true, languages: [], maxLength: 2000 } },
        rateLimits: { windowMs: 60000, maxRequests: 60, sseMaxRequests: 5, userRateLimitMax: 20 },
        version: 1,
        updatedAt: new Date().toISOString(),
        updatedBy: 'system',
      });

      // First call
      await configRepository.get();

      // Second call should use cache (no Firestore read)
      const getCallCount = mockCollection.doc.mock.calls.length;
      await configRepository.get();

      expect(mockCollection.doc).toHaveBeenCalledTimes(getCallCount);
    });
  });

  describe('update', () => {
    it('should update config and increment version', async () => {
      const currentConfig = {
        ai: { provider: 'gemini' as const, model: 'test', maxTokens: 1000, temperature: 0.5, topP: 0.9, topK: 40 },
        limits: { userDailyQuota: 50, userRateLimitPerWindow: 20, maxConcurrentRequests: 10, maxTextLength: 5000, maxPromptLength: 2000 },
        features: { grammar: { enabled: true, languages: [], maxLength: 5000 }, tone: { enabled: true, languages: [], maxLength: 5000 }, translation: { enabled: true, languages: [], maxLength: 5000 }, content: { enabled: true, languages: [], maxLength: 2000 } },
        rateLimits: { windowMs: 60000, maxRequests: 60, sseMaxRequests: 5, userRateLimitMax: 20 },
        version: 1,
        updatedAt: new Date().toISOString(),
        updatedBy: 'system',
      };

      mockDoc.exists = true;
      mockDoc.data.mockReturnValue(currentConfig);

      const updates = {
        limits: { userDailyQuota: 100, userRateLimitPerWindow: 20, maxConcurrentRequests: 10, maxTextLength: 5000, maxPromptLength: 2000 },
      };

      await configRepository.update(updates, 'test-admin');

      expect(mockDoc.set).toHaveBeenCalledWith(
        expect.objectContaining({
          ...updates,
          version: 2, // Incremented from 1
          updatedBy: 'test-admin',
          updatedAt: expect.any(String),
        }),
        { merge: true }
      );
    });

    it('should validate updates before saving', async () => {
      const currentConfig = {
        ai: { provider: 'gemini' as const, model: 'test', maxTokens: 1000, temperature: 0.5, topP: 0.9, topK: 40 },
        limits: { userDailyQuota: 50, userRateLimitPerWindow: 20, maxConcurrentRequests: 10, maxTextLength: 5000, maxPromptLength: 2000 },
        features: { grammar: { enabled: true, languages: [], maxLength: 5000 }, tone: { enabled: true, languages: [], maxLength: 5000 }, translation: { enabled: true, languages: [], maxLength: 5000 }, content: { enabled: true, languages: [], maxLength: 2000 } },
        rateLimits: { windowMs: 60000, maxRequests: 60, sseMaxRequests: 5, userRateLimitMax: 20 },
        version: 1,
        updatedAt: new Date().toISOString(),
        updatedBy: 'system',
      };

      mockDoc.exists = true;
      mockDoc.data.mockReturnValue(currentConfig);

      const invalidUpdates = {
        ai: { provider: 'invalid' as any, model: 'test', maxTokens: 1000, temperature: 0.5, topP: 0.9, topK: 40 },
      };

      await expect(configRepository.update(invalidUpdates))
        .rejects
        .toThrow('Invalid configuration');
    });
  });

  describe('reset', () => {
    it('should reset config to defaults', async () => {
      await configRepository.reset('test-admin');

      expect(mockDoc.set).toHaveBeenCalledWith(
        expect.objectContaining({
          updatedBy: 'test-admin',
          version: expect.any(Number),
        })
      );
    });
  });

  describe('getUserDailyQuota (legacy)', () => {
    it('should return user daily quota from config', async () => {
      const mockConfig = {
        ai: { provider: 'gemini' as const, model: 'test', maxTokens: 1000, temperature: 0.5, topP: 0.9, topK: 40 },
        limits: { userDailyQuota: 75, userRateLimitPerWindow: 20, maxConcurrentRequests: 10, maxTextLength: 5000, maxPromptLength: 2000 },
        features: { grammar: { enabled: true, languages: [], maxLength: 5000 }, tone: { enabled: true, languages: [], maxLength: 5000 }, translation: { enabled: true, languages: [], maxLength: 5000 }, content: { enabled: true, languages: [], maxLength: 2000 } },
        rateLimits: { windowMs: 60000, maxRequests: 60, sseMaxRequests: 5, userRateLimitMax: 20 },
        version: 1,
        updatedAt: new Date().toISOString(),
        updatedBy: 'system',
      };

      mockDoc.exists = true;
      mockDoc.data.mockReturnValue(mockConfig);

      const quota = await configRepository.getUserDailyQuota();

      expect(quota).toBe(75);
    });

    it('should return default when config missing', async () => {
      mockDoc.exists = false;

      const quota = await configRepository.getUserDailyQuota();

      expect(quota).toBeGreaterThan(0);
    });
  });

  describe('getAiBudgetLimitUsd (legacy)', () => {
    it('should return default AI budget', async () => {
      const budget = await configRepository.getAiBudgetLimitUsd();

      expect(budget).toBe(10.00);
    });
  });

  describe('invalidate', () => {
    it('should clear the cache', async () => {
      mockDoc.exists = true;
      mockDoc.data.mockReturnValue({
        ai: { provider: 'gemini' as const, model: 'test', maxTokens: 1000, temperature: 0.5, topP: 0.9, topK: 40 },
        limits: { userDailyQuota: 50, userRateLimitPerWindow: 20, maxConcurrentRequests: 10, maxTextLength: 5000, maxPromptLength: 2000 },
        features: { grammar: { enabled: true, languages: [], maxLength: 5000 }, tone: { enabled: true, languages: [], maxLength: 5000 }, translation: { enabled: true, languages: [], maxLength: 5000 }, content: { enabled: true, languages: [], maxLength: 2000 } },
        rateLimits: { windowMs: 60000, maxRequests: 60, sseMaxRequests: 5, userRateLimitMax: 20 },
        version: 1,
        updatedAt: new Date().toISOString(),
        updatedBy: 'system',
      });

      // Populate cache
      await configRepository.get();

      // Reset mock to track new calls
      mockCollection.doc.mockClear();

      // Invalidate
      configRepository.invalidate();

      // Next call should fetch from Firestore again
      await configRepository.get();

      expect(mockCollection.doc).toHaveBeenCalledTimes(1);
    });
  });
});
