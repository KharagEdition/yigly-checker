/**
 * Long texts in pieces (utils/long-text.ts, backend/docs/LONG-TEXT-CHUNKING.md): grammar checks and translations
 * split at paragraph and sentence ends, the pieces asked in parallel with a limit, the answers joined in order with
 * offsets in the whole text. AI provider mocked; no network, no Redis.
 */

const mockInvoke = jest.fn();
const mockEnv: Record<string, unknown> = {
  NODE_ENV: 'test',
  AI_PROVIDER: 'gemini',
  GEMINI_MODEL: 'gemini-2.5-flash-lite',
  OPENAI_MODEL: 'gpt-4o',
  ANTHROPIC_MODEL: 'claude-opus-4-6',
  AI_FALLBACK_ENABLED: false,
  LANGUAGETOOL_ENABLED: false,
  TIBETAN_RULES_ENABLED: false,
  TIBETAN_AI_CHOICE_ENABLED: false,
  TIBETAN_PROMPT_HINTS_ENABLED: false,
  AI_LONG_TEXT_CHUNKING_ENABLED: true,
  AI_LONG_TEXT_CONCURRENCY: '4',
};

jest.mock('../../src/config/env', () => ({ env: mockEnv }));
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(() => ({ invoke: mockInvoke, stream: jest.fn(), model: {} })),
  getAiProviderForTask: jest.fn(() => ({ invoke: mockInvoke, stream: jest.fn(), model: {} })),
  getAiProviderForModel: jest.fn(() => ({ invoke: mockInvoke, stream: jest.fn(), model: {} })),
  initAiProvider: jest.fn(),
  resetAiProvider: jest.fn(),
}));

import type { BaseMessage } from '@langchain/core/messages';
import { randomUUID } from 'crypto';
import { grammarService } from '../../src/modules/grammar/grammar.service';
import { translationService } from '../../src/modules/translation/translation.service';
import { chunkSizeFor, chunkConcurrency, mergeRegisters, CHUNK_SIZES } from '../../src/utils/long-text';
import { textUnits } from '../../src/utils/text-chunks';
import { requestTimings } from '../../src/analytics/request-timings';
import * as cache from '../../src/utils/cache';

/** The text the model was asked about: the part after the human template's first line. */
function askedText(messages: BaseMessage[]): string {
  const human = String(messages[messages.length - 1].content);
  if (human.startsWith('Correct this text:\n')) return human.slice('Correct this text:\n'.length);
  const m = human.match(/\nText:\n([\s\S]*)$/);
  if (m) return m[1];
  throw new Error(`unexpected prompt: ${human.slice(0, 40)}`);
}

/** English: ~700 words (about 4,000 characters, under the 5,000 limit) in 6 paragraphs, a typo ("teh") in each. */
function longEnglish(): string {
  const sentences = [
    'The village council met on a cold morning to talk about teh new water pipe.',
    'Several farmers asked whether the work would finish before the spring planting began.',
    'The engineer explained that the trench would follow the old road and cross the river near the mill.',
    'Children from the school watched from the wall and asked many questions about the machines.',
    'In the afternoon the rain stopped, and the workers marked the line with small red flags.',
    'Everyone agreed to meet again next week to check the progress and the cost.',
    'The shopkeeper offered tea to everyone who had come from the far side of the valley.',
    'By evening the plan was clear, and most people went home feeling hopeful.',
  ];
  // Every paragraph differs (identical pieces asked at the same time share one model call).
  return Array.from({ length: 6 }, (_, i) => `The report number ${i + 1} begins here. ${sentences.join(' ')}`).join('\n\n');
}

const fixEnglish = (t: string) => t.replace(/\bteh\b/g, 'the');

beforeEach(() => {
  jest.restoreAllMocks();
  mockInvoke.mockReset();
  mockEnv.AI_LONG_TEXT_CHUNKING_ENABLED = true;
  mockEnv.AI_LONG_TEXT_CONCURRENCY = '4';
  mockInvoke.mockImplementation(async (messages: BaseMessage[]) => JSON.stringify({ fixed_text: fixEnglish(askedText(messages)), honorific_register: 'unknown' }));
});

