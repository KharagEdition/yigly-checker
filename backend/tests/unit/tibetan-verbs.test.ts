/**
 * Verb rules of the Tibetan rule engine (src/utils/tibetan/rules/verbs.ts): every rule with wrong text it
 * must catch (exact output) and correct look-alike text it must leave alone.
 */
import { runTibetanRules } from '../../src/utils/tibetan/engine';
import { connectorAfter, isPastOnly, isPresentOnly, nominalizerAfter, pastsOf, presentsOf } from '../../src/utils/tibetan/rules/verb-lexicon';

const run = (text: string) => runTibetanRules(text, { groups: ['verb'] });
/** Flags as [rule, flagged text, options]. */
const flags = (text: string) => {
  const r = run(text);
  return r.flags.map((f) => [f.ruleId, r.text.slice(f.start, f.end), f.options]);
};
const autos = (text: string) => run(text).applied.map((f) => f.ruleId);

/** Nothing applied and nothing flagged. */
function expectUntouched(text: string): void {
  const r = run(text);
  expect({ text: r.text, applied: r.applied.map((f) => f.ruleId), flags: r.flags.map((f) => f.ruleId) }).toEqual({ text, applied: [], flags: [] });
}

describe('verb lexicon', () => {
  it('pairs present and past stems from the table, the written past first (reviewer 2026-12-02: བཟས, also ཟོས)', () => {
    expect(pastsOf('ཉོ').forms).toEqual(['ཉོས']);
    expect(pastsOf('ཟ').forms).toEqual(['བཟས', 'ཟོས']);
    expect(pastsOf('འགྲོ').forms).toEqual(['ཕྱིན']);
    expect(presentsOf('ཕྱིན').forms).toEqual(['འགྲོ']);
    expect(pastsOf('འཆད')).toEqual({ forms: ['བཤད', 'ཆད'], ambiguous: true });
  });

  it('knows which forms are only present or only past', () => {
    expect(isPresentOnly('གཏོང')).toBe(true);
    expect(isPastOnly('བཏང')).toBe(true);
    expect(isPresentOnly('ཡོང')).toBe(false); // same in every tense
    expect(isPastOnly('བཤད')).toBe(false); // also an everyday present
    expect(isPastOnly('སོང')).toBe(true);
  });

  it('spells the linker and the nominaliser after a stem', () => {
    expect([connectorAfter('འགྲོ'), connectorAfter('བྱེད'), connectorAfter('ཉན'), connectorAfter('ཀློག')]).toEqual(['གི', 'ཀྱི', 'གྱི', 'གི']);
    expect([nominalizerAfter('བཏང'), nominalizerAfter('ཕྱིན'), nominalizerAfter('བྱས'), nominalizerAfter('ཚར')]).toEqual(['བ', 'པ', 'པ', 'བ']);
  });
});

describe('VERB-CONN-02: auxiliary + ནས', () => {
  it.each([
    ['སྒྲོལ་མས་ཁྲོམ་ནས་ཤིང་ཏོག་ཉོ་གི་ཡོད་ནས་ཁྱིམ་དུ་ལོག་སོང་།', 'སྒྲོལ་མས་ཁྲོམ་ནས་ཤིང་ཏོག་ཉོས་ནས་ཁྱིམ་དུ་ལོག་སོང་།'],
    ['ཁོས་ཇ་འཐུང་གི་འདུག་ནས་ཕྱིན་སོང་།', 'ཁོས་ཇ་འཐུངས་ནས་ཕྱིན་སོང་།'],
    ['ངས་ཡི་གེ་འབྲི་གི་ཡོད་རེད་ནས་སྦྲག་ཁང་དུ་བཏང་བ་ཡིན།', 'ངས་ཡི་གེ་བྲིས་ནས་སྦྲག་ཁང་དུ་བཏང་བ་ཡིན།'],
    ['ཨ་ཞང་ཁྱིམ་ལ་ལོག་གི་ཡོད་ནས་ཉལ་སོང་།', 'ཨ་ཞང་ཁྱིམ་ལ་ལོག་ནས་ཉལ་སོང་།'],
    ['བུ་མོས་གོས་འཁྲུད་ཀྱི་ཡོད་ནས་ཉི་མར་བསྐམས་སོང་།', 'བུ་མོས་གོས་བཀྲུས་ནས་ཉི་མར་བསྐམས་སོང་།'],
  ])('%s', (input, expected) => {
    const r = run(input);
    expect(r.text).toBe(expected);
    expect(r.applied.map((f) => [f.ruleId, f.action, f.subtype])).toEqual([['VERB-CONN-02', 'auto', 'verb_connective']]);
  });

  it('flags instead when two verbs share the present stem', () => {
    expect(flags('དགེ་རྒན་གྱིས་དཔེ་ཆ་འཆད་ཀྱི་ཡོད་ནས་ཕེབས་སོང་།')).toEqual([['VERB-CONN-02', 'འཆད་ཀྱི་ཡོད་ནས', ['བཤད་ནས', 'ཆད་ནས']]]);
  });

  it.each([
    'ཁོས་ཤ་ཉོས་ནས་ཁྱིམ་ལ་ལོག་སོང་།',
    'ཁོ་ཚོང་ཁང་ནས་ཤ་ཉོ་གི་ཡོད།',
    'ང་ལ་དངུལ་ཡོད་ནས་ཉོས་པ་ཡིན།',
    'ཁོ་ཁྱིམ་ལ་ཡོད་ནས་ང་དགའ་པོ་བྱུང་།',
    'བོད་ཀྱི་ཡོད་ནས་རྒྱ་གར་གྱི་མེད།',
  ])('leaves alone: %s', expectUntouched);
});

