/**
 * Routing decisions: which requests get the English model chain and which keep the default model.
 */

// Mock Firebase to prevent real initialization in tests
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

import { env } from '../../src/config/env';
import { getModelChain, getPrimaryModel, isEnglishChainActive } from '../../src/config/model-routing';
import { getAiModelInfo } from '../../src/utils/ai-executor';
import type { AiTask } from '../../src/config/models';

const CHAIN_MODELS = ['inclusionai/ling-3.0-flash', 'deepseek/deepseek-v4-flash', 'deepseek/deepseek-v4.1-flash', 'gemini-2.5-flash-lite'];

describe('model routing', () => {
  const original = { key: env.OPENROUTER_API_KEY, enabled: env.AI_ENGLISH_CHAIN_ENABLED, gemini: env.GEMINI_API_KEY };

  beforeEach(() => {
    env.OPENROUTER_API_KEY = 'test-openrouter-key';
    env.AI_ENGLISH_CHAIN_ENABLED = true;
    env.GEMINI_API_KEY = 'test-gemini-key';
  });

  afterAll(() => {
    env.OPENROUTER_API_KEY = original.key;
    env.AI_ENGLISH_CHAIN_ENABLED = original.enabled;
    env.GEMINI_API_KEY = original.gemini;
  });

  describe('English grammar, tone and humanize', () => {
    it.each(['grammar', 'tone', 'humanize'] as AiTask[])('%s uses the English chain', task => {
      const chain = getModelChain(task, 'en');
      expect(chain?.map(s => s.model)).toEqual(CHAIN_MODELS);
      expect(chain?.map(s => s.attempts)).toEqual([1, 2, 1, 1]);
    });

    it('starts with ling-3.0-flash', () => {
      expect(getPrimaryModel('grammar', 'en')).toBe('inclusionai/ling-3.0-flash');
      expect(getAiModelInfo('tone', 'en')).toEqual({ model: 'inclusionai/ling-3.0-flash', provider: 'openrouter' });
    });

    it('ends with Gemini, the last resort for when OpenRouter itself is failing', () => {
      const chain = getModelChain('grammar', 'en');
      expect(chain?.[chain.length - 1]).toEqual({ model: 'gemini-2.5-flash-lite', attempts: 1 });
    });

    it('has no last resort when the Gemini key is missing (the real error is kept, not a confusing one)', () => {
      env.GEMINI_API_KEY = undefined;
      expect(getModelChain('grammar', 'en')?.map(s => s.model)).toEqual(CHAIN_MODELS.slice(0, 3));
    });

    it('returns a copy, so a caller cannot change the shared chain', () => {
      const chain = getModelChain('grammar', 'en');
      chain?.pop();
      chain![0].attempts = 99;
      expect(getModelChain('grammar', 'en')?.map(s => s.attempts)).toEqual([1, 2, 1, 1]);
    });
  });

  describe('everything else keeps the default model (Gemini)', () => {
    it.each(['bo', 'fr', 'es', 'zh', 'hi', 'unknown', undefined])('language %s', language => {
      expect(getModelChain('grammar', language)).toBeNull();
    });

    it.each(['translation', 'content', 'general'] as AiTask[])('task %s, even for English', task => {
      expect(getModelChain(task, 'en')).toBeNull();
    });

    it('no task means no chain', () => {
      expect(getModelChain(undefined, 'en')).toBeNull();
    });

    it('reports the Gemini default as the model for Tibetan', () => {
      expect(getPrimaryModel('grammar', 'bo')).toBe('gemini-2.5-flash-lite');
      expect(getAiModelInfo('grammar', 'bo')).toEqual({ model: 'gemini-2.5-flash-lite', provider: 'gemini' });
      expect(getAiModelInfo('grammar')).toEqual({ model: 'gemini-2.5-flash-lite', provider: 'gemini' });
    });
  });

  describe('switches', () => {
    it('is off without an OpenRouter key, so the app keeps working on Gemini', () => {
      env.OPENROUTER_API_KEY = undefined;
      expect(isEnglishChainActive()).toBe(false);
      expect(getModelChain('grammar', 'en')).toBeNull();
      expect(getAiModelInfo('grammar', 'en').model).toBe('gemini-2.5-flash-lite');
    });

    it('AI_ENGLISH_CHAIN_ENABLED=false is a kill switch', () => {
      env.AI_ENGLISH_CHAIN_ENABLED = false;
      expect(isEnglishChainActive()).toBe(false);
      expect(getModelChain('grammar', 'en')).toBeNull();
    });

    it('is on when enabled and a key exists', () => {
      expect(isEnglishChainActive()).toBe(true);
    });
  });
});
