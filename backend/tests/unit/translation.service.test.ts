/**
 * Translation service unit tests — AI provider is mocked.
 */

import { translationService } from '../../src/modules/translation/translation.service';
import { env } from '../../src/config/env';
import { getAiProviderForModel, getAiProviderForTask } from '../../src/providers/ai/ai.factory';

// Create shared mock at module level
const mockInvoke = jest.fn();

jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(() => ({
    invoke: mockInvoke,
    stream: jest.fn(),
    model: {},
  })),
  getAiProviderForTask: jest.fn(() => ({
    invoke: mockInvoke,
    stream: jest.fn(),
    model: {},
  })),
  getAiProviderForModel: jest.fn(() => ({
    invoke: mockInvoke,
    stream: jest.fn(),
    model: {},
  })),
  initAiProvider: jest.fn(),
  resetAiProvider: jest.fn(),
}));

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

// Mock env to disable AI fallback for error testing
jest.mock('../../src/config/env', () => ({
  env: {
    PORT: '3000',
    NODE_ENV: 'test',
    JWT_SECRET: 'test_jwt_secret_minimum_32_chars_here',
    JWT_ACCESS_EXPIRY: '1h',
    JWT_REFRESH_EXPIRY: '30d',
    FIREBASE_PROJECT_ID: 'test-project',
    AI_PROVIDER: 'gemini',
    GEMINI_API_KEY: 'test-key',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
    OPENAI_API_KEY: 'test-key',
    OPENAI_MODEL: 'gpt-4o',
    ANTHROPIC_API_KEY: 'test-key',
    ANTHROPIC_MODEL: 'claude-opus-4-6',
    NEW_RELIC_LICENSE_KEY: undefined,
    NEW_RELIC_APP_NAME: 'yiglychecker-api',
    NEW_RELIC_ACCOUNT_ID: undefined,
    RATE_LIMIT_WINDOW_MS: '60000',
    RATE_LIMIT_MAX_REQUESTS: '60',
    SSE_RATE_LIMIT_MAX: '5',
    USER_RATE_LIMIT_MAX: '20',
    USER_DAILY_QUOTA: '50',
    CORS_ORIGINS: '*',
    ADMIN_SECRET: undefined,
    REDIS_URL: undefined,
    AI_FALLBACK_ENABLED: false,
  },
}));

const MOCK_TRANSLATION_RESPONSE = JSON.stringify({
  original_text: 'Good morning, how are you?',
  translated_text: 'བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།',
  source_language: 'en',
  target_language: 'bo',
  notes: null,
});