describe('VERB-CONN-01: present stem + ནས', () => {
  it.each([
    ['ཨ་མས་ཚལ་ཉོ་ནས་ཁྱིམ་དུ་ལོག་སོང་།', 'ཨ་མས་ཚལ་ཉོས་ནས་ཁྱིམ་དུ་ལོག་སོང་།'],
    ['ཁོས་ཁ་ལག་ཟ་ནས་ཉལ་སོང་།', 'ཁོས་ཁ་ལག་བཟས་ནས་ཉལ་སོང་།'],
    ['བུ་དེས་ལག་པ་འཁྲུད་ནས་ཁ་ལག་ཟོས་སོང་།', 'བུ་དེས་ལག་པ་བཀྲུས་ནས་ཁ་ལག་ཟོས་སོང་།'],
    ['ཁོས་ང་ལ་དྲི་བ་འདྲི་ནས་ཕྱིན་སོང་།', 'ཁོས་ང་ལ་དྲི་བ་དྲིས་ནས་ཕྱིན་སོང་།'],
  ])('auto when the sentence reports one witnessed event: %s', (input, expected) => {
    expect(run(input).text).toBe(expected);
    expect(autos(input)).toEqual(['VERB-CONN-01']);
  });

  it('flags with the narrative ending, and for motion verbs ("while going")', () => {
    expect(flags('ངས་དེབ་དེ་ཀློག་ནས་ཉལ་བ་ཡིན།')).toEqual([['VERB-CONN-01', 'ཀློག', ['བཀླགས']]]);
    expect(flags('ཁོ་ཁྲོམ་ལ་འགྲོ་ནས་ཤ་ཉོས་སོང་།')).toEqual([['VERB-CONN-01', 'འགྲོ', ['ཕྱིན']]]);
    expect(run('ཁོ་ཁྲོམ་ལ་འགྲོ་ནས་ཤ་ཉོས་སོང་།').applied).toEqual([]);
  });

  it.each([
    'ངས་ཉིན་ལྟར་དེབ་ཀློག་ནས་ཉལ་གྱི་ཡོད།', // habit: "read and then sleep"
    'སང་ཉིན་ང་ཁྲོམ་ལ་འགྲོ་ནས་ཤ་ཉོ་གི་ཡིན།', // plan
    'ཤ་དུམ་བུར་གཅོད་ནས་སྣོད་ནང་དུ་བླུགས་དགོས།', // instruction
    'ངས་ལག་ལེན་ནས་མང་པོ་ཤེས་སོང་།', // ལག་ལེན "practice" + from
    'ད་ལྟ་ནས་ཆར་པ་བབས་སོང་།', // ད་ལྟ་ནས "from now"
    'ཁོས་རྒྱུགས་སྤྲོད་ནས་སྐར་མ་ལེགས་པོ་ཐོབ་སོང་།', // རྒྱུགས་སྤྲོད "exam"
    'ཁོ་རྟ་ཞོན་ནས་ཕྱིན་སོང་།', // not one of the clear verbs
    'སྔོན་མ་ཁོས་ཉིན་ལྟར་ཤིང་གཅོད་ནས་འཚོ་བ་བསྐྱལ་བ་རེད།', // past habit
    'ཁོས་ཤ་བཅད་ནས་ཕྱིན་སོང་།',
    'ཁོང་གིས་ལས་བྱེད་ནས་གནས་ཚུལ་གོ་སོང་།', // ལས་བྱེད "staff" + from
  ])('leaves alone: %s', expectUntouched);
});

