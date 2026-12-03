/**
 * The "possible issue" channel: a rule that is unsure (FLAG) never changes the text; the grammar service
 * reports it in `possibleIssues`, with offsets into the ORIGINAL text, even when corrections before it
 * changed the length of the text.
 */
const mockEnv: Record<string, unknown> = {
  PORT: '3000', NODE_ENV: 'test', JWT_SECRET: 'test_jwt_secret_minimum_32_chars_here', AI_PROVIDER: 'gemini',
  GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'gemini-2.5-flash-lite', AI_ENGLISH_CHAIN_ENABLED: false, AI_FALLBACK_ENABLED: false,
  TIBETAN_RULES_ENABLED: true, TIBETAN_PROMPT_HINTS_ENABLED: true, REDIS_URL: undefined,
};
const modelAnswer = jest.fn();
jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(() => ({ invoke: (...a: unknown[]) => modelAnswer(...a), stream: jest.fn(), model: {} })),
  getAiProviderForTask: jest.fn(() => ({ invoke: (...a: unknown[]) => modelAnswer(...a), stream: jest.fn(), model: {} })),
  getAiProviderForModel: jest.fn(() => ({ invoke: (...a: unknown[]) => modelAnswer(...a), stream: jest.fn(), model: {} })),
  initAiProvider: jest.fn(),
  resetAiProvider: jest.fn(),
}));
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/repositories/token-quota.repository', () => ({ tokenQuotaRepository: { recordUsage: jest.fn() } }));
jest.mock('../../src/config/env', () => ({ env: mockEnv }));

import { grammarService } from '../../src/modules/grammar/grammar.service';
import { flagsForOriginal, runTibetanRules } from '../../src/utils/tibetan/engine';
import type { RuleFinding } from '../../src/utils/tibetan/rules/types';

const reply = (fixed: string) => JSON.stringify({ fixed_text: fixed, honorific_register: 'standard' });
const flag = (start: number, end: number): RuleFinding => ({ ruleId: 'T', action: 'flag', start, end, replacement: 'x', options: ['x'], type: 'grammar', subtype: 't', explanation: 'e' });

describe('flagsForOriginal()', () => {
  const original = 'ab cd ef';
  const fixed = 'abXX cd ef'; // "ab" → "abXX" at 0..2
  const corrections = [{ start_index: 0, end_index: 2, replacement: 'abXX' }];

  it('shifts a flag after a correction back to the original offsets', () => {
    const [f] = flagsForOriginal([flag(5, 7)], corrections, original, fixed); // "cd" in fixed
    expect(original.slice(f.start, f.end)).toBe('cd');
  });
  it('drops a flag that touches a correction', () => {
    expect(flagsForOriginal([flag(1, 4)], corrections, original, fixed)).toEqual([]);
  });
  it('drops a flag whose words are not the same in both texts', () => {
    expect(flagsForOriginal([flag(5, 7)], corrections, original, 'abXX zz ef')).toEqual([]);
  });
});

