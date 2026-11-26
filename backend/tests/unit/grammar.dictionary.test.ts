/**
 * The personal dictionary in the AI check (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.3): the
 * answer never changes a dictionary word (keepDictionaryWords), the prompt asks the model to keep them
 * only when there are any, and the shared cache key holds a hash of them. The AI provider is mocked
 * and withCache is spied on, as in grammar.cache-key.test.ts.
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
jest.mock('../../src/utils/cache', () => {
  const actual = jest.requireActual('../../src/utils/cache');
  return { ...actual, withCache: (...a: unknown[]) => mockWithCache(...a) };
});

import { grammarV2Service, keepDictionaryWords, type GrammarV2Result } from '../../src/modules/grammar/grammar-v2.service';
import { createCorrectionGroups } from '../../src/modules/grammar/grammar.service';
import { dictionaryCacheParam, dictionaryWords } from '../../src/modules/grammar/grammar.dictionary';
import type { GrammarCorrection } from '../../src/types';

const answer = (fixed: string) => mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: fixed, honorific_register: 'unknown' }));

/** The messages of the n-th model call, as [role, text] pairs. */
const messagesOf = (n = 0): [string, string][] =>
  (mockInvoke.mock.calls[n][0] as { _getType: () => string; content: string }[]).map((m) => [m._getType(), String(m.content)]);

/** The cache params of the n-th check. */
const keyOf = (n = 0): Record<string, unknown> => mockWithCache.mock.calls[n][1];

beforeEach(() => {
  mockInvoke.mockReset();
  mockWithCache.mockReset().mockImplementation((_s: string, _p: unknown, fn: () => Promise<unknown>) => fn());
});

describe('AI check with dictionary words', () => {
  it('drops a model change of a dictionary word: "Samye" stays, the other fixes stay', async () => {
    answer('We visited same in May.');
    const text = 'We visited Samye in may';
    const without = await grammarV2Service.analyze({ text, language: 'en' });
    expect(without.corrected).toBe('We visited same in May.');

    const result = await grammarV2Service.analyze({ text, language: 'en', dictionary: ['Samye'] });
    expect(result.corrected).toBe('We visited Samye in May.');
    expect(result.corrections.map((c) => c.original)).not.toContain('Samye');
    expect(result.corrections.length).toBe(without.corrections.length - 1);
    expect(result.isCorrect).toBe(false);
    expect(result.summary.total).toBe(result.corrections.length);
    expect(result.correctionGroups).toEqual(createCorrectionGroups(result.corrections));
    for (const c of result.corrections) expect(text.slice(c.start_index, c.end_index)).toBe(c.original);
  });

  it('drops the whole group of a correction that touches a word', async () => {
    // Both "Samye" and "samye" → "same" are one group (accepted together); only "Samye" is the word.
    answer('We saw same and same.');
    const text = 'We saw Samye and samye.';
    const result = await grammarV2Service.analyze({ text, language: 'en', dictionary: ['Samye'] });
    expect(result.corrections).toEqual([]);
    expect(result.correctionGroups).toEqual([]);
    expect(result.corrected).toBe(text);
    expect(result.isCorrect).toBe(true);
    expect(result.summary.total).toBe(0);
  });

  it('keeps a Tibetan dictionary word', async () => {
    const text = 'ང་བསམ་ཡས་ལ་འགྲོ་གི་ཡོད།';
    answer('ང་བསམ་ཡིས་ལ་འགྲོ་གི་ཡོད།');
    const without = await grammarV2Service.analyze({ text, language: 'bo' });
    expect(without.corrected).not.toBe(text);
    const result = await grammarV2Service.analyze({ text, language: 'bo', dictionary: ['བསམ་ཡས'] });
    expect(result.corrected).toBe(text);
    expect(result.corrections).toEqual([]);
  });

  it('filters before the selection: a ranged check never changes the word either', async () => {
    answer('We visited same in May.');
    const text = 'We visited Samye in may';
    const result = await grammarV2Service.analyze({ text, language: 'en', selection: { start: 11, end: 16 }, dictionary: ['Samye'] });
    expect(result.corrections).toEqual([]);
    expect(result.selection).toMatchObject({ original: 'Samye', corrected: 'Samye' });
    expect(result.corrected).toBe(text);
  });
});