describe('VERB-NEG-02: negative of the auxiliary after verb + གི', () => {
  it.each([
    ['ང་ཤ་ཟ་གི་མི་ཡོད།', 'ང་ཤ་ཟ་གི་མེད།'],
    ['ཁོ་ལས་ཀ་བྱེད་ཀྱི་མ་འདུག', 'ཁོ་ལས་ཀ་བྱེད་ཀྱི་མི་འདུག'],
    ['ཁོ་མོ་སང་ཉིན་འགྲོ་གི་མི་རེད།', 'ཁོ་མོ་སང་ཉིན་འགྲོ་གི་མ་རེད།'],
    ['ངས་དེ་ཉོ་གི་མི་ཡིན།', 'ངས་དེ་ཉོ་གི་མིན།'],
    ['ཁོ་ཚོ་ཆང་འཐུང་གི་མི་ཡོད་རེད།', 'ཁོ་ཚོ་ཆང་འཐུང་གི་ཡོད་མ་རེད།'],
    // ཐུབ "can" and ཤེས "know" are not deliberate acts: never ཀྱི་མི་ཡིན (reviewer 2026-12-02 and 2026-12-03)
    ['ང་དེ་རིང་སླེབས་ཐུབ་ཀྱི་མི་ཡིན།', 'ང་དེ་རིང་སླེབས་ཐུབ་ཀྱི་མེད།'],
    ['ཁོ་ཨིན་ཇི་ཤེས་ཀྱི་མི་ཡིན།', 'ཁོ་ཨིན་ཇི་ཤེས་ཀྱི་མེད།'],
  ])('%s', (input, expected) => {
    const r = run(input);
    expect(r.text).toBe(expected);
    expect(r.applied.map((f) => [f.ruleId, f.subtype])).toEqual([['VERB-NEG-02', 'verb_negation']]);
  });

  it.each([
    'ལྷ་སར་བོད་ཀྱི་མི་ཡོད།', // "there are people of Tibet"
    'འདི་ཁོང་གི་མི་རེད།', // "this is his man"
    'ཁོ་གང་གི་མི་རེད།',
    'ཁོ་ཤ་ཟ་གི་མི་འདུག',
    'ང་ད་ལྟ་འགྲོ་གི་མེད།',
    'ཁོ་ཡོང་གི་མ་རེད།',
    'ཁོ་ཨིན་ཇི་ཤེས་ཀྱི་མི་འདུག',
  ])('leaves alone: %s', expectUntouched);

  it('names the other negative of ཤེས in the explanation', () => {
    const r = run('ཁོ་ཨིན་ཇི་ཤེས་ཀྱི་མི་ཡིན།');
    expect(r.applied[0].explanation).toContain('ཤེས་ཀྱི་མི་འདུག');
  });
});

describe('VERB-NEG-03: ཡོད་མ་རེད', () => {
  it('fixes ཡོད་མི་རེད', () => {
    expect(run('ཁོ་ད་ལྟ་ཁྱིམ་ལ་ཡོད་མི་རེད།').text).toBe('ཁོ་ད་ལྟ་ཁྱིམ་ལ་ཡོད་མ་རེད།');
    expect(run('ཚོང་ཁང་དེར་ཤ་བཙོངས་ཡོད་མི་རེད།').text).toBe('ཚོང་ཁང་དེར་ཤ་བཙོངས་ཡོད་མ་རེད།');
  });

  it('flags sentence-final མེད་རེད', () => {
    expect(flags('དེབ་དེ་ང་ལ་མེད་རེད།')).toEqual([['VERB-NEG-03', 'མེད་རེད', ['ཡོད་མ་རེད', 'མེད་པ་རེད']]]);
  });

  it.each(['ཁོ་ཁྱིམ་ལ་ཡོད་མ་རེད།', 'དེར་མི་མེད་པ་རེད།', 'ཁོ་བོད་མི་རེད།', 'ང་ལ་དངུལ་མེད།'])('leaves alone: %s', expectUntouched);
});

describe('VERB-NEG-01: prohibitive with an imperative-only stem', () => {
  it.each([
    ['ཁྱོད་ཀྱིས་ཤ་དེ་མ་ཟོ།', 'ཁྱོད་ཀྱིས་ཤ་དེ་མ་ཟ།'],
    ['ད་ལྟ་གཉིད་མ་ཉོལ།', 'ད་ལྟ་གཉིད་མ་ཉལ།'],
    ['ཁྱེད་ཚོས་ཕྱི་ལ་མ་ལྟོས་དང་།', 'ཁྱེད་ཚོས་ཕྱི་ལ་མ་ལྟ་དང་།'],
    ['ལས་ཀ་ངན་པ་མ་བྱོས།', 'ལས་ཀ་ངན་པ་མ་བྱེད།'],
  ])('auto in a command: %s', (input, expected) => {
    expect(run(input).text).toBe(expected);
    expect(autos(input)).toEqual(['VERB-NEG-01']);
  });

  it('flags with both readings when the subject is "he" or the time is past', () => {
    expect(flags('ཁོས་ཁ་ལག་མ་ཟོ།')).toEqual([['VERB-NEG-01', 'ཟོ', ['བཟས', 'ཟོས', 'ཟ']]]);
    expect(flags('ཁ་སང་ཁྱོད་ཀྱིས་ལས་ཀ་མ་བྱོས།')).toEqual([['VERB-NEG-01', 'བྱོས', ['བྱས', 'བྱེད']]]);
  });

  it.each([
    'ཨ་མ་ཤོག', // "Mother, come!"
    'བླ་མ་ལྟོས་དང་།',
    'ཚང་མ་ཤོག',
    'ཁོ་ཁ་སང་མ་སོང་།', // correct "did not go"
    'ཁོ་མ་ཕྱིན།',
    'ལས་ཀ་དེ་མ་བྱེད།',
    'ཁོས་ཁ་ལག་མ་ཟོས།',
    'ང་ཡོང་མ་ཐུབ།',
  ])('leaves alone: %s', expectUntouched);
});

