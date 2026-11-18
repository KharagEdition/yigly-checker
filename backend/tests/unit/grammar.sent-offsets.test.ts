/**
 * Audit 2026-11-17, API-1: grammar results are given in the text the client SENT.
 *
 * Before the fix `original` was the server's cleaned copy (trimmed, control characters removed, NFC)
 * and every offset pointed into that copy, so fixes landed on the wrong letter after a leading space,
 * a Word soft line break (\x0B) or a Tibetan vowel NFC splits in two (U+0F73/0F75/0F81).
 * The AI provider is mocked; no network.
 */

import { grammarService } from '../../src/modules/grammar/grammar.service';
import { grammarCheckSchema } from '../../src/modules/grammar/grammar.schema';
import { cleanSentText } from '../../src/utils/sent-text';
import type { GrammarCorrection } from '../../src/types';

const mockInvoke = jest.fn();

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
    JWT_SECRET: 'test_jwt_secret_minimum_32_chars_here',
    AI_PROVIDER: 'gemini',
    GEMINI_API_KEY: 'test-key',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
    OPENAI_MODEL: 'gpt-4o',
    ANTHROPIC_MODEL: 'claude-opus-4-6',
    REDIS_URL: undefined,
    AI_FALLBACK_ENABLED: false,
  },
}));

/** Apply corrections to the sent text, last first, the way every client does. */
function apply(text: string, corrections: { start_index: number; end_index: number; replacement: string }[]): string {
  let out = text;
  for (const c of [...corrections].sort((a, b) => b.start_index - a.start_index)) {
    out = out.slice(0, c.start_index) + c.replacement + out.slice(c.end_index);
  }
  return out;
}

function answer(fixed: string): void {
  mockInvoke.mockResolvedValueOnce(JSON.stringify({ fixed_text: fixed, honorific_register: 'unknown' }));
}

function expectSpansInSent(sent: string, corrections: GrammarCorrection[]): void {
  for (const c of corrections) {
    expect(sent.slice(c.start_index, c.end_index)).toBe(c.original);
  }
}

describe('grammar offsets point into the text the client sent (API-1)', () => {
  beforeEach(() => mockInvoke.mockReset());

  it('leading and trailing spaces: original is the sent text, offsets shift past the spaces', async () => {
    const sent = '   helllo world  \n';
    answer('hello world');
    const r = await grammarService.check({ text: sent, language: 'en' });
    expect(r.original).toBe(sent);
    expect(r.corrections).toHaveLength(1);
    expect(r.corrections[0]).toMatchObject({ original: 'helllo', replacement: 'hello', start_index: 3, end_index: 9 });
    expect(apply(sent, r.corrections)).toBe('   hello world  \n');
    expect(r.corrected).toBe('   hello world  \n');
    // The model still gets the trimmed text.
    expect(JSON.stringify(mockInvoke.mock.calls[0][0])).not.toContain('   helllo');
  });

  it('a removed control character (\\x07) before the mistake does not move the fix', async () => {
    const sent = 'I\x07 has a cat';
    answer('I have a cat');
    const r = await grammarService.check({ text: sent, language: 'en' });
    expect(r.original).toBe(sent);
    expectSpansInSent(sent, r.corrections);
    expect(apply(sent, r.corrections)).toBe('I\x07 have a cat');
  });

  it('a removed control character inside the corrected word stays inside the span', async () => {
    const sent = 'Ok hel\x07llo world';
    answer('Ok hello world');
    const r = await grammarService.check({ text: sent, language: 'en' });
    expectSpansInSent(sent, r.corrections);
    expect(r.corrections[0]).toMatchObject({ original: 'hel\x07llo', start_index: 3, end_index: 10 });
    expect(apply(sent, r.corrections)).toBe('Ok hello world');
  });

  it.each([['\x0B'], ['\x0C']])('Word soft line break %j separates words and keeps offsets', async (brk) => {
    const sent = `She go${brk}home now`;
    answer('She goes\nhome now');
    const r = await grammarService.check({ text: sent, language: 'en' });
    expect(r.original).toBe(sent);
    expectSpansInSent(sent, r.corrections);
    expect(apply(sent, r.corrections)).toBe(`She goes${brk}home now`);
  });

  it('CRLF is kept as sent', async () => {
    const sent = 'helllo\r\nworld';
    answer('hello\r\nworld');
    const r = await grammarService.check({ text: sent, language: 'en' });
    expectSpansInSent(sent, r.corrections);
    expect(apply(sent, r.corrections)).toBe('hello\r\nworld');
  });

  it('an insertion at the end of padded text lands after the last word, not in the padding', async () => {
    const sent = '  I like it  ';
    answer('I like it.');
    const r = await grammarService.check({ text: sent, language: 'en' });
    expectSpansInSent(sent, r.corrections);
    expect(apply(sent, r.corrections)).toBe('  I like it.  ');
  });

  it('an insertion at the start of padded text lands before the first word', async () => {
    const sent = '  like it a lot';
    answer('I like it a lot');
    const r = await grammarService.check({ text: sent, language: 'en' });
    expectSpansInSent(sent, r.corrections);
    expect(apply(sent, r.corrections)).toBe('  I like it a lot');
  });

  // U+0F73, U+0F75 and U+0F81 are composition exclusions: NFC turns each into two code units.
  it.each([['ཱི'], ['ཱུ'], ['ཱྀ']])('Tibetan %j before the mistake (NFC splits it) keeps offsets', async (vowel) => {
    const sent = ` ཨ${vowel}་ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།`;
    answer(`ཨ${vowel}་ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།`.normalize('NFC'));
    const r = await grammarService.check({ text: sent, language: 'bo' });
    expect(r.original).toBe(sent);
    expect(r.corrections.length).toBeGreaterThanOrEqual(1);
    expectSpansInSent(sent, r.corrections);
    expect(apply(sent, r.corrections).normalize('NFC')).toBe(` ཨ${vowel}་ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།`.normalize('NFC'));
  });

  it('a Tibetan fix on the split vowel itself replaces the vowel as sent', async () => {
    const sent = 'ཁྱེད་རང་ཀཱི་བདེ་པོ་ཡིན་ནམ།';
    answer('ཁྱེད་རང་ཀཱུ་བདེ་པོ་ཡིན་ནམ།');
    const r = await grammarService.check({ text: sent, language: 'bo' });
    expectSpansInSent(sent, r.corrections);
    expect(apply(sent, r.corrections).normalize('NFC')).toBe('ཁྱེད་རང་ཀཱུ་བདེ་པོ་ཡིན་ནམ།'.normalize('NFC'));
  });

  it('correction groups are built from the mapped corrections', async () => {
    const sent = '  teh cat and teh dog';
    answer('the cat and the dog');
    const r = await grammarService.check({ text: sent, language: 'en' });
    expectSpansInSent(sent, r.corrections);
    for (const g of r.correctionGroups ?? []) {
      expect(sent).toContain(g.pattern);
    }
  });
});