describe('chunkSizeFor', () => {
  it('is null when the feature is off or the text is short enough to send whole', () => {
    expect(chunkSizeFor('grammar', longEnglish(), 'en')).toEqual(CHUNK_SIZES.grammar.en);
    expect(chunkSizeFor('grammar', 'A short text.', 'en')).toBeNull();
    mockEnv.AI_LONG_TEXT_CHUNKING_ENABLED = false;
    expect(chunkSizeFor('grammar', longEnglish(), 'en')).toBeNull();
  });

  it('picks the size by task, language and translation direction', () => {
    const tibetan = Array.from({ length: 400 }, () => 'བཀྲ་ཤིས').join('་') + '།';
    expect(chunkSizeFor('grammar', tibetan, 'bo')).toEqual(CHUNK_SIZES.grammar.bo);
    expect(chunkSizeFor('translation', longEnglish(), 'en', 'bo')).toEqual(CHUNK_SIZES.translation['en>bo']);
    expect(chunkSizeFor('translation', tibetan, 'bo', 'en')).toEqual(CHUNK_SIZES.translation['bo>en']);
    expect(chunkSizeFor('translation', longEnglish(), 'en', 'fr')).toEqual(CHUNK_SIZES.translation.other);
  });

  it('keeps the concurrency between 1 and 8', () => {
    mockEnv.AI_LONG_TEXT_CONCURRENCY = '50';
    expect(chunkConcurrency()).toBe(8);
    mockEnv.AI_LONG_TEXT_CONCURRENCY = '0';
    expect(chunkConcurrency()).toBe(1);
    mockEnv.AI_LONG_TEXT_CONCURRENCY = 'x';
    expect(chunkConcurrency()).toBe(4);
  });
});

describe('mergeRegisters', () => {
  it('agrees, mixes, or does not know', () => {
    expect(mergeRegisters(['honorific', 'unknown', 'honorific'])).toBe('honorific');
    expect(mergeRegisters(['honorific', 'casual'])).toBe('mixed');
    expect(mergeRegisters(['unknown', 'unknown'])).toBe('unknown');
  });
});