describe('VERB-NEG-04: མི + past stem', () => {
  it('flags མི before a past stem when མི cannot be "person"', () => {
    expect(flags('ཁོས་ལས་ཀ་མི་བྱས།')).toEqual([['VERB-NEG-04', 'མི་བྱས', ['མ་བྱས']]]);
    expect(flags('ངས་ཤ་མི་ཉོས།')).toEqual([['VERB-NEG-04', 'མི་ཉོས', ['མ་ཉོས']]]);
    expect(flags('ཁོ་མོ་ལྷ་སར་མི་ཕྱིན།')).toEqual([['VERB-NEG-04', 'མི་ཕྱིན', ['མ་ཕྱིན']]]);
  });

  it.each([
    'བོད་མི་ཕྱིན་སོང་།', // "the Tibetans left"
    'ཁོས་མི་བསད་པ་རེད།', // "he killed a man"
    'མི་དེ་ཕྱིན་སོང་།',
    'ཚོགས་འདུར་མི་མང་པོ་ཕྱིན་སོང་།',
    'ཚོགས་འདུར་མི་ཕྱིན་སོང་།', // no other subject: "people went"
    'སྐབས་དེར་མི་ཤི་སོང་།',
    'ང་མི་འགྲོ།',
    'ཁོས་ལས་ཀ་མ་བྱས།',
  ])('leaves alone: %s', expectUntouched);
});

describe('VERB-NEG-05: negative before a noun + verb compound at the start of a clause', () => {
  it('flags', () => {
    expect(flags('མ་ལས་ཀ་བྱས།')).toEqual([['VERB-NEG-05', 'མ་ལས་ཀ་བྱས', ['ལས་ཀ་མ་བྱས']]]);
    expect(flags('མ་སློབ་སྦྱོང་བྱེད།')).toEqual([['VERB-NEG-05', 'མ་སློབ་སྦྱོང་བྱེད', ['སློབ་སྦྱོང་མ་བྱེད']]]);
  });

  it.each(['ལས་ཀ་མ་བྱས།', 'ཨ་མ་ལས་ཀ་བྱེད་ཀྱི་འདུག', 'ཚང་མ་ལས་ཀ་བྱེད་ཀྱི་འདུག', 'མ་ལས་ཀ་བྱེད་དུ་བཏང་།'])('leaves alone: %s', expectUntouched);
});

describe('VERB-NEG-06: "I" + མ + present stem', () => {
  it('flags, best option by the time word', () => {
    expect(flags('ང་སང་ཉིན་ཁྲོམ་ལ་མ་འགྲོ།')).toEqual([['VERB-NEG-06', 'མ་འགྲོ', ['མི་འགྲོ', 'མ་ཕྱིན']]]);
    expect(flags('ཁ་སང་ངས་དེབ་དེ་མ་ཉོ།')).toEqual([['VERB-NEG-06', 'མ་ཉོ', ['མ་ཉོས', 'མི་ཉོ']]]);
    expect(flags('ངས་ཁོ་ལ་ཡི་གེ་མ་གཏོང་།')).toEqual([['VERB-NEG-06', 'མ་གཏོང་', ['མི་གཏོང་', 'མ་བཏང་']]]);
  });

  it.each([
    'ཁྱོད་ཁྲོམ་ལ་མ་འགྲོ།', // a correct "don't go"
    'དེ་རིང་ཕྱི་ལ་མ་འགྲོ།',
    'ང་མ་འགྲོ་ན་ཁོ་ཡོང་གི་མ་རེད།',
    'ང་དེ་རིང་མི་འགྲོ།',
    'ངས་ཚོད་མ་ཉོ།', // ཚོད་མ "vegetables"
    'ང་ཁ་སང་མ་ཕྱིན།',
  ])('leaves alone: %s', expectUntouched);
});