describe('prompt', () => {
  it('without words (left out, empty, invalid only, or not in the text) the messages are byte-identical', async () => {
    answer('We visited Samye in May.');
    const text = 'We visited Samye in may';
    await grammarV2Service.analyze({ text, language: 'en' });
    await grammarV2Service.analyze({ text, language: 'en', dictionary: [] });
    await grammarV2Service.analyze({ text, language: 'en', dictionary: ['two words', '{text}', 'Lhasa'] });
    const base = messagesOf(0);
    expect(base[1][1]).toBe(`Correct this text:\n${text}`);
    expect(messagesOf(1)).toEqual(base);
    expect(messagesOf(2)).toEqual(base);
  });

  it('with words: one line before the text, the words quoted; the system prompt is unchanged', async () => {
    answer('We visited Samye in May.');
    const text = 'We visited Samye and Lhasa in may';
    await grammarV2Service.analyze({ text, language: 'en' });
    await grammarV2Service.analyze({ text, language: 'en', dictionary: ['Samye', 'Lhasa', 'Lhasa'] });
    const [plain, withWords] = [messagesOf(0), messagesOf(1)];
    expect(withWords[0]).toEqual(plain[0]);
    expect(withWords[1][1]).toBe(
      `The writer's own names and terms, keep them exactly as written, they are not errors: "Lhasa", "Samye"\n\nCorrect this text:\n${text}`,
    );
  });

  it('a word with braces never reaches the prompt; template syntax in the text stays text', async () => {
    answer('{dictionary} Samye');
    await grammarV2Service.analyze({ text: '{dictionary} Samye', language: 'en', dictionary: ['Samye', '{text}'] });
    const human = messagesOf(0)[1][1];
    expect(human).toContain(': "Samye"\n');
    expect(human.endsWith('Correct this text:\n{dictionary} Samye')).toBe(true);
  });
});

describe('cache key', () => {
  const text = 'We visited Samye and Lhasa in may';
  beforeEach(() => answer('We visited Samye and Lhasa in May.'));

  it('no words: the same key as before (no dictionary part)', async () => {
    await grammarV2Service.analyze({ text, language: 'en' });
    await grammarV2Service.analyze({ text, language: 'en', dictionary: ['nowhere'] });
    expect(Object.keys(keyOf(0)).sort()).toEqual(['language', 'mode', 'prompt', 'text']);
    expect(keyOf(1)).toEqual(keyOf(0));
  });

  it('with words: differs from no words, the same for the same set in any order, never the words themselves', async () => {
    await grammarV2Service.analyze({ text, language: 'en' });
    await grammarV2Service.analyze({ text, language: 'en', dictionary: ['Samye', 'Lhasa'] });
    await grammarV2Service.analyze({ text, language: 'en', dictionary: ['Lhasa', 'Samye', 'Samye', 'not here', 'Tashi'] });
    await grammarV2Service.analyze({ text, language: 'en', dictionary: ['Samye'] });
    expect(keyOf(1)).not.toEqual(keyOf(0));
    expect(keyOf(2)).toEqual(keyOf(1));
    expect(keyOf(3).dictionary).not.toEqual(keyOf(1).dictionary);
    expect(keyOf(1)).toEqual({ ...keyOf(0), dictionary: dictionaryCacheParam(['Lhasa', 'Samye']) });
    expect(JSON.stringify(keyOf(1).dictionary)).not.toMatch(/Samye|Lhasa/);
  });
});

describe('dictionaryWords', () => {
  it('keeps valid entries that occur in the text, normalised, once, sorted', () => {
    expect(dictionaryWords('Samye, Lhasa and ལྷ་སར', ['Samye', ' Lhasa ', 'ལྷ་ས་', 'Lhasa', 'a b', '', 'x'.repeat(41), 'Tashi'])).toEqual(
      ['Lhasa', 'Samye', 'ལྷ་ས'].sort(),
    );
    expect(dictionaryWords('Samye', undefined)).toEqual([]);
  });
});

describe('keepDictionaryWords', () => {
  const text = 'Samye is far, teh road is long and samye is old.';
  const fix = (original: string, replacement: string, group_id: string): GrammarCorrection => {
    const start = text.indexOf(original);
    return { error_type: 'spelling', original, replacement, start_index: start, end_index: start + original.length, explanation: '', confidence: 0.9, group_id };
  };
  const result = (corrections: GrammarCorrection[]): GrammarV2Result => ({
    original: text,
    corrected: 'changed',
    isCorrect: false,
    language: 'en',
    honorificRegister: 'unknown',
    mode: 'grammar',
    corrections,
    correctionGroups: createCorrectionGroups(corrections),
    suggestions: [],
    meta: { model: 'm', provider: 'p', processingTimeMs: 1 },
    engine: 'llm+diff',
    summary: { total: 99, byType: { spelling: 99, grammar: 0, punctuation: 0, honorific: 0, word_choice: 0, clarity: 0 } },
  });

  it('rebuilds corrected, isCorrect, groups and summary from the corrections kept', () => {
    const r = result([fix('Samye', 'Same', 'g1'), fix('teh', 'the', 'g2'), fix('samye', 'same', 'g1')]);
    const out = keepDictionaryWords(r, ['Samye']);
    expect(out.corrections.map((c) => c.original)).toEqual(['teh']);
    expect(out.corrected).toBe('Samye is far, the road is long and samye is old.');
    expect(out.isCorrect).toBe(false);
    expect(out.correctionGroups).toEqual(createCorrectionGroups(out.corrections));
    expect(out.summary).toEqual({ total: 1, byType: { spelling: 1, grammar: 0, punctuation: 0, honorific: 0, word_choice: 0, clarity: 0 } });
  });

  it('returns the answer as it was with no words, or when nothing touches them', () => {
    const r = result([fix('teh', 'the', 'g2')]);
    expect(keepDictionaryWords(r, [])).toBe(r);
    expect(keepDictionaryWords(r, ['Samye'])).toEqual(r);
  });
});
