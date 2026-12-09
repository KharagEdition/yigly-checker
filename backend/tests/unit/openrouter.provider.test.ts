/**
 * The OpenRouter provider: the request settings that make the cheap English models behave the
 * way the benchmark measured them (pinned host, thinking off, no hidden retries).
 */

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

const constructed: Array<Record<string, unknown>> = [];
const mockInvoke = jest.fn();

jest.mock('@langchain/openai', () => ({
  ChatOpenAI: jest.fn().mockImplementation((fields: Record<string, unknown>) => {
    constructed.push(fields);
    return { invoke: mockInvoke, stream: jest.fn() };
  }),
}));

import { env } from '../../src/config/env';
import { OpenRouterProvider } from '../../src/providers/ai/openrouter.provider';

describe('OpenRouterProvider', () => {
  const original = env.OPENROUTER_API_KEY;

  beforeEach(() => {
    env.OPENROUTER_API_KEY = 'test-openrouter-key';
    constructed.length = 0;
    mockInvoke.mockReset();
  });

  afterAll(() => {
    env.OPENROUTER_API_KEY = original;
  });

  it('refuses to start without an API key', () => {
    env.OPENROUTER_API_KEY = undefined;
    expect(() => new OpenRouterProvider('inclusionai/ling-3.0-flash')).toThrow('OPENROUTER_API_KEY is required');
  });

  it('talks to OpenRouter with the key and the exact model id', () => {
    new OpenRouterProvider('inclusionai/ling-3.0-flash');
    expect(constructed[0]).toMatchObject({
      model: 'inclusionai/ling-3.0-flash',
      apiKey: 'test-openrouter-key',
      configuration: { baseURL: 'https://openrouter.ai/api/v1' },
    });
  });

  it('keeps the benchmark generation settings (temperature 0.1, 4096 tokens)', () => {
    new OpenRouterProvider('inclusionai/ling-3.0-flash');
    expect(constructed[0]).toMatchObject({ temperature: 0.1, maxTokens: 4096 });
  });

  it('makes no hidden retries, so "1 attempt" in the chain means exactly one call', () => {
    new OpenRouterProvider('inclusionai/ling-3.0-flash');
    expect(constructed[0].maxRetries).toBe(0);
  });

  it('switches thinking off and asks for the billed usage', () => {
    new OpenRouterProvider('deepseek/deepseek-v4-flash');
    expect(constructed[0].modelKwargs).toMatchObject({ reasoning: { enabled: false }, usage: { include: true } });
  });

  it.each([
    ['inclusionai/ling-3.0-flash', ['antdigital/fp8']],
    ['deepseek/deepseek-v4-flash', ['deepinfra/fp8', 'siliconflow/fp8']],
    ['deepseek/deepseek-v4.1-flash', ['deepinfra/fp8', 'novita/fp8', 'siliconflow/fp8']],
  ])('pins %s to its host(s) with no fallback to others', (model, hosts) => {
    new OpenRouterProvider(model);
    expect(constructed[0].modelKwargs).toMatchObject({ provider: { order: hosts, allow_fallbacks: false } });
  });

  it('returns the reply text', async () => {
    mockInvoke.mockResolvedValue({ content: '{"fixed_text":"She goes to school."}' });
    const provider = new OpenRouterProvider('inclusionai/ling-3.0-flash');
    await expect(provider.invoke([])).resolves.toBe('{"fixed_text":"She goes to school."}');
  });

  describe('Tibetan chain hosts (AI_TIBETAN_PRIMARY_HOSTS)', () => {
    const originalHosts = env.AI_TIBETAN_PRIMARY_HOSTS;
    afterEach(() => {
      env.AI_TIBETAN_PRIMARY_HOSTS = originalHosts;
    });

    it('sends DeepSeek 1017 to its pinned DeepInfra host when the setting is empty (default)', () => {
      env.AI_TIBETAN_PRIMARY_HOSTS = '';
      new OpenRouterProvider('deepseek/deepseek-v4.1-flash-1017');
      expect(constructed[0].modelKwargs).toMatchObject({ provider: { order: ['deepinfra/fp8', 'novita/fp8'], allow_fallbacks: false } });
    });

    it('sends DeepSeek 1017 to the configured hosts, in order, with no other fallback', () => {
      env.AI_TIBETAN_PRIMARY_HOSTS = 'cohere/fp8, deepinfra/fp8';
      new OpenRouterProvider('deepseek/deepseek-v4.1-flash-1017');
      expect(constructed[0].modelKwargs).toMatchObject({ provider: { order: ['cohere/fp8', 'deepinfra/fp8'], allow_fallbacks: false } });
    });

    it('leaves every other model on its own pinned hosts', () => {
      env.AI_TIBETAN_PRIMARY_HOSTS = 'cohere/fp8';
      new OpenRouterProvider('deepseek/deepseek-v4.1-flash');
      new OpenRouterProvider('tencent/hy3');
      expect(constructed[0].modelKwargs).toMatchObject({ provider: { order: ['deepinfra/fp8', 'novita/fp8', 'siliconflow/fp8'] } });
      expect(constructed[1].modelKwargs).toMatchObject({ provider: { order: ['tencent/fp8'] } });
    });
  });
});