describe('VERB-STEM-01: past stem before གི + auxiliary', () => {
  it('flags clear past stems', () => {
    expect(flags('ཁོ་ཉིན་ལྟར་སློབ་གྲྭར་ཕྱིན་གྱི་ཡོད་རེད།')).toEqual([['VERB-STEM-01', 'ཕྱིན་གྱི', ['འགྲོ་གི']]]);
    expect(flags('ང་ད་ལྟ་ལས་ཀ་བྱས་ཀྱི་ཡོད།')).toEqual([['VERB-STEM-01', 'བྱས་ཀྱི', ['བྱེད་ཀྱི']]]);
    expect(flags('ཨ་མས་ཚལ་ཉོས་ཀྱི་འདུག')).toEqual([['VERB-STEM-01', 'ཉོས་ཀྱི', ['ཉོ་གི']]]);
    expect(flags('ངས་ཁྱོད་ལ་སྤྲད་ཀྱི་ཡིན།')).toEqual([['VERB-STEM-01', 'སྤྲད་ཀྱི', ['སྤྲོད་ཀྱི']]]);
  });

  it.each([
    'དགེ་རྒན་གྱིས་དེ་ལྟར་གསུངས་ཀྱི་འདུག', // everyday usage kept in reviewed texts
    'ཁོས་སྐོར་བ་བསྐོར་གྱི་ཡོད།',
    'ཁོ་ཚོས་སྒོ་བརྒྱབ་ཀྱི་རེད།',
    'དེབ་འདི་དོན་གྲུབ་ཀྱི་རེད།', // "it is Dondrup's"
    'ལས་ཀ་དེ་མཐར་ཕྱིན་གྱི་རེད།',
    'ཁོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད་རེད།',
  ])('leaves alone: %s', expectUntouched);
});

describe('VERB-STEM-02: present stem before སོང / བྱུང', () => {
  it.each([
    ['ཁོས་དེབ་གསར་པ་ཞིག་ཉོ་སོང་།', 'ཁོས་དེབ་གསར་པ་ཞིག་ཉོས་སོང་།'],
    ['ཁོས་ང་ལ་ཡི་གེ་གཏོང་བྱུང་།', 'ཁོས་ང་ལ་ཡི་གེ་བཏང་བྱུང་།'],
    ['བྱི་ལས་ཤ་ཚང་མ་ཟ་སོང་།', 'བྱི་ལས་ཤ་ཚང་མ་བཟས་སོང་།'],
    ['ཁོང་གིས་ཤིང་སྡོང་གཅོད་སོང་།', 'ཁོང་གིས་ཤིང་སྡོང་བཅད་སོང་།'],
  ])('auto at the end of a sentence: %s', (input, expected) => {
    const r = run(input);
    expect(r.text).toBe(expected);
    expect(r.applied.map((f) => [f.ruleId, f.subtype])).toEqual([['VERB-STEM-02', 'verb_tense']]);
  });

  it('flags in the middle of a sentence', () => {
    expect(flags('ཁོས་ཤ་ཟ་སོང་བས་ང་སེམས་སྡུག་བྱུང་།')).toEqual([['VERB-STEM-02', 'ཟ', ['བཟས', 'ཟོས']]]);
  });

  it.each([
    'འགྲོ་སོང་མང་པོ་བཏང་སོང་།', // འགྲོ་སོང "expense"
    'སྐྱེལ་མ་བས་ལམ་སྟོན་བྱུང་།', // reviewed texts keep these present stems
    'ཤ་དེ་ས་ལ་ལྷུང་སོང་།',
    'ཁོ་བུ་མོ་དེར་སེམས་སོང་།',
    'ཁོས་དེབ་དེ་ཀློག་ཚར་སོང་།',
    'ཁོས་ཤ་ཟོས་སོང་།',
    'ཁོང་ལ་ལག་ལེན་བྱུང་།',
  ])('leaves alone: %s', expectUntouched);
});

describe('VERB-AUX-01: གི before སོང / བྱུང', () => {
  it('flags', () => {
    expect(flags('ཁོས་དེབ་ཉོ་གི་སོང་།')).toEqual([['VERB-AUX-01', 'ཉོ་གི་སོང་', ['ཉོས་སོང་']]]);
    expect(flags('ཁོས་ང་ལ་བཤད་པ་བྱས་ཀྱི་བྱུང་།')).toEqual([['VERB-AUX-01', 'བྱས་ཀྱི་བྱུང་', ['བྱས་བྱུང་']]]);
  });

  it.each(['ཁོས་དེབ་ཉོས་སོང་།', 'ཁོ་ཚོང་ཁང་གི་ནང་དུ་སོང་།', 'འདི་ཁོང་གི་བྱུང་།'])('leaves alone: %s', expectUntouched);
});

