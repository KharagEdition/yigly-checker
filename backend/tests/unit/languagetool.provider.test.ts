/**
 * LanguageTool provider (prototype) tests.
 * Pure `mapMatches` + `checkWithLanguageTool` with a mocked global fetch.
 */

import { mapMatches, checkWithLanguageTool } from '../../src/providers/languagetool/languagetool.provider';
import { mergeByOverlap } from '../../src/utils/correction-merge';
import type { GrammarCorrection } from '../../src/types';

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

jest.mock('../../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    LANGUAGETOOL_ENABLED: true,
    LANGUAGETOOL_API_URL: 'https://lt.example.com',
  },
}));

describe('mapMatches', () => {
  it('maps LanguageTool matches to corrections and applies fixes', () => {
    const text = 'She recieved teh gift';
    const matches = [
      {
        message: 'Possible spelling mistake found.',
        offset: 4,
        length: 8,
        replacements: [{ value: 'received' }],
        rule: { id: 'MORFOLOGIK_RULE', issueType: 'misspelling', category: { id: 'TYPOS' } },
      },
      {
        message: 'Possible spelling mistake found.',
        offset: 13,
        length: 3,
        replacements: [{ value: 'the' }],
        rule: { id: 'MORFOLOGIK_RULE', issueType: 'misspelling', category: { id: 'TYPOS' } },
      },
    ];

    const { corrections, fixedText } = mapMatches(text, matches);

    expect(corrections).toHaveLength(2);
    expect(corrections[0]).toMatchObject({
      original: 'recieved',
      replacement: 'received',
      error_type: 'spelling',
      start_index: 4,
      end_index: 12,
    });
    expect(text.slice(corrections[0].start_index, corrections[0].end_index)).toBe('recieved');
    expect(fixedText).toBe('She received the gift');
  });

  it('skips matches with no suggested replacement', () => {
    const text = 'Hello world';
    const { corrections, fixedText } = mapMatches(text, [
      {
        message: 'Hint only',
        offset: 0,
        length: 5,
        replacements: [],
        rule: { id: 'X', category: { id: 'STYLE' } },
      },
    ]);
    expect(corrections).toHaveLength(0);
    expect(fixedText).toBe(text);
  });
});

describe('checkWithLanguageTool', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('POSTs to the configured server and maps the response', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        matches: [
          {
            message: 'Spelling',
            offset: 0,
            length: 6,
            replacements: [{ value: 'hello' }],
            rule: { id: 'X', issueType: 'misspelling', category: { id: 'TYPOS' } },
          },
        ],
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await checkWithLanguageTool('helllo world', 'en-US');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://lt.example.com/v2/check');
    expect(result.corrections).toHaveLength(1);
    expect(result.fixedText).toBe('hello world');
  });

  it('throws on a non-OK response', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 }) as unknown as typeof fetch;
    await expect(checkWithLanguageTool('test', 'en-US')).rejects.toThrow('503');
  });
});

describe('mergeByOverlap', () => {
  const c = (start: number, end: number, replacement: string): GrammarCorrection => ({
    error_type: 'grammar',
    original: 'x',
    replacement,
    start_index: start,
    end_index: end,
    explanation: '',
    confidence: 0.9,
  });

  it('drops secondary corrections that overlap a primary one', () => {
    const primary = [c(0, 5, 'A')];
    const secondary = [c(2, 4, 'B'), c(10, 12, 'C')];
    const merged = mergeByOverlap(primary, secondary);
    expect(merged.map((m) => m.replacement)).toEqual(['A', 'C']);
  });

  it('keeps all non-overlapping corrections, sorted by position', () => {
    const merged = mergeByOverlap([c(10, 12, 'B')], [c(0, 2, 'A')]);
    expect(merged.map((m) => m.replacement)).toEqual(['A', 'B']);
  });
});