describe('translationService.translate()', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInvoke.mockResolvedValue(MOCK_TRANSLATION_RESPONSE);
  });

  it('translates English to Tibetan and returns structured result', async () => {
    const result = await translationService.translate({
      text: 'Good morning, how are you?',
      sourceLang: 'en',
      targetLang: 'bo',
    });

    expect(result.original).toBe('Good morning, how are you?');
    expect(result.translated).toBe('བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།');
    expect(result.sourceLang).toBe('en');
    expect(result.targetLang).toBe('bo');
    expect(result.notes).toBeNull();
    expect(result.meta.processingTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('auto-detects Tibetan source language', async () => {
    const tibetanResponse = JSON.stringify({
      original_text: 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།',
      translated_text: 'Are you well?',
      source_language: 'bo',
      target_language: 'en',
      notes: null,
    });
    mockInvoke.mockResolvedValueOnce(tibetanResponse);

    const result = await translationService.translate({
      text: 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།',
      sourceLang: 'auto',
      targetLang: 'en',
    });

    expect(result.sourceLang).toBe('bo');
  });

  it('throws AppError with AI_TIMEOUT when provider times out', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('timed out'));
    await expect(
      translationService.translate({ text: 'hello', sourceLang: 'en', targetLang: 'bo' }),
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT', statusCode: 504 });
  });

  it('throws AppError with AI_QUOTA_EXCEEDED on rate limit error', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('429 resource_exhausted'));
    await expect(
      translationService.translate({ text: 'hello', sourceLang: 'en', targetLang: 'bo' }),
    ).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED', statusCode: 429 });
  });

  it('throws AppError with AI_PROVIDER_ERROR on generic failure', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('Something went wrong'));
    await expect(
      translationService.translate({ text: 'hello', sourceLang: 'en', targetLang: 'bo' }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR', statusCode: 502 });
  });

  it('includes notes in result when AI returns them', async () => {
    const withNotes = JSON.stringify({
      original_text: 'Hello',
      translated_text: 'སྐུ་གཟུགས་བདེ་པོ།',
      source_language: 'en',
      target_language: 'bo',
      notes: 'Honorific form used.',
    });
    mockInvoke.mockResolvedValueOnce(withNotes);
    const result = await translationService.translate({ text: 'Hello', sourceLang: 'en', targetLang: 'bo' });
    expect(result.notes).toBe('Honorific form used.');
  });
  it('sends clear language names to the model, not raw codes', async () => {
    await translationService.translate({ text: 'Good morning, how are you?', sourceLang: 'en', targetLang: 'bo' });
    const prompt = JSON.stringify(mockInvoke.mock.calls[0]);
    expect(prompt).toContain('from English into Tibetan');
    expect(prompt).not.toContain('return the text unchanged');
  });

  it('returns same-language text unchanged without calling the AI', async () => {
    const result = await translationService.translate({ text: 'Good morning', sourceLang: 'english', targetLang: 'en' });
    expect(result.translated).toBe('Good morning');
    expect(mockInvoke).not.toHaveBeenCalled();
  });
  it('retries once when a Tibetan translation comes back romanized', async () => {
    mockInvoke
      .mockResolvedValueOnce(JSON.stringify({ translated_text: "bka' drin che", notes: null }))
      .mockResolvedValueOnce(JSON.stringify({ translated_text: 'བཀའ་དྲིན་ཆེ།', notes: null }));
    const result = await translationService.translate({ text: 'Thank you', sourceLang: 'en', targetLang: 'bo' });
    expect(result.translated).toBe('བཀའ་དྲིན་ཆེ།');
    expect(mockInvoke).toHaveBeenCalledTimes(2);
  });
  describe('AI_TIBETAN_TRANSLATION_MODEL', () => {
    const e = env as unknown as Record<string, unknown>;
    afterEach(() => {
      delete e.AI_TIBETAN_TRANSLATION_MODEL;
      delete e.OPENROUTER_API_KEY;
      delete e.AI_TIBETAN_CHAIN_ENABLED;
    });

    it('off (default): English to Tibetan stays on the default model', async () => {
      const result = await translationService.translate({ text: 'Good morning, how are you?', sourceLang: 'en', targetLang: 'bo' });
      expect(getAiProviderForTask).toHaveBeenCalledWith('translation', undefined);
      expect(getAiProviderForModel).not.toHaveBeenCalled();
      expect(result.meta.model).toBe('gemini-2.5-flash-lite');
    });

    it.each([
      ['English to Tibetan', 'Good morning, how are you?', 'en', 'bo'],
      ['Tibetan to English', 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།', 'bo', 'en'],
      ['English to Tibetan named "Tibetan"', 'Good morning', 'english', 'Tibetan'],
    ])('on: %s starts with that model', async (_name, text, sourceLang, targetLang) => {
      e.AI_TIBETAN_TRANSLATION_MODEL = 'google/gemini-3.1-flash-lite';
      e.OPENROUTER_API_KEY = 'test-openrouter-key';
      e.AI_TIBETAN_CHAIN_ENABLED = true;
      const result = await translationService.translate({ text, sourceLang, targetLang });
      expect((getAiProviderForModel as jest.Mock).mock.calls[0][0]).toBe('google/gemini-3.1-flash-lite');
      expect(result.meta.model).toBe('google/gemini-3.1-flash-lite');
      expect(result.meta.provider).toBe('openrouter');
    });

    it('on: other languages are not affected', async () => {
      e.AI_TIBETAN_TRANSLATION_MODEL = 'google/gemini-3.1-flash-lite';
      e.OPENROUTER_API_KEY = 'test-openrouter-key';
      e.AI_TIBETAN_CHAIN_ENABLED = true;
      mockInvoke.mockResolvedValueOnce(JSON.stringify({ translated_text: 'Bonjour', notes: null }));
      await translationService.translate({ text: 'Good morning', sourceLang: 'en', targetLang: 'fr' });
      expect(getAiProviderForModel).not.toHaveBeenCalled();
    });
  });
});