describe('VERB-IMP-01: command with དང', () => {
  it('flags a present or past stem', () => {
    expect(flags('ཁྱེད་རང་གིས་ལས་ཀ་འདི་བྱེད་དང་།')).toEqual([['VERB-IMP-01', 'བྱེད', ['བྱོས']]]);
    expect(flags('དེབ་འདི་ཁོ་ལ་སྤྲད་དང་།')).toEqual([['VERB-IMP-01', 'སྤྲད', ['སྤྲོད']]]);
    expect(flags('གཞས་འདི་ལ་ཉན་དང་།')).toEqual([['VERB-IMP-01', 'ཉན', ['ཉོན']]]);
    expect(flags('ཁྱོད་སྒོ་འགྲམ་དུ་བསྡད་དང་།')).toEqual([['VERB-IMP-01', 'བསྡད', ['སྡོད']]]);
  });

  it.each([
    'ལས་ཀ་འདི་བྱོས་དང་།',
    'དེ་འདྲ་མ་བྱེད་དང་།', // the prohibitive keeps the present stem
    'ལྟ་བ་དང་། སྒོམ་པ་དང་། སྤྱོད་པ།',
    'ཁོས་ལས་ཀ་བྱེད་དང་། ངས་ཀྱང་བྱེད།', // "he works and …"
    'ཤ་གཅོད་དང་། ཚལ་འཁྲུད། དེ་ནས་སྣོད་ནང་བླུགས།', // a list of steps
    'འདིར་སྡོད་དང་།',
  ])('leaves alone: %s', expectUntouched);
});

describe('VERB-IMP-02: imperative stem with an auxiliary', () => {
  it('flags', () => {
    expect(flags('ངས་ལས་ཀ་བྱོས་པ་ཡིན།')).toEqual([['VERB-IMP-02', 'བྱོས', ['བྱས']]]);
    expect(flags('ཁོས་ཁ་ལག་ཟོ་གི་འདུག')).toEqual([['VERB-IMP-02', 'ཟོ་གི', ['ཟ་གི']]]);
  });

  it.each(['ལས་ཀ་ཡག་པོ་བྱོས།', 'ཁ་ལག་ཟོ།', 'ཚུར་ཤོག་དང་།'])('leaves alone: %s', expectUntouched);
});

describe('VERB-TIME-03 / 02: past time word with an ongoing or future form', () => {
  it('offers past forms by who acts', () => {
    expect(flags('ཁ་སང་ཁོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད།')).toEqual([['VERB-TIME-03', 'འགྲོ་གི་ཡོད', ['ཕྱིན་སོང་', 'ཕྱིན་པ་རེད', 'སོང་']]]);
    expect(flags('མདང་དགོང་ངས་གློག་བརྙན་ལྟ་གི་ཡོད།')).toEqual([['VERB-TIME-03', 'ལྟ་གི་ཡོད', ['བལྟས་པ་ཡིན']]]);
    expect(flags('ན་ནིང་ཁོང་ཚོས་ཁང་པ་གསར་པ་ཞིག་རྒྱག་གི་ཡོད་རེད།')).toEqual([['VERB-TIME-03', 'རྒྱག་གི་ཡོད་རེད', ['བརྒྱབ་སོང་', 'བརྒྱབ་པ་རེད']]]);
    expect(flags('ཁ་སང་ང་ལམ་ཁར་ཁོ་དང་ཐུག་གི་ཡོད།')).toEqual([['VERB-TIME-03', 'ཐུག་གི་ཡོད', ['ཐུག་བྱུང་', 'ཐུག་སོང་']]]);
    expect(flags('ཟླ་བ་སྔོན་མར་ཁོས་ང་ལ་དངུལ་གཏོང་གི་འདུག')).toEqual([['VERB-TIME-03', 'གཏོང་གི་འདུག', ['བཏང་བྱུང', 'བཏང་སོང', 'བཏང་བ་རེད']]]);
    expect(flags('ཁ་སང་རྒན་ལགས་དགོན་པར་འགྲོ་གི་འདུག')).toEqual([['VERB-TIME-03', 'འགྲོ་གི་འདུག', ['ཕེབས་སོང', 'ཕྱིན་སོང', 'ཕྱིན་པ་རེད']]]);
  });

  it('flags a future form too', () => {
    expect(flags('ཁ་སང་ངས་ཨ་མར་ཡི་གེ་འབྲི་གི་ཡིན།')).toEqual([['VERB-TIME-02', 'འབྲི་གི་ཡིན', ['བྲིས་པ་ཡིན']]]);
    expect(flags('ན་ནིང་ཁོ་རྒྱ་གར་ལ་འགྲོ་གི་རེད།')).toEqual([['VERB-TIME-02', 'འགྲོ་གི་རེད', ['ཕྱིན་སོང་', 'ཕྱིན་པ་རེད', 'སོང་']]]);
  });

  it.each([
    'ཁ་སང་ནས་ཁོ་ན་གི་ཡོད་རེད།', // since yesterday
    'སྔོན་མ་ཁོ་འདིར་སྡོད་ཀྱི་ཡོད་རེད།', // used to
    'ཁ་སང་ཉོས་པའི་དེབ་དེ་ངས་ཀློག་གི་ཡོད།', // "the book bought yesterday"
    'ཁ་སང་ཁོ་ཕྱིན་ནས་ད་ལྟ་ལས་ཀ་བྱེད་ཀྱི་ཡོད།',
    'ཁ་སང་ཁོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད་དམ།', // a question
    'ཁ་སང་གི་ཚོགས་འདུའི་སྐོར་ཁོས་ལས་ཀ་བྱེད་ཀྱི་འདུག', // "yesterday's meeting"
    'ཁ་སང་ཁོས་ང་སང་ཉིན་འགྲོ་གི་ཡིན་ཟེར།', // reported speech
    'ཁ་སང་ཁོ་སློབ་གྲྭར་ཕྱིན་སོང་།',
    'ཁོ་ཁ་སང་བཞིན་དེ་རིང་ཡང་འགྲོ་གི་ཡོད།', // "like yesterday"
    'ཁ་སང་ང་ཡོང་དུས་ཁོ་ཁ་ལག་ཟ་གི་འདུག', // "when I came, he was eating"
    'ཁོ་ཉིན་ལྟར་སློབ་གྲྭར་འགྲོ་གི་ཡོད།',
  ])('leaves alone: %s', expectUntouched);
});

