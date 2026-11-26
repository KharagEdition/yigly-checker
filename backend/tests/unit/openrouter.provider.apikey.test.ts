/**
 * Regression: the OpenRouter provider must send the OpenRouter key, not OPENAI_API_KEY.
 *
 * Root cause (2026-11-05, PR #137): @langchain/openai went from 0.3 to 0.6, and 0.6 no longer reads
 * the `openAIApiKey` option. It falls back to the OPENAI_API_KEY environment variable, so every
 * OpenRouter call was sent with the OpenAI key (or none), failed with 401, and the English and
 * Tibetan chains ended on Gemini. The other provider test mocks ChatOpenAI, so it could not see this;
 * this one uses the real class.
 */

jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

import { env } from '../../src/config/env';
import { OpenRouterProvider } from '../../src/providers/ai/openrouter.provider';

describe('OpenRouterProvider API key (real ChatOpenAI)', () => {
  const originalKey = env.OPENROUTER_API_KEY;
  const originalOpenAi = process.env.OPENAI_API_KEY;

  afterAll(() => {
    env.OPENROUTER_API_KEY = originalKey;
    if (originalOpenAi === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalOpenAi;
  });

  it('uses the OpenRouter key even when an OpenAI key is set', () => {
    env.OPENROUTER_API_KEY = 'sk-or-test-openrouter';
    process.env.OPENAI_API_KEY = 'sk-test-openai-wrong';

    const provider = new OpenRouterProvider('inclusionai/ling-3.0-flash');

    expect(provider.model.apiKey).toBe('sk-or-test-openrouter');
  });

  it('uses the OpenRouter key when no OpenAI key is set', () => {
    env.OPENROUTER_API_KEY = 'sk-or-test-openrouter';
    delete process.env.OPENAI_API_KEY;

    const provider = new OpenRouterProvider('inclusionai/ling-3.0-flash');

    expect(provider.model.apiKey).toBe('sk-or-test-openrouter');
  });
});
