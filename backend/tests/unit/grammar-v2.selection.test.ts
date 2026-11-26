/**
 * Selection assist in the grammar v2 service: a ranged check answers for the range only, in the
 * offsets of the text the client sent; a check without a range answers exactly as before.
 * The AI provider is mocked.
 */

import { grammarV2Service } from '../../src/modules/grammar/grammar-v2.service';
import { grammarService } from '../../src/modules/grammar/grammar.service';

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
    TIBETAN_RULES_ENABLED: false,
    TIBETAN_PROMPT_HINTS_ENABLED: false,
  },
}));

const TEXT = 'i has a apple and she dont know';
const FIXED = "I have an apple and she doesn't know.";

const model = (fixed: string) =>
  mockInvoke.mockResolvedValueOnce(JSON.stringify({ fixed_text: fixed, honorific_register: 'unknown' }));

/** The text the model was given (the human message of the only call). */
function textSentToModel(): string {
  const messages = mockInvoke.mock.calls[0][0] as { content: unknown }[];
  return messages.map((m) => String(m.content)).join('\n');
}

describe('grammarV2Service.analyze() with a selection', () => {
  beforeEach(() => jest.clearAllMocks());

  it('gives the model the whole text and returns only the fixes inside the range', async () => {
    model(FIXED);
    const result = await grammarV2Service.analyze({ text: TEXT, language: 'en', selection: { start: 2, end: 13 } });

    expect(textSentToModel()).toContain(TEXT);
    expect(result.original).toBe(TEXT);
    expect(result.corrections.map((c) => [c.original, c.replacement])).toEqual([
      ['has', 'have'],
      ['a', 'an'],
    ]);
    for (const c of result.corrections) expect(TEXT.slice(c.start_index, c.end_index)).toBe(c.original);
    expect(result.selection).toEqual({ start: 2, end: 13, original: 'has a apple', corrected: 'have an apple' });
    // Nothing outside the range is corrected, so the model's other fixes are not given away.
    expect(result.corrected).toBe('i have an apple and she dont know');
    expect(result.isCorrect).toBe(false);
    expect(result.summary).toEqual({
      total: 2,
      byType: { spelling: 2, grammar: 0, punctuation: 0, honorific: 0, word_choice: 0, clarity: 0 },
    });
    expect(result.correctionGroups?.flatMap((g) => g.correction_ids).sort()).toEqual(['correction_0', 'correction_1']);
  });

  it('grows a range that cuts a word and reports the range it used', async () => {
    model(FIXED);
    const result = await grammarV2Service.analyze({ text: TEXT, language: 'en', selection: { start: 3, end: 4 } });
    expect(result.selection).toEqual({ start: 2, end: 5, original: 'has', corrected: 'have' });
    expect(result.corrections).toHaveLength(1);
  });

  it('says the selection is correct when every fix is outside it', async () => {
    model(FIXED);
    const result = await grammarV2Service.analyze({ text: TEXT, language: 'en', selection: { start: 8, end: 17 } });
    expect(result.corrections).toEqual([]);
    expect(result.isCorrect).toBe(true);
    expect(result.corrected).toBe(TEXT);
    expect(result.summary.total).toBe(0);
    expect(result.correctionGroups).toEqual([]);
    expect(result.selection).toEqual({ start: 8, end: 17, original: 'apple and', corrected: 'apple and' });
  });

  it('keeps the full stop added after the last selected word', async () => {
    model(FIXED);
    const result = await grammarV2Service.analyze({ text: TEXT, language: 'en', selection: { start: 22, end: 31 } });
    expect(result.selection?.corrected).toBe("doesn't know.");
    expect(result.corrections.map((c) => c.replacement)).toEqual(["doesn't", '.']);
  });

  it('drops a reworded phrase that crosses the edge of the range', async () => {
    const text = 'he said hit or thin, it works';
    model('he said "hit." If it\'s it works');
    const whole = await grammarService.check({ text, language: 'en' });
    const phrase = whole.corrections.find((c) => c.end_index - c.start_index > 5);
    expect(phrase).toBeDefined();

    model('he said "hit." If it\'s it works');
    // A range that ends in the middle of that phrase (after its first word).
    const end = text.indexOf(' ', phrase!.start_index + 1);
    const result = await grammarV2Service.analyze({ text, language: 'en', selection: { start: 0, end } });
    expect(result.corrections.some((c) => c.start_index === phrase!.start_index)).toBe(false);
    for (const c of result.corrections) {
      expect(c.start_index).toBeGreaterThanOrEqual(result.selection!.start);
      expect(c.end_index).toBeLessThanOrEqual(result.selection!.end);
    }
  });

  it('keeps offsets in the text as sent: leading whitespace and a removed control character', async () => {
    const sent = '  \n i has\u0007 a apple ';
    model('I have an apple');
    const start = sent.indexOf('has');
    const result = await grammarV2Service.analyze({ text: sent, language: 'en', selection: { start, end: start + 3 } });

    expect(result.original).toBe(sent);
    expect(result.selection).toMatchObject({ start, end: start + 3, original: 'has', corrected: 'have' });
    expect(result.corrections).toHaveLength(1);
    const [c] = result.corrections;
    expect(sent.slice(c.start_index, c.end_index)).toBe(c.original);
    expect(result.corrected).toBe(sent.replace('has', 'have'));
  });

  it('Tibetan: grows to whole syllables and keeps the fix inside them', async () => {
    const text = 'ང་ཡི་དེབ་རེད།';
    model('ངའི་དེབ་ཡིན།');
    const whole = await grammarService.check({ text, language: 'bo' });
    expect(whole.corrections.length).toBeGreaterThan(0);

    model('ངའི་དེབ་ཡིན།');
    // From inside the last syllable to the end of the text: grows back to the syllable start.
    const result = await grammarV2Service.analyze({ text, language: 'bo', selection: { start: 10, end: 13 } });
    expect(result.selection).toMatchObject({ start: 9, end: 13, original: 'རེད།' });
    expect(result.language).toBe('bo');

    const expected = whole.corrections.filter((c) => c.start_index >= 9 && c.end_index <= 13 && c.end_index > c.start_index);
    expect(expected.length).toBeGreaterThan(0);
    expect(result.corrections.filter((c) => c.end_index > c.start_index)).toEqual(expected);
    for (const c of result.corrections) expect(text.slice(c.start_index, c.end_index)).toBe(c.original);
    expect(result.selection!.corrected).toContain('ཡིན');
    // The first part of the sentence is as the user wrote it.
    expect(result.corrected.startsWith(text.slice(0, 9))).toBe(true);
  });

  it('never passes the range to the core check, so the model call and cache key are those of a whole-text check', async () => {
    const spy = jest.spyOn(grammarService, 'check');
    model(FIXED);
    await grammarV2Service.analyze({ text: TEXT, language: 'en', selection: { start: 2, end: 13 } }, 'req-1');
    expect(spy.mock.calls[0][0]).toEqual({ text: TEXT, language: 'en' });
    spy.mockRestore();
  });
});

describe('grammarV2Service.analyze() without a selection (unchanged)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns every correction, the fully corrected text and no `selection` field', async () => {
    model(FIXED);
    const result = await grammarV2Service.analyze({ text: TEXT, language: 'en' });
    expect('selection' in result).toBe(false);
    expect(result.corrected).toBe(FIXED);
    expect(result.corrections.map((c) => c.replacement)).toEqual(['I', 'have', 'an', "doesn't", '.']);
  });

  it('is the core result plus engine and summary, nothing else', async () => {
    model(FIXED);
    const core = await grammarService.check({ text: TEXT, language: 'en' });
    model(FIXED);
    const v2 = await grammarV2Service.analyze({ text: TEXT, language: 'en' });
    const { engine, summary, meta, ...rest } = v2;
    const { meta: coreMeta, ...coreRest } = core;
    expect(rest).toEqual(coreRest);
    expect(Object.keys(meta).sort()).toEqual(Object.keys(coreMeta).sort());
    expect(engine).toBe('llm+diff');
    expect(summary.total).toBe(core.corrections.length);
  });
});