describe('VERB-TIME-01: future time word with a finished-action form', () => {
  it('offers the future', () => {
    expect(flags('སང་ཉིན་ང་ལྷ་སར་ཕྱིན་པ་ཡིན།')).toEqual([['VERB-TIME-01', 'ཕྱིན་པ་ཡིན', ['འགྲོ་གི་ཡིན', 'འགྲོ་གི་རེད']]]);
    expect(flags('སང་ལོ་ཁོ་མོས་ཁང་པ་ཉོས་སོང་།')).toEqual([['VERB-TIME-01', 'ཉོས་སོང་', ['ཉོ་གི་རེད']]]);
    expect(flags('ཟླ་བ་རྗེས་མར་ཁོང་ཚོ་ཕ་ཡུལ་ལ་ལོག་སོང་།')).toEqual([['VERB-TIME-01', 'ལོག་སོང་', ['ལོག་གི་རེད']]]);
    expect(flags('སང་ཞོགས་ཚོང་པས་ཤ་བཙོངས་པ་རེད།')).toEqual([['VERB-TIME-01', 'བཙོངས་པ་རེད', ['འཚོང་གི་རེད', 'འཚོང་གི་ཡིན']]]);
  });

  it.each([
    'ཕྱི་ལོ་༢༠༢༤ ལོར་ང་ཕྱིན་པ་ཡིན།', // a year, not "next year"
    'རྒན་ལགས་ཀྱིས་སང་ཉིན་ཚོགས་འདུ་ཡོད་གསུངས་སོང་།', // "said there is a meeting tomorrow"
    'སང་ཉིན་གྱི་ལས་ཀ་ཚང་མ་བྱས་སོང་།', // "tomorrow's work"
    'སང་ཉིན་ཆར་པ་བབས་ན་ང་ཁྱིམ་ལ་བསྡད་པ་ཡིན།',
    'སང་ཉིན་ང་ལྷ་སར་འགྲོ་གི་ཡིན།',
    'ཁོས་སང་ཉིན་ཡོང་གི་ཡིན་ཞེས་བཤད་སོང་།',
    'ཁོང་གིས་ལོ་རྗེས་མར་ཁང་པ་རྒྱག་རྒྱུ་ཡིན་པ་བཤད་སོང་།',
    'ང་ཁ་སང་ལྷ་སར་ཕྱིན་པ་ཡིན།',
  ])('leaves alone: %s', expectUntouched);
});

