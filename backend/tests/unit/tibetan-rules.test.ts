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
    // after a pronoun the joined ར is the default too (reviewer 2026-12-03; ལ is named as the other option)
    ['la-don after a pronoun joins', 'ངས་ཁོ་མོ་དུ་དྲིན་ལན་འཇལ་བར་འདོད།', 'ངས་ཁོ་མོར་དྲིན་ལན་འཇལ་བར་འདོད།'],
    ['la-don after ཚོ joins', 'ང་ཚོ་ཏུ་ཡི་གེ་ཞིག་སྐུར་སོང་།', 'ང་ཚོར་ཡི་གེ་ཞིག་སྐུར་སོང་།'],
    ['la-don ཏུ after ཕྱིན is still corrected (only ཀུན keeps ཏུ)', 'ཕྱིན་ཏུ་སོང་།', 'ཕྱིན་དུ་སོང་།'],
    // the guards for look-alike words must not switch the real rule off
    ['sentence-final particle after ལ is still ལོ', 'དོན་དེ་རྒྱལ་སོ།', 'དོན་དེ་རྒྱལ་ལོ།'],
    ['question particle after ལ is still ལམ', 'དེ་གསལ་སམ།', 'དེ་གསལ་ལམ།'],
    ['a wrong ལོ after a verb is still corrected (only year words and hearsay keep ལོ)', 'དེ་ལྟར་གྱུར་ལོ།', 'དེ་ལྟར་གྱུར་རོ།'],
    ['genitive before མིག is still fixed (མི… is not the auxiliary མིན)', 'ཁོ་གི་མིག་ན་གི་འདུག', 'ཁོའི་མིག་ན་གི་འདུག'],
    ['concessive ཡང before an ordinary word is still fixed', 'ཡོད་ཡང་ཆེན་པོ་མི་འདུག', 'ཡོད་ཀྱང་ཆེན་པོ་མི་འདུག'],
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
    'ལྗོན་ཤིང་ཆེན་པོ་ཞིག་འདུག', // ཤིང "tree" (no shad after a final ག, as the reviewed data writes it)
    'བུ་མོ་དེ་ཡག་པོ་རེད།', // མོ "girl": not a sentence-final particle
    'ཁོང་ཡི་གེ་ཀློག་གི་ཡོད།', // ཡི་གེ "letter"; གི་ཡོད is the imperfective
    'ང་ལྷ་སར་འགྲོ་གི་མ་རེད།', // གི་མ་རེད
    'འོན་ཀྱང་ཁོ་མི་འགྲོ།', // འོན་ཀྱང "however"
    // da-drag words keep their old particle forms (regression: ཀུན་ཏུ was "corrected" to ཀུན་དུ)
    'ཀུན་ཏུ་བཟང་པོ་རེད།',
    'ཁོ་ཀུན་ཏུ་ཡོང་གི་ཡོད།',
    'ཁོ་ཚོ་ཀུན་དུ་ཡོད།', // the modern spelling is accepted too
    'ཁོ་དགའི་ཁང་པ་རེད།', // already joined
    // False alarms found by the draft trap cases (2026-11-09)
    'ཁྱེད་རང་གིས་རྒྱལ་ཁ་ཐོབ་པར་ཡི་རང་ཞུ།', // ཡི་རང "rejoice": ཡི is not a genitive
    'ཕམ་ཉེས་བྱུང་ཡང་ཁོང་ཡི་མུག་མ་སོང་།', // ཡི་མུག "despair"
    'བླ་མ་དང་ཡི་དམ་ལ་གསོལ་བ་བཏབ།', // ཡི་དམ "tutelary deity"
    'ད་ལོ་ནི་མེ་ཕོ་རྟ་ལོ།', // ལོ "year" at the end: not a sentence-final particle
    'ཁོ་སང་ཉིན་ཡོང་གི་ཡིན་ལོ།', // hearsay ལོ
    'ཁ་སང་ངས་ཁྲོམ་ལ་ཨ་ཅག་ཡང་ཆེན་མཐོང་བྱུང་།', // the name ཡང་ཆེན: ཡང is not "also"
    'བཀྲ་ཤིས་ཡང་འཛོམས་དེ་རིང་ཡོང་སོང་།', // the name ཡང་འཛོམས (after ས a real "also" would be ཀྱང)
    'ངས་ད་ལྟ་ཧ་གོ།', // ཧ་གོ "understand": གོ is the verb, not a sentence-final particle
    'ཚང་མས་ལས་ཀ་སོ་སོ།', // སོ་སོ "each"
    'འདི་ནི་ལྷ་སར་འགྲོ་སའི་ལམ།', // ལམ "road" at the end: not a question particle
    // A misspelled word next to something that looks like a particle is left for the model / spelling rules
    'ང་ཚོས་ཨ་མར་ཡི་གི་ཞིག་བྲིས་པ་ཡིན།', // ཡི་གི is a misspelled ཡི་གེ, never ཡིའི
    'སང་ཉིན་ང་ཚོ་ཞིང་ཁར་འགྲོ་གི་ཡིནས།', // misspelled auxiliary: གི is still the imperfective, never འགྲོའི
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

  it('after a person, names the separate ལ as the other correct la-don', () => {
    const [person] = detectParticleErrors('ངས་ཁོ་མོ་དུ་དྲིན་ལན་འཇལ།');
    expect(person.suggest).toBe('ར');
    expect(explainParticle(person)).toContain('a separate ལ is also correct');
    const [place] = detectParticleErrors('ལྷ་ས་དུ་སོང་།');
    expect(explainParticle(place)).not.toContain('ལ is also correct');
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
