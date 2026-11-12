/**
 * The Tibetan rule safety net: repairs a model can miss (particle agreement, shad / tsheg), applied to
 * the model's corrected text. Pure rules first, then through the real grammar service with a fake model.
 */

import { applyTibetanRuleFixes } from '../../src/utils/tibetan/rule-fixes';
import { detectParticleErrors, explainParticle } from '../../src/utils/tibetan/particles';
import { HONORIFIC_PAIRS } from '../../src/utils/tibetan/honorifics';
import { GRAMMAR_SYSTEM_PROMPT, GRAMMAR_TIBETAN_ADDENDUM } from '../../src/modules/grammar/grammar.prompt';

describe('applyTibetanRuleFixes()', () => {
  it.each([
    ['genitive after ད', 'དཔེ་མཛོད་གི་ནང་ལ་ཡོད།', 'དཔེ་མཛོད་ཀྱི་ནང་ལ་ཡོད།'],
    ['genitive after an open syllable joins', 'ཁོ་ཀྱི་ཕ་མ་ཡོད།', 'ཁོའི་ཕ་མ་ཡོད།'],
    ['ergative after an open syllable joins', 'ང་ཚོ་ཀྱིས་ལས་ཀ་བྱས།', 'ང་ཚོས་ལས་ཀ་བྱས།'],
    ['la-don after ལ', 'རྒྱལ་ཏུ་སོང་།', 'རྒྱལ་དུ་སོང་།'],
    ['la-don after an open syllable joins', 'ལྷ་ས་དུ་སོང་།', 'ལྷ་སར་སོང་།'],
    ['concessive after ད', 'ཡོད་ཡང་ཁོ་མི་འགྲོ།', 'ཡོད་ཀྱང་ཁོ་མི་འགྲོ།'],
    ['connective after ང', 'ཆུང་ཅིང་བཟང་།', 'ཆུང་ཞིང་བཟང་།'],
    ['sentence-final particle after ས', 'ཁོས་བྲིས་དོ།', 'ཁོས་བྲིས་སོ།'],
    ['question particle after ན', 'ཁྱེད་ཡིན་དམ།', 'ཁྱེད་ཡིན་ནམ།'],
    ['tsheg before a shad', 'ཁོ་ཚོ་ཕྱིན་ཡོད་།', 'ཁོ་ཚོ་ཕྱིན་ཡོད།'],
    ['shad right after ང needs its tsheg', 'ཁོ་ཚོ་སོང།', 'ཁོ་ཚོ་སོང་།'],
    // A suffix འ is dropped when a particle joins (regression: the rules wrote དགའའི, བཀའས, མཐའར)
    ['genitive after a suffix འ joins and drops the འ', 'ཁོ་དགའ་གི་ཁང་པ་རེད།', 'ཁོ་དགའི་ཁང་པ་རེད།'],
    ['ergative after a suffix འ joins and drops the འ', 'བཀའ་གིས་བསྒྲགས་སོང་།', 'བཀས་བསྒྲགས་སོང་།'],
    ['la-don after a suffix འ joins and drops the འ', 'མཐའ་དུ་སླེབས་སོང་།', 'མཐར་སླེབས་སོང་།'],
    ['la-don ཏུ after ཕྱིན is still corrected (only ཀུན keeps ཏུ)', 'ཕྱིན་ཏུ་སོང་།', 'ཕྱིན་དུ་སོང་།'],
  ])('%s', (_name, input, expected) => {
    const { text, applied } = applyTibetanRuleFixes(input);
    expect(text).toBe(expected);
    expect(applied.particles + applied.shad).toBeGreaterThan(0);
  });

  it.each([
    'དཔེ་མཛོད་ཀྱི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད།',
    'ང་ཚོས་ལས་ཀ་བྱས་སོ།',
    'ཁོ་ཚོ་སོང་།', // the tsheg after ང stays
    'ཁོ་ཚོ་ཞིང་ཁར་ཕྱིན་པ་རེད།', // ཞིང་ཁ "field": not a connective
    'ཀློག་ཞིང་བསྡད།', // a ཞིང/ཤིང connective that disagrees is only ever described, never rewritten
    'ལྗོན་ཤིང་ཆེན་པོ་ཞིག་འདུག།', // ཤིང "tree"
    'བུ་མོ་དེ་ཡག་པོ་རེད།', // མོ "girl": not a sentence-final particle
    'ཁོང་ཡི་གེ་ཀློག་གི་ཡོད།', // ཡི་གེ "letter"; གི་ཡོད is the imperfective
    'ང་ལྷ་སར་འགྲོ་གི་མ་རེད།', // གི་མ་རེད
    'འོན་ཀྱང་ཁོ་མི་འགྲོ།', // འོན་ཀྱང "however"
    // da-drag words keep their old particle forms (regression: ཀུན་ཏུ was "corrected" to ཀུན་དུ)
    'ཀུན་ཏུ་བཟང་པོ་རེད།',
    'ཁོ་ཀུན་ཏུ་ཡོང་གི་ཡོད།',
    'ཁོ་ཚོ་ཀུན་དུ་ཡོད།', // the modern spelling is accepted too
    'ཁོ་དགའི་ཁང་པ་རེད།', // already joined
    'Hello world.',
    '',
  ])('leaves correct text alone: %s', (text) => {
    expect(applyTibetanRuleFixes(text)).toEqual({ text, applied: { particles: 0, shad: 0 } });
  });

  it('explains a joined particle after a suffix འ with the right spelling', () => {
    const issues = detectParticleErrors('མཐའ་དུ་སླེབས་སོང་།');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ found: 'འ་དུ', suggest: 'ར', cls: 'འ' });
    expect(explainParticle(issues[0])).toContain('(མཐར)');
    expect(explainParticle(issues[0])).not.toContain('མཐའར');
  });

  it('is idempotent', () => {
    const once = applyTibetanRuleFixes('ང་ཚོ་ཀྱིས་ལྷ་ས་དུ་སོང་། ཡོད་ཡང་ཁོ་མི་འགྲོ།').text;
    expect(applyTibetanRuleFixes(once).text).toBe(once);
  });
});