describe('cleanSentText', () => {
  it('maps a span inside a split character to the whole character, widening the replacement', () => {
    const s = cleanSentText('ཀཱིཁ', 100);
    expect(s.cleaned).toBe('ཀཱིཁ');
    // Replace only the cleaned U+0F72 (offset 2..3).
    const span = s.toRaw(2, 3);
    expect(span).toEqual({ start: 0, end: 2, prefix: 'ཀཱ', suffix: '' });
    const out = s.raw.slice(0, span.start) + span.prefix + 'ུ' + span.suffix + s.raw.slice(span.end);
    expect(out.normalize('NFC')).toBe('ཀཱུཁ'.normalize('NFC'));
  });

  it('an insertion inside a split character keeps the character around it', () => {
    const s = cleanSentText('ཀཱི', 100);
    const span = s.toRaw(2, 2);
    const out = s.raw.slice(0, span.start) + span.prefix + 'X' + span.suffix + s.raw.slice(span.end);
    expect(out).toBe('ཀཱXི');
  });

  it('trims whitespace exposed by removing a control character', () => {
    const s = cleanSentText(' \x07 a b ', 100);
    expect(s.cleaned).toBe('a b');
    expect(s.toRaw(0, 1)).toMatchObject({ start: 3, end: 4 });
    expect(s.withEdges('A b')).toBe(' \x07 A b ');
  });

  it('enforces the cleaned length limit', () => {
    expect(() => cleanSentText('abcdef', 5)).toThrow(/maximum length/);
  });
});

describe('grammarCheckSchema keeps the sent text', () => {
  it('does not trim, rejects blank text and limits the trimmed length', () => {
    expect(grammarCheckSchema.parse({ text: '  hi\n' }).text).toBe('  hi\n');
    expect(grammarCheckSchema.safeParse({ text: '  \n ' }).success).toBe(false);
    expect(grammarCheckSchema.safeParse({ text: ` ${'a'.repeat(5000)} ` }).success).toBe(true);
    expect(grammarCheckSchema.safeParse({ text: 'a'.repeat(5001) }).success).toBe(false);
  });
});
