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
import { getModelChain, getOpenRouterRouting, getPrimaryModel, isEnglishChainActive, isTibetanChainActive, tibetanPrimaryHosts, tibetanTranslationModel } from '../../src/config/model-routing';
import { planChainCalls } from '../../src/utils/ai-executor';
import { getAiModelInfo } from '../../src/utils/ai-executor';
import type { AiTask } from '../../src/config/models';

const CHAIN_MODELS = ['inclusionai/ling-3.0-flash', 'deepseek/deepseek-v4-flash', 'deepseek/deepseek-v4.1-flash', 'gemini-2.5-flash-lite'];
const TIBETAN_MODELS = ['deepseek/deepseek-v4.1-flash-1017', 'deepseek/deepseek-v4.1-flash', 'tencent/hy3', 'gemini-2.5-flash-lite'];

describe('model routing', () => {
  const original = {
    key: env.OPENROUTER_API_KEY,
    gemini: env.GEMINI_API_KEY,
    enabled: env.AI_ENGLISH_CHAIN_ENABLED,
    tibetan: env.AI_TIBETAN_CHAIN_ENABLED,
  };

  beforeEach(() => {
    env.OPENROUTER_API_KEY = 'test-openrouter-key';
    env.GEMINI_API_KEY = 'test-gemini-key';
    env.AI_ENGLISH_CHAIN_ENABLED = true;
    env.AI_TIBETAN_CHAIN_ENABLED = true;
  });

  afterAll(() => {
    env.OPENROUTER_API_KEY = original.key;
    env.GEMINI_API_KEY = original.gemini;
    env.AI_ENGLISH_CHAIN_ENABLED = original.enabled;
    env.AI_TIBETAN_CHAIN_ENABLED = original.tibetan;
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

  describe('Tibetan', () => {
    it('uses the Tibetan chain: DeepSeek 1017, DeepSeek v4.1, hy3, then Gemini', () => {
      const chain = getModelChain('grammar', 'bo');
      expect(chain?.map(s => s.model)).toEqual(TIBETAN_MODELS);
      expect(chain?.map(s => s.attempts)).toEqual([1, 1, 1, 1]);
    });

    it('starts with deepseek-v4.1-flash-1017', () => {
      expect(getPrimaryModel('grammar', 'bo')).toBe('deepseek/deepseek-v4.1-flash-1017');
      expect(getAiModelInfo('grammar', 'bo')).toEqual({ model: 'deepseek/deepseek-v4.1-flash-1017', provider: 'openrouter' });
    });

    it('drops the Gemini step when there is no Gemini key', () => {
      env.GEMINI_API_KEY = undefined;
      expect(getModelChain('grammar', 'bo')?.map(s => s.model)).toEqual(TIBETAN_MODELS.slice(0, 3));
    });

    it.each(['tone', 'humanize', 'translation'] as AiTask[])('task %s uses the same chain', task => {
      expect(getModelChain(task, 'bo')?.map(s => s.model)).toEqual(TIBETAN_MODELS);
      expect(getPrimaryModel(task, 'bo')).toBe('deepseek/deepseek-v4.1-flash-1017');
    });

    it.each(['content', 'general'] as AiTask[])('task %s keeps the default model', task => {
      expect(getModelChain(task, 'bo')).toBeNull();
    });

    it('AI_TIBETAN_CHAIN_ENABLED=false is a kill switch (English is not affected)', () => {
      env.AI_TIBETAN_CHAIN_ENABLED = false;
      expect(isTibetanChainActive()).toBe(false);
      expect(getModelChain('grammar', 'bo')).toBeNull();
      expect(getAiModelInfo('grammar', 'bo')).toEqual({ model: 'gemini-2.5-flash-lite', provider: 'gemini' });
      expect(getModelChain('grammar', 'en')?.map(s => s.model)).toEqual(CHAIN_MODELS);
    });

    it('is off without an OpenRouter key', () => {
      env.OPENROUTER_API_KEY = undefined;
      expect(getModelChain('grammar', 'bo')).toBeNull();
    });
  });

  describe('everything else keeps the default model (Gemini)', () => {
    it.each(['fr', 'es', 'zh', 'hi', 'unknown', undefined])('language %s', language => {
      expect(getModelChain('grammar', language)).toBeNull();
    });

    it.each(['translation', 'content', 'general'] as AiTask[])('task %s, even for English', task => {
      expect(getModelChain(task, 'en')).toBeNull();
    });

    it('no task means no chain', () => {
      expect(getModelChain(undefined, 'en')).toBeNull();
      expect(getModelChain(undefined, 'bo')).toBeNull();
    });

    it('reports the Gemini default when no language is given', () => {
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

  describe('Tibetan primary hosts (AI_TIBETAN_PRIMARY_HOSTS)', () => {
    const originalHosts = env.AI_TIBETAN_PRIMARY_HOSTS;
    afterEach(() => {
      env.AI_TIBETAN_PRIMARY_HOSTS = originalHosts;
    });

    it('is off by default: DeepSeek 1017 keeps its pinned hosts', () => {
      env.AI_TIBETAN_PRIMARY_HOSTS = '';
      expect(tibetanPrimaryHosts()).toEqual([]);
      expect(getOpenRouterRouting('deepseek/deepseek-v4.1-flash-1017')).toEqual({ providerOrder: ['deepinfra/fp8', 'novita/fp8'] });
    });

    it('applies the hosts, in order, to the first model of the Tibetan chain only', () => {
      env.AI_TIBETAN_PRIMARY_HOSTS = 'sail-research/fp4,cohere/fp8,deepinfra/fp8';
      expect(getOpenRouterRouting('deepseek/deepseek-v4.1-flash-1017')).toEqual({ providerOrder: ['sail-research/fp4', 'cohere/fp8', 'deepinfra/fp8'] });
      expect(getOpenRouterRouting('deepseek/deepseek-v4.1-flash')?.providerOrder).toEqual(['deepinfra/fp8', 'novita/fp8', 'siliconflow/fp8']);
      expect(getOpenRouterRouting('inclusionai/ling-3.0-flash')?.providerOrder).toEqual(['antdigital/fp8']);
    });

    it('trims spaces, lowercases, and drops entries that are not host slugs', () => {
      env.AI_TIBETAN_PRIMARY_HOSTS = ' Cohere/FP8 , ,deepinfra/fp8/flex, bad host, ../x, a/b/c/d';
      expect(tibetanPrimaryHosts()).toEqual(['cohere/fp8', 'deepinfra/fp8/flex']);
    });

    it('falls back to the pinned hosts when every entry is invalid', () => {
      env.AI_TIBETAN_PRIMARY_HOSTS = 'not a host';
      expect(getOpenRouterRouting('deepseek/deepseek-v4.1-flash-1017')?.providerOrder).toEqual(['deepinfra/fp8', 'novita/fp8']);
    });

    it('does not change which model answers', () => {
      env.AI_TIBETAN_PRIMARY_HOSTS = 'cohere/fp8';
      expect(getModelChain('grammar', 'bo')?.map(s => s.model)).toEqual(TIBETAN_MODELS);
    });
  });
  describe('Tibetan translation model (AI_TIBETAN_TRANSLATION_MODEL)', () => {
    const originalModel = env.AI_TIBETAN_TRANSLATION_MODEL;
    afterEach(() => {
      env.AI_TIBETAN_TRANSLATION_MODEL = originalModel;
    });

    it('is off by default: Tibetan translation keeps the Tibetan chain', () => {
      env.AI_TIBETAN_TRANSLATION_MODEL = '';
      expect(tibetanTranslationModel()).toBeNull();
      expect(getModelChain('translation', 'bo')?.map(s => s.model)).toEqual(TIBETAN_MODELS);
      expect(getPrimaryModel('translation', 'bo')).toBe('deepseek/deepseek-v4.1-flash-1017');
    });

    it('puts the model first for Tibetan translation, the Tibetan chain behind it', () => {
      env.AI_TIBETAN_TRANSLATION_MODEL = ' google/gemini-3.1-flash-lite ';
      expect(tibetanTranslationModel()).toBe('google/gemini-3.1-flash-lite');
      const chain = getModelChain('translation', 'bo')!;
      expect(chain.map(s => s.model)).toEqual(['google/gemini-3.1-flash-lite', ...TIBETAN_MODELS]);
      expect(getPrimaryModel('translation', 'bo')).toBe('google/gemini-3.1-flash-lite');
      // Within the 3-call cap: the new model, DeepSeek 1017, then the last resort on another provider.
      expect(planChainCalls(chain).map(c => c.model)).toEqual(['google/gemini-3.1-flash-lite', 'deepseek/deepseek-v4.1-flash-1017', 'gemini-2.5-flash-lite']);
      expect(getOpenRouterRouting('google/gemini-3.1-flash-lite')?.providerOrder).toEqual(['google-ai-studio', 'google-vertex/global']);
    });

    it('changes nothing else: Tibetan grammar, English, other languages', () => {
      env.AI_TIBETAN_TRANSLATION_MODEL = 'google/gemini-3.1-flash-lite';
      expect(getModelChain('grammar', 'bo')?.map(s => s.model)).toEqual(TIBETAN_MODELS);
      expect(getModelChain('tone', 'bo')?.map(s => s.model)).toEqual(TIBETAN_MODELS);
      expect(getModelChain('translation', 'en')).toBeNull();
      expect(getModelChain('translation', 'fr')).toBeNull();
    });

    it('is ignored when the model is unknown, cannot translate, or has no key', () => {
      for (const id of ['google/not-a-model', 'inclusionai/ling-3.0-flash', 'gemini-pro; drop']) {
        env.AI_TIBETAN_TRANSLATION_MODEL = id;
        expect(tibetanTranslationModel()).toBeNull();
        expect(getModelChain('translation', 'bo')?.map(s => s.model)).toEqual(TIBETAN_MODELS);
      }
      env.AI_TIBETAN_TRANSLATION_MODEL = 'google/gemini-3.1-flash-lite';
      env.OPENROUTER_API_KEY = '';
      expect(tibetanTranslationModel()).toBeNull();
    });

    it('a model that is already in the chain is not tried twice', () => {
      env.AI_TIBETAN_TRANSLATION_MODEL = 'tencent/hy3';
      expect(getModelChain('translation', 'bo')?.map(s => s.model)).toEqual(['tencent/hy3', 'deepseek/deepseek-v4.1-flash-1017', 'deepseek/deepseek-v4.1-flash', 'gemini-2.5-flash-lite']);
    });

    it('does not override the Tibetan chain kill switch', () => {
      env.AI_TIBETAN_TRANSLATION_MODEL = 'google/gemini-3.1-flash-lite';
      env.AI_TIBETAN_CHAIN_ENABLED = false;
      expect(getModelChain('translation', 'bo')).toBeNull();
    });
  });
});