// ── Through the real grammar service ─────────────────────────────────────────────────────────
const mockEnv: Record<string, unknown> = {
  PORT: '3000',
  NODE_ENV: 'test',
  JWT_SECRET: 'test_jwt_secret_minimum_32_chars_here',
  AI_PROVIDER: 'gemini',
  GEMINI_API_KEY: 'test-key',
  GEMINI_MODEL: 'gemini-2.5-flash-lite',
  OPENAI_API_KEY: 'test-key',
  OPENAI_MODEL: 'gpt-4o',
  ANTHROPIC_API_KEY: 'test-key',
  ANTHROPIC_MODEL: 'claude-opus-4-6',
  AI_ENGLISH_CHAIN_ENABLED: false,
  AI_FALLBACK_ENABLED: false,
  TIBETAN_RULES_ENABLED: true,
  TIBETAN_PROMPT_HINTS_ENABLED: true,
  REDIS_URL: undefined,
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

const reply = (fixed: string) => JSON.stringify({ fixed_text: fixed, honorific_register: 'standard' });

describe('grammar service, Tibetan rule safety net', () => {
  beforeEach(() => {
    modelAnswer.mockReset();
    mockEnv.TIBETAN_RULES_ENABLED = true;
    mockEnv.TIBETAN_PROMPT_HINTS_ENABLED = true;
  });

  it('repairs a particle the model left wrong, and says why', async () => {
    const text = 'དཔེ་མཛོད་གི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད། ཁོ་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད།';
    modelAnswer.mockResolvedValue(reply(text)); // the model changed nothing

    const result = await grammarService.check({ text, language: 'bo' });

    expect(result.corrected).toBe('དཔེ་མཛོད་ཀྱི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད། ཁོ་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད།');
    expect(result.isCorrect).toBe(false);
    expect(result.corrections).toHaveLength(1);
    expect(result.corrections[0]).toMatchObject({ original: 'གི', replacement: 'ཀྱི', error_type: 'grammar' });
    expect(result.corrections[0].explanation).toBe('After a final ད the genitive particle is ཀྱི, not གི.');
    expect(text.slice(result.corrections[0].start_index, result.corrections[0].end_index)).toBe('གི');
  });

  it('keeps what the model fixed and adds what it missed', async () => {
    const text = 'ང་ཚོ་ཀྱིས་ལོ་གསར་ལ་གསོལ་ཚིགས་བཤམས་པ་ཡིན། ཁོ་ཚོ་ཞིང་ཁར་ཕྱིན་ཡོད་།';
    // the model fixed the shad but not the ergative
    modelAnswer.mockResolvedValue(reply('ང་ཚོ་ཀྱིས་ལོ་གསར་ལ་གསོལ་ཚིགས་བཤམས་པ་ཡིན། ཁོ་ཚོ་ཞིང་ཁར་ཕྱིན་ཡོད།'));

    const result = await grammarService.check({ text, language: 'bo' });

    expect(result.corrected).toBe('ང་ཚོས་ལོ་གསར་ལ་གསོལ་ཚིགས་བཤམས་པ་ཡིན། ཁོ་ཚོ་ཞིང་ཁར་ཕྱིན་ཡོད།');
    expect(result.corrections.map((c) => c.original)).toEqual(['ཚོ་ཀྱིས', 'ཡོད་']);
  });

  it('the kill switch returns the model text unchanged', async () => {
    mockEnv.TIBETAN_RULES_ENABLED = false;
    const text = 'དཔེ་མཛོད་གི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད། ཁོ་ཚོ་ཁྱིམ་དུ་སོང་།';
    modelAnswer.mockResolvedValue(reply(text));

    const result = await grammarService.check({ text, language: 'bo' });

    expect(result.corrected).toBe(text);
    expect(result.isCorrect).toBe(true);
  });

  it('never touches English', async () => {
    const text = 'She goes to school every day with her friends.';
    modelAnswer.mockResolvedValue(reply(text));

    const result = await grammarService.check({ text, language: 'en' });

    expect(result.corrected).toBe(text);
    expect(result.corrections).toEqual([]);
  });

  describe('the Tibetan prompt checklist', () => {
    const systemPromptSent = (): string => {
      const messages = modelAnswer.mock.calls[0][0] as Array<{ content: string }>;
      return messages[0].content;
    };

    it('is added to the system prompt for Tibetan text', async () => {
      const text = 'རྒན་ལགས་ད་ལྟ་ཉལ་གྱི་ཡོད་རེད། ཁོང་ལོ་ན་བདུན་ཅུ་ཡིན།';
      modelAnswer.mockResolvedValue(reply(text));
      await grammarService.check({ text, language: 'bo' });
      expect(systemPromptSent()).toContain('TIBETAN CHECKLIST');
      expect(systemPromptSent()).toContain('ཉལ→གཟིམས');
    });

    it('is NOT added for English, so English prompts and their cache prefix stay the same', async () => {
      const text = 'The weather is very nice today, and we are going to the park.';
      modelAnswer.mockResolvedValue(reply(text));
      await grammarService.check({ text, language: 'en' });
      expect(systemPromptSent()).not.toContain('TIBETAN CHECKLIST');
    });

    it('can be switched off', async () => {
      mockEnv.TIBETAN_PROMPT_HINTS_ENABLED = false;
      const text = 'ཁོ་ཚོ་ཁྱིམ་དུ་སོང་། ཨ་མས་ཇ་བསྐོལ་ཡོད།';
      modelAnswer.mockResolvedValue(reply(text));
      await grammarService.check({ text, language: 'bo' });
      expect(systemPromptSent()).not.toContain('TIBETAN CHECKLIST');
    });

    it('lists every honorific pair the classifier knows (one list, two uses)', () => {
      for (const [plain, honorific] of HONORIFIC_PAIRS) {
        expect(GRAMMAR_TIBETAN_ADDENDUM).toContain(`${plain}→${honorific}`);
      }
    });

    it('has no curly braces (the text goes through the prompt template)', () => {
      expect(GRAMMAR_TIBETAN_ADDENDUM).not.toMatch(/[{}]/);
      expect(GRAMMAR_SYSTEM_PROMPT + GRAMMAR_TIBETAN_ADDENDUM).toContain('=== TIBETAN RULES ===');
    });
  });
});
