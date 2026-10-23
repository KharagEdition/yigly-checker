/**
 * Humanize service unit tests — AI provider is mocked.
 */

import { humanizeService, extractRewrite } from '../../src/modules/humanize/humanize.service';
import { humanizeSchema } from '../../src/modules/humanize/humanize.schema';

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

const INPUT = 'Moreover, this tool plays a pivotal role in helping writers navigate the landscape of grammar.';
const OUTPUT = 'This tool helps writers find their way around grammar.';

/** Every string the AI provider was called with, joined (system + human messages). */
function promptSentToModel(): string {
  return JSON.stringify(mockInvoke.mock.calls[0]);
}

describe('humanizeService.humanize()', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInvoke.mockResolvedValue(JSON.stringify({ text: OUTPUT }));
  });

  it('returns the rewritten text with voice, language and meta', async () => {
    const result = await humanizeService.humanize({ text: INPUT, voice: 'natural', language: 'auto' });

    expect(result.original).toBe(INPUT);
    expect(result.humanized).toBe(OUTPUT);
    expect(result.voice).toBe('natural');
    expect(result.language).toBe('en');
    expect(result.meta.processingTimeMs).toBeGreaterThanOrEqual(0);
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('sends the rule set, the language lock and the fenced text to the model', async () => {
    await humanizeService.humanize({ text: INPUT, voice: 'natural', language: 'auto' });
    const prompt = promptSentToModel();

    expect(prompt).toContain('LANGUAGE LOCK');
    expect(prompt).toContain('PATTERNS TO REMOVE');
    expect(prompt).toContain('Never invent details');
    expect(prompt).toContain('Language: en');
    expect(prompt).toContain(INPUT);
  });

  it.each([
    ['natural', 'Warm and everyday'],
    ['scholar', 'Precise and formal'],
    ['storyteller', 'Vivid and flowing'],
    ['concise', 'Short and direct'],
  ] as const)('uses the %s voice description', async (voice, phrase) => {
    await humanizeService.humanize({ text: INPUT, voice, language: 'auto' });
    expect(promptSentToModel()).toContain(phrase);
  });

  it('includes the writing sample only for the custom voice', async () => {
    const sample = 'I keep my sentences short. I like plain words. I say what I mean, then I stop.';
    await humanizeService.humanize({ text: INPUT, voice: 'custom', voiceSample: sample, language: 'auto' });
    expect(promptSentToModel()).toContain(sample);
    expect(promptSentToModel()).toContain('style reference only');

    mockInvoke.mockClear();
    await humanizeService.humanize({ text: INPUT, voice: 'natural', voiceSample: sample, language: 'auto' });
    expect(promptSentToModel()).not.toContain(sample);
  });

  it('detects Tibetan input and passes it as the locked language', async () => {
    const tibetan = 'བོད་ཡིག་འདི་ང་བྲིས་པ་ཡིན། ང་ལ་ཞིབ་བཤེར་བྱེད་རོགས།';
    mockInvoke.mockResolvedValueOnce(JSON.stringify({ text: 'བོད་ཡིག་འདི་ངས་བྲིས་པ་ཡིན།' }));

    const result = await humanizeService.humanize({ text: tibetan, voice: 'scholar', language: 'auto' });

    expect(result.language).toBe('bo');
    expect(promptSentToModel()).toContain('Language: bo');
  });

  it('trims surrounding whitespace from the rewrite', async () => {
    mockInvoke.mockResolvedValueOnce(JSON.stringify({ text: `  ${OUTPUT}\n` }));
    const result = await humanizeService.humanize({ text: INPUT, voice: 'concise', language: 'auto' });
    expect(result.humanized).toBe(OUTPUT);
  });

  it('rejects an empty rewrite as an invalid AI response', async () => {
    mockInvoke.mockResolvedValueOnce(JSON.stringify({ text: '   ' }));
    await expect(
      humanizeService.humanize({ text: INPUT, voice: 'natural', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE', statusCode: 502 });
  });

  it('accepts a plain-text reply (the format the prompt asks for)', async () => {
    mockInvoke.mockResolvedValueOnce(OUTPUT);
    const result = await humanizeService.humanize({ text: INPUT, voice: 'natural', language: 'auto' });
    expect(result.humanized).toBe(OUTPUT);
  });

  it('rejects gibberish before calling the AI', async () => {
    await expect(
      humanizeService.humanize({ text: 'asdkjh qwpoei zxmnbv', voice: 'natural', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'UNINTELLIGIBLE_INPUT', statusCode: 400 });
    expect(mockInvoke).not.toHaveBeenCalled();
  });
});

describe('extractRewrite', () => {
  it.each([
    ['plain text', OUTPUT, OUTPUT],
    ['JSON form', JSON.stringify({ text: OUTPUT }), OUTPUT],
    ['code fence', '```\n' + OUTPUT + '\n```', OUTPUT],
    ['wrapping quotes', `"${OUTPUT}"`, OUTPUT],
    ['chatty preamble', `Here is the rewritten text:\n\n${OUTPUT}`, OUTPUT],
    ['paragraph breaks kept', 'First part.\n\nSecond part.', 'First part.\n\nSecond part.'],
  ])('handles %s', (_label, raw, expected) => {
    expect(extractRewrite(raw)).toBe(expected);
  });
});

describe('humanizeSchema', () => {
  it('defaults the voice to natural', () => {
    const parsed = humanizeSchema.parse({ text: 'Hello there, friend.' });
    expect(parsed.voice).toBe('natural');
    expect(parsed.language).toBe('auto');
  });

  it('rejects an unknown voice', () => {
    expect(humanizeSchema.safeParse({ text: 'Hello', voice: 'pirate' }).success).toBe(false);
  });

  it('requires a 50+ character sample for the custom voice', () => {
    expect(humanizeSchema.safeParse({ text: 'Hello', voice: 'custom' }).success).toBe(false);
    expect(humanizeSchema.safeParse({ text: 'Hello', voice: 'custom', voiceSample: 'Too short.' }).success).toBe(false);
    expect(
      humanizeSchema.safeParse({ text: 'Hello', voice: 'custom', voiceSample: 'x'.repeat(50) }).success,
    ).toBe(true);
  });

  it('rejects text over 3000 characters', () => {
    expect(humanizeSchema.safeParse({ text: 'a'.repeat(3001) }).success).toBe(false);
  });
});
