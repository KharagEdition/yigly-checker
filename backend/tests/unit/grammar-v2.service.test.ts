/**
 * Grammar v2 service tests — verifies the experimental analyze pipeline reuses
 * the core and adds engine + summary metadata. AI provider is mocked.
 */

import { grammarV2Service } from '../../src/modules/grammar/grammar-v2.service';

const mockInvoke = jest.fn();

jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(() => ({ invoke: mockInvoke, stream: jest.fn(), model: {} })),
  getAiProviderForTask: jest.fn(() => ({ invoke: mockInvoke, stream: jest.fn(), model: {} })),
  getAiProviderForModel: jest.fn(() => ({ invoke: mockInvoke, stream: jest.fn(), model: {} })),
  initAiProvider: jest.fn(),
  resetAiProvider: jest.fn(),
}));

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

jest.mock('../../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    AI_PROVIDER: 'gemini',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
    OPENAI_MODEL: 'gpt-4o',
    ANTHROPIC_MODEL: 'claude-opus-4-6',
    AI_FALLBACK_ENABLED: false,
    LANGUAGETOOL_ENABLED: false,
    LANGUAGETOOL_API_URL: 'https://lt.example.com',
  },
}));

describe('grammarV2Service.analyze()', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns engine, summary and corrections for English', async () => {
    mockInvoke.mockResolvedValueOnce(JSON.stringify({
      fixed_text: 'I like my cat.',
      honorific_register: 'unknown',
    }));

    const result = await grammarV2Service.analyze({ text: 'i like my ct', language: 'en' });

    expect(result.engine).toBe('llm+diff');
    expect(result.corrected).toBe('I like my cat.');
    expect(result.summary.total).toBe(result.corrections.length);
    // i→I (grammar), ct→cat (spelling), ∅→. (punctuation)
    expect(result.summary.byType.grammar).toBeGreaterThanOrEqual(1);
    expect(result.summary.byType.spelling).toBeGreaterThanOrEqual(1);
    expect(result.summary.byType.punctuation).toBeGreaterThanOrEqual(1);
    for (const c of result.corrections) {
      expect('i like my ct'.slice(c.start_index, c.end_index)).toBe(c.original);
    }
  });

  it('reports isCorrect with an empty summary for clean text', async () => {
    mockInvoke.mockResolvedValueOnce(JSON.stringify({ fixed_text: 'Hello', honorific_register: 'unknown' }));
    const result = await grammarV2Service.analyze({ text: 'Hello', language: 'en' });
    expect(result.isCorrect).toBe(true);
    expect(result.summary.total).toBe(0);
  });
});