describe('grammar service possible issues', () => {
  beforeEach(() => modelAnswer.mockReset());

  it('reports an unsure rule as a possible issue and leaves the text as it was', async () => {
    const text = 'ཁོ་ཚོས་སློབ་གྲྭར་འགྲོ་གི་ཡོད།'; // ergative with "go": CASE-15 FLAG
    modelAnswer.mockResolvedValue(reply(text));
    const r = await grammarService.check({ text, language: 'bo' });
    expect(r.corrected).toBe(text);
    expect(r.corrections).toEqual([]);
    expect(r.possibleIssues?.length).toBeGreaterThan(0);
    const p = r.possibleIssues![0];
    expect(text.slice(p.start_index, p.end_index)).toBe(p.original);
    expect(p.options.length).toBeGreaterThan(0);
  });

  it('keeps possible-issue offsets right when a correction before it changed the length', async () => {
    const text = 'དཔེ་མཛོད་གི་ནང་ལ་དཔེ་ཆ་ཡོད། ཁོ་ཚོས་སློབ་གྲྭར་འགྲོ་གི་ཡོད།';
    modelAnswer.mockResolvedValue(reply(text));
    const r = await grammarService.check({ text, language: 'bo' });
    expect(r.corrections.map((c) => c.replacement)).toContain('ཀྱི');
    for (const p of r.possibleIssues ?? []) expect(text.slice(p.start_index, p.end_index)).toBe(p.original);
  });

  // Reviewer 2026-12-02: an ergative is optional in a present-tense clause. The model's added ergative is not
  // applied; the user gets it as a card on their own words and can accept it.
  it('offers an ergative the model added in a present-tense clause as an optional card, not a fix', async () => {
    const text = 'དཔེ་མཛོད་གི་ནང་ལ་ཨ་མ་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད།';
    modelAnswer.mockResolvedValue(reply('དཔེ་མཛོད་ཀྱི་ནང་ལ་ཨ་མས་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད།'));
    const r = await grammarService.check({ text, language: 'bo' });
    expect(r.corrected).toBe('དཔེ་མཛོད་ཀྱི་ནང་ལ་ཨ་མ་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད།');
    const card = r.possibleIssues?.find((p) => p.rule_id === 'CASE-25');
    expect(card).toBeDefined();
    expect(text.slice(card!.start_index, card!.end_index)).toBe(card!.original);
    expect(card!.options).toEqual(['མས']);
  });

  it('no possible issues on correct text', async () => {
    const text = 'ཁོ་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད།';
    modelAnswer.mockResolvedValue(reply(text));
    const r = await grammarService.check({ text, language: 'bo' });
    expect(r.possibleIssues).toEqual([]);
    expect(runTibetanRules(text).flags).toEqual([]);
  });

  it('no possible issues when the rules are switched off', async () => {
    mockEnv.TIBETAN_RULES_ENABLED = false;
    const text = 'ཁོ་ཚོས་སློབ་གྲྭར་འགྲོ་གི་ཡོད།';
    modelAnswer.mockResolvedValue(reply(text));
    const r = await grammarService.check({ text, language: 'bo' });
    expect(r.possibleIssues).toEqual([]);
    mockEnv.TIBETAN_RULES_ENABLED = true;
  });
});

// Step 5 of the Tibetan plan: the model picks among the options of a possible issue in a second, small call.
describe('grammar service: the model chooses a rule option', () => {
  const text = 'ཁོ་ཚོས་སློབ་གྲྭར་འགྲོ་གི་ཡོད།'; // CASE-15 card: an ergative with "go"
  beforeEach(() => {
    modelAnswer.mockReset();
    mockEnv.TIBETAN_AI_CHOICE_ENABLED = true;
  });
  afterEach(() => {
    mockEnv.TIBETAN_AI_CHOICE_ENABLED = undefined;
  });

  it('applies the option the model picks, and asks only about the possible issues', async () => {
    const [flag] = runTibetanRules(text).flags;
    modelAnswer.mockResolvedValueOnce(reply(text)).mockResolvedValueOnce('{"choices": [1]}');
    const r = await grammarService.check({ text: `${text} `, language: 'bo' });
    expect(modelAnswer).toHaveBeenCalledTimes(2);
    const expected = text.slice(0, flag.start) + flag.options![0] + text.slice(flag.end);
    expect(r.corrected.trim()).toBe(expected);
    expect(r.corrections.length).toBeGreaterThan(0);
    expect(r.possibleIssues?.some((p) => p.rule_id === flag.ruleId && p.start_index === flag.start)).toBe(false);
    // the second call carries the choice prompt and the spot, not the grammar prompt
    const [messages] = modelAnswer.mock.calls[1] as [Array<{ content: string }>];
    expect(String(messages[0].content)).toContain('rule checker');
    expect(String(messages[1].content)).toContain(flag.options![0]);
  });

  it('keeps the words and the card when the model picks 0', async () => {
    modelAnswer.mockResolvedValueOnce(reply(text)).mockResolvedValueOnce('{"choices": [0]}');
    const r = await grammarService.check({ text: `${text}  `, language: 'bo' });
    expect(r.corrected.trim()).toBe(text);
    expect(r.possibleIssues?.length).toBeGreaterThan(0);
  });

  it('keeps the card when the choice answer is unreadable (never fails the check)', async () => {
    modelAnswer.mockResolvedValueOnce(reply(text)).mockResolvedValue('I think the first one');
    const r = await grammarService.check({ text: `${text}   `, language: 'bo' });
    expect(r.corrected.trim()).toBe(text);
    expect(r.possibleIssues?.length).toBeGreaterThan(0);
  });

  it('makes no second call when there is nothing to choose', async () => {
    const clean = 'ཁོ་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད།';
    modelAnswer.mockResolvedValue(reply(clean));
    await grammarService.check({ text: clean, language: 'bo' });
    expect(modelAnswer).toHaveBeenCalledTimes(1);
  });
});
