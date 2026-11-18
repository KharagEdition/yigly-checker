/**
 * Audit 2026-11-17, API-7: the grammar cache key must hold the language the model is chosen by
 * (Tibetan script labelled "en" is routed to the Tibetan models), and each request votes as its user.
 * withCache is spied on; the AI provider is mocked.
 */

const mockInvoke = jest.fn();
const mockWithCache = jest.fn();

jest.mock('../../src/providers/ai/ai.factory', () => {
  const provider = () => ({ invoke: mockInvoke, stream: jest.fn(), model: {} });
  return {
    getAiProvider: jest.fn(provider),
    getAiProviderForTask: jest.fn(provider),
    getAiProviderForModel: jest.fn(provider),
    initAiProvider: jest.fn(),
    resetAiProvider: jest.fn(),
  };
});
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/utils/cache', () => {
  const actual = jest.requireActual('../../src/utils/cache');
  return {
    ...actual,
    withCache: (...a: unknown[]) => mockWithCache(...a),
  };
});

import { grammarService } from '../../src/modules/grammar/grammar.service';

const TIBETAN = 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།';

beforeEach(() => {
  mockInvoke.mockReset().mockResolvedValue(JSON.stringify({ fixed_text: TIBETAN, honorific_register: 'unknown' }));
  mockWithCache.mockReset().mockImplementation((_s: string, _p: unknown, fn: () => Promise<unknown>) => fn());
});

describe('grammar cache key and votes (API-7)', () => {
  it('keys Tibetan script labelled "en" under the routing language "bo"', async () => {
    await grammarService.check({ text: TIBETAN, language: 'en' });
    const [, params] = mockWithCache.mock.calls[0];
    expect(params.language).toBe('bo');
  });

  it('keys English text under "en"', async () => {
    mockInvoke.mockResolvedValueOnce(JSON.stringify({ fixed_text: 'She goes home.', honorific_register: 'unknown' }));
    await grammarService.check({ text: 'She go home.', language: 'en' });
    expect(mockWithCache.mock.calls[0][1].language).toBe('en');
  });

  it('passes the signed-in user as the voter, and none for anonymous requests', async () => {
    await grammarService.check({ text: TIBETAN, language: 'auto' }, 'r1', undefined, 'uid-1');
    expect(mockWithCache.mock.calls[0][3].voter).toBe('uid-1');
    await grammarService.check({ text: TIBETAN, language: 'auto' }, 'r2');
    expect(mockWithCache.mock.calls[1][3].voter).toBeUndefined();
  });
});