describe('grammar check of a long text', () => {
  it('asks in pieces of whole sentences and gives every correction at its offset in the whole text', async () => {
    const text = longEnglish();
    const result = await grammarService.check({ text, language: 'en', mode: 'grammar' });

    const asked = mockInvoke.mock.calls.map((c) => askedText(c[0]));
    expect(asked.length).toBeGreaterThan(1);
    for (const piece of asked) {
      expect(textUnits(piece)).toBeLessThanOrEqual(CHUNK_SIZES.grammar.en.target * 2);
      expect(piece.startsWith('The ')).toBe(true); // every piece starts a sentence
      expect(/[.!?]$/.test(piece)).toBe(true); // and ends one
      expect(text.includes(piece)).toBe(true);
    }
    expect(result.corrected).toBe(fixEnglish(text));

    const typoAt = [...text.matchAll(/\bteh\b/g)].map((m) => m.index);
    expect(result.corrections.map((c) => c.start_index)).toEqual(typoAt);
    for (const c of result.corrections) {
      expect(text.slice(c.start_index, c.end_index)).toBe(c.original);
      expect(c.original).toBe('teh');
      expect(c.replacement).toBe('the');
    }
  });

  it('is unchanged with the feature off: one call with the whole text', async () => {
    mockEnv.AI_LONG_TEXT_CHUNKING_ENABLED = false;
    const text = longEnglish();
    const result = await grammarService.check({ text, language: 'en', mode: 'grammar' });
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(askedText(mockInvoke.mock.calls[0][0])).toBe(text);
    expect(result.corrected).toBe(fixEnglish(text));
  });

  it('keeps the pieces in order when later pieces answer first', async () => {
    let n = 0;
    mockInvoke.mockImplementation(async (messages: BaseMessage[]) => {
      const delay = 40 - 10 * n++;
      await new Promise((r) => setTimeout(r, Math.max(0, delay)));
      return JSON.stringify({ fixed_text: fixEnglish(askedText(messages)), honorific_register: 'unknown' });
    });
    const text = longEnglish();
    const result = await grammarService.check({ text, language: 'en', mode: 'grammar' });
    expect(result.corrected).toBe(fixEnglish(text));
  });

  it('never asks more pieces at once than AI_LONG_TEXT_CONCURRENCY', async () => {
    mockEnv.AI_LONG_TEXT_CONCURRENCY = '2';
    let running = 0;
    let peak = 0;
    mockInvoke.mockImplementation(async (messages: BaseMessage[]) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 15));
      running--;
      return JSON.stringify({ fixed_text: fixEnglish(askedText(messages)), honorific_register: 'unknown' });
    });
    const text = longEnglish();
    await grammarService.check({ text, language: 'en', mode: 'grammar' });
    expect(mockInvoke.mock.calls.length).toBeGreaterThan(2);
    expect(peak).toBe(2);
  });

  it('fails the whole check when one piece fails (an unchecked piece would look correct)', async () => {
    let n = 0;
    mockInvoke.mockImplementation(async (messages: BaseMessage[]) => {
      if (n++ === 1) throw new Error('503 Service Unavailable');
      return JSON.stringify({ fixed_text: askedText(messages), honorific_register: 'unknown' });
    });
    await expect(grammarService.check({ text: longEnglish(), language: 'en', mode: 'grammar' })).rejects.toMatchObject({ code: expect.stringMatching(/^AI_/) });
  });

  it('keys each piece in the response cache exactly as a check of that piece alone', async () => {
    const seen: Array<{ service: string; params: Record<string, unknown> }> = [];
    const real = cache.withCache;
    jest.spyOn(cache, 'withCache').mockImplementation((service, params, fn, options) => {
      seen.push({ service, params });
      return real(service, params, fn, options);
    });
    await grammarService.check({ text: longEnglish(), language: 'en', mode: 'grammar' });
    const pieceParams = seen.filter((s) => s.service === 'grammar');
    expect(pieceParams.length).toBe(mockInvoke.mock.calls.length);

    const piece = String(pieceParams[1].params.text);
    seen.length = 0;
    mockEnv.AI_LONG_TEXT_CHUNKING_ENABLED = false;
    await grammarService.check({ text: piece, language: 'en', mode: 'grammar' });
    expect(cache.generateCacheKey('grammar', seen[0].params)).toBe(cache.generateCacheKey('grammar', pieceParams[1].params));
    // A different piece is a different key (a miss for the other).
    expect(cache.generateCacheKey('grammar', pieceParams[0].params)).not.toBe(cache.generateCacheKey('grammar', pieceParams[1].params));
  });

  it('notes piece count, cache hits and the first piece time on the request (numbers only)', async () => {
    const requestId = randomUUID();
    requestTimings.begin(requestId);
    // The second piece comes from the cache.
    const real = cache.withCache;
    let calls = 0;
    jest.spyOn(cache, 'withCache').mockImplementation((service, params, fn, options) => {
      if (service === 'grammar' && calls++ === 1) {
        options?.onHit?.();
        return Promise.resolve({ parsed: { fixed_text: fixEnglish(String(params.text)), honorific_register: 'unknown' }, processingTimeMs: 0 }) as never;
      }
      return real(service, params, fn, options);
    });
    const result = await grammarService.check({ text: longEnglish(), language: 'en', mode: 'grammar' }, requestId);
    const timings = requestTimings.take(requestId)!;
    expect(timings.chunk_count).toBe(mockInvoke.mock.calls.length + 1);
    expect(timings.chunk_cache_hits).toBe(1);
    expect(timings.time_to_first_chunk_ms).not.toBeNull();
    expect(timings.streamed).toBe(false);
    expect(result.corrected).toBe(fixEnglish(longEnglish()));
    expect(result.meta.cached).toBe(false); // not every piece came from the cache
  });

  it('splits Tibetan after a shad and joins the pieces back', async () => {
    const sentence = 'ང་ཚོས་ལོ་གསར་ལ་གསོལ་ཚིགས་བཤམས་པ་ཡིན། དཔེ་མཛོད་ཀྱི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད། ';
    const text = Array.from({ length: 40 }, () => sentence).join('').trim();
    mockInvoke.mockImplementation(async (messages: BaseMessage[]) => {
      const human = String(messages[messages.length - 1].content);
      const asked = human.replace(/^[^\n]*\n/, '');
      return JSON.stringify({ fixed_text: asked, honorific_register: 'standard' });
    });
    const result = await grammarService.check({ text, language: 'bo', mode: 'grammar' });
    expect(mockInvoke.mock.calls.length).toBeGreaterThan(1);
    for (const c of mockInvoke.mock.calls) {
      const asked = String(c[0][c[0].length - 1].content).replace(/^[^\n]*\n/, '');
      expect(asked.endsWith('།')).toBe(true);
    }
    expect(result.corrected).toBe(text);
    expect(result.isCorrect).toBe(true);
    expect(result.honorificRegister).toBe('standard');
  });
});

describe('translation of a long text', () => {
  it('translates in pieces and joins them with the original breaks', async () => {
    mockInvoke.mockImplementation(async (messages: BaseMessage[]) => JSON.stringify({ translated_text: `[${askedText(messages).length}]`, notes: null }));
    const text = longEnglish();
    const result = await translationService.translate({ text, sourceLang: 'en', targetLang: 'fr' });
    const asked = mockInvoke.mock.calls.map((c) => askedText(c[0]));
    expect(asked.length).toBeGreaterThan(1);
    for (const piece of asked) expect(text.includes(piece)).toBe(true);
    // Each piece's answer, in order, with the paragraph breaks that were between the pieces.
    const pieces = result.translated.split(/\n\n|(?<=\]) (?=\[)/);
    expect(pieces.map((p) => Number(p.slice(1, -1)))).toEqual(asked.map((a) => a.length));
    expect(result.translated.includes('\n\n')).toBe(true);
  });

  it('is one call with the feature off', async () => {
    mockEnv.AI_LONG_TEXT_CHUNKING_ENABLED = false;
    mockInvoke.mockResolvedValue(JSON.stringify({ translated_text: 'Bonjour', notes: null }));
    const result = await translationService.translate({ text: longEnglish(), sourceLang: 'en', targetLang: 'fr' });
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(result.translated).toBe('Bonjour');
  });
});