describe('VERB-PER-01 / 02 / 03: person and the auxiliary', () => {
  it('PER-01: "I" with a third-person or receiver form', () => {
    expect(flags('ངས་ཁ་ལག་བཟོས་པ་རེད།')).toEqual([['VERB-PER-01', 'བཟོས་པ་རེད', ['བཟོས་པ་ཡིན']]]);
    expect(flags('ང་དེ་རིང་ཁྲོམ་ལ་ཕྱིན་བྱུང་།')).toEqual([['VERB-PER-01', 'ཕྱིན་བྱུང་', ['ཕྱིན་པ་ཡིན', 'སོང་']]]);
    expect(flags('ང་ཚོ་མདང་དགོང་སྔ་པོ་ཉལ་བྱུང་།')).toEqual([['VERB-PER-01', 'ཉལ་བྱུང་', ['ཉལ་བ་ཡིན']]]);
  });

  it('PER-02: "he / she / they" with a first-person form', () => {
    expect(flags('ཁོ་དེ་རིང་ལྷ་སར་ཕྱིན་བྱུང་།')).toEqual([['VERB-PER-02', 'ཕྱིན་བྱུང་', ['ཕྱིན་སོང་', 'ཕྱིན་པ་རེད']]]);
    expect(flags('ཁོ་མོ་ཁྲོམ་ལ་ཕྱིན་པ་ཡིན། དེ་རིང་ཁྱིམ་ལ་མི་འདུག')).toEqual([['VERB-PER-02', 'ཕྱིན་པ་ཡིན', ['ཕྱིན་པ་རེད']]]);
  });

  it('PER-03: what happens to the speaker', () => {
    expect(flags('ངས་ཁོ་ཁྲོམ་ལ་མཐོང་བ་ཡིན།')).toEqual([['VERB-PER-03', 'མཐོང་བ་ཡིན', ['མཐོང་བྱུང་']]]);
    expect(flags('དེ་རིང་ང་སོ་ན་གི་ཡོད།')).toEqual([['VERB-PER-03', 'ན་གི་ཡོད', ['ན་གི་འདུག']]]);
  });

  it.each([
    'ངས་ཁ་ལག་བཟོས་པ་ཡིན།',
    'ཁོས་ཁ་ལག་བཟོས་པ་རེད།',
    'ངའི་ཨ་ཕས་ཁང་པ་བརྒྱབ་པ་རེད།', // ངའི is the owner, not the subject
    'ང་ཚོས་གཞས་བཏང་བ་དང་རྒན་ལགས་ཀྱིས་གཏམ་བཤད་པ་རེད།', // another doer after "and"
    'ངས་བལྟས་ན་ཁོས་བྱས་པ་རེད།',
    'ང་ཚོས་སྒྲུང་བཀླགས་ནས་ཕྲུ་གུ་ཚོ་ཉལ་དུ་བཅུག་པ་རེད།', // narrative, after "having done"
    'ཁོ་ངའི་རྩར་ཡོང་བྱུང་།', // came towards the speaker
    'ཁོས་ང་ལ་དེབ་སྤྲད་བྱུང་།',
    'ཁོང་གིས་ང་ལ་ལེགས་སྐྱེས་གནང་སོང་།',
    'ཁོ་ང་ཚོའི་ཁྱིམ་ལ་བསྡད་བྱུང་།',
    'ཁོང་གིས་གཏམ་བཤད་གནང་བ་ཡིན། ཁོང་ཚོ་ཕྱིར་ལོག་པ་ཡིན།', // literary: ཡིན for everyone
    'ཁོང་ཚོས་གྲོས་ཚོགས་བསྡུས་པ་ཡིན།',
    'ངས་ཁོ་མཐོང་བྱུང་།',
    'ངས་ཨང་དང་པོ་ཐོབ་པ་ཡིན།',
    'ཁོ་མགོ་ན་གི་འདུག',
    'ང་ལས་ཀ་བྱེད་ཀྱི་ཡོད།',
  ])('leaves alone: %s', expectUntouched);
});

describe('findings are well-formed', () => {
  it('every finding has a catalogue id, a known subtype, type grammar and a one-sentence explanation', () => {
    const samples = [
      'སྒྲོལ་མས་ཤིང་ཏོག་ཉོ་གི་ཡོད་ནས་ལོག་སོང་།', 'ང་ཤ་ཟ་གི་མི་ཡོད།', 'ཁོས་ལས་ཀ་མི་བྱས།', 'ཁ་སང་ཁོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད།', 'སང་ཉིན་ང་ལྷ་སར་ཕྱིན་པ་ཡིན།',
      'ངས་ཁ་ལག་བཟོས་པ་རེད།', 'ཁྱེད་རང་གིས་ལས་ཀ་འདི་བྱེད་དང་།', 'ཁོས་དེབ་ཉོ་གི་སོང་།', 'ང་སང་ཉིན་ཁྲོམ་ལ་མ་འགྲོ།',
    ];
    const subtypes = ['verb_tense', 'verb_connective', 'verb_negation', 'verb_imperative', 'verb_auxiliary'];
    for (const text of samples) {
      const r = run(text);
      const all = [...r.applied, ...r.flags];
      expect(all.length).toBeGreaterThan(0);
      for (const f of all) {
        expect(f.ruleId).toMatch(/^VERB-(CONN|NEG|STEM|TIME|PER|IMP|AUX)-0\d$/);
        expect(subtypes).toContain(f.subtype);
        expect(f.type).toBe('grammar');
        expect(f.explanation).toMatch(/^[^\n]{20,220}\.$/);
        if (f.action === 'flag') expect(f.options?.length).toBeGreaterThan(0);
      }
    }
  });
});
