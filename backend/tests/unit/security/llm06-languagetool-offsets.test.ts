// Security audit 2026-11-04 — LLM-6, fixed. Flipped copy of the audit's proof test.
//
// mapMatches checks LanguageTool's offsets against the text instead of trusting them, and the
// request to LanguageTool gives up after LANGUAGETOOL_TIMEOUT_MS. The feature is off by default.

jest.mock('../../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../../src/config/env', () => ({
  env: { NODE_ENV: 'test', LANGUAGETOOL_ENABLED: true, LANGUAGETOOL_API_URL: 'https://lt.example.com' },
}));

import {
  mapMatches,
  checkWithLanguageTool,
  tryLanguageTool,
  LANGUAGETOOL_TIMEOUT_MS,
} from '../../../src/providers/languagetool/languagetool.provider';

const match = (offset: number, length: number, value: unknown = 'x') =>
  ({ offset, length, replacements: [{ value }], rule: { id: 'r' }, message: 'm' }) as never;

describe('LLM-6: LanguageTool offsets are bounds-checked', () => {
  it('drops a match past the end of the text', () => {
    const { corrections, fixedText } = mapMatches('abc', [match(10, 5)]);
    expect(corrections).toHaveLength(0);
    expect(fixedText).toBe('abc');
  });

  it('drops a match that starts inside but ends past the text', () => {
    expect(mapMatches('abc', [match(2, 5)]).corrections).toHaveLength(0);
  });

  it('drops negative, fractional and non-numeric offsets or lengths', () => {
    expect(mapMatches('abc', [match(-2, 1)]).corrections).toHaveLength(0);
    expect(mapMatches('abc', [match(0, -1)]).corrections).toHaveLength(0);
    expect(mapMatches('abc', [match(0.5, 1)]).corrections).toHaveLength(0);
    expect(mapMatches('abc', [match('0' as unknown as number, 1)]).corrections).toHaveLength(0);
  });

  it('drops a non-string suggestion and an empty span replaced by nothing', () => {
    expect(mapMatches('abc', [match(0, 1, 42)]).corrections).toHaveLength(0);
    expect(mapMatches('abc', [match(1, 0, '')]).corrections).toHaveLength(0);
  });

  it('keeps a match that ends exactly at the end of the text', () => {
    const { corrections, fixedText } = mapMatches('abc', [match(2, 1, 'Z')]);
    expect(corrections).toHaveLength(1);
    expect(fixedText).toBe('abZ');
  });

  it('caps a runaway message', () => {
    const m = { ...(match(0, 1) as object), message: 'm'.repeat(10_000) } as never;
    expect(mapMatches('abc', [m]).corrections[0].explanation.length).toBeLessThanOrEqual(300);
  });
});

describe('LLM-6: the LanguageTool request has a timeout', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('passes an abort signal, and a hung server falls back to the LLM (null)', async () => {
    let signal: AbortSignal | undefined;
    global.fetch = jest.fn((_url: unknown, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal?.reason));
      });
    }) as unknown as typeof fetch;

    const started = Date.now();
    const pending = tryLanguageTool('Some text');
    expect(signal).toBeInstanceOf(AbortSignal);
    await expect(pending).resolves.toBeNull();
    expect(Date.now() - started).toBeLessThan(LANGUAGETOOL_TIMEOUT_MS + 2_000);
  }, LANGUAGETOOL_TIMEOUT_MS + 5_000);

  it('a response without a matches array is no correction', async () => {
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ matches: 'nope' }) })) as unknown as typeof fetch;
    await expect(checkWithLanguageTool('abc')).resolves.toEqual({ corrections: [], fixedText: 'abc' });
  });
});
