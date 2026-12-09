/**
 * The case / particle rules of the Tibetan rule engine (src/utils/tibetan/rules/case.ts).
 *
 * For every rule: wrong text → the exact corrected text (auto) or a flag with its options, and correct
 * look-alike text that must be left alone (no change, no flag).
 */
import { runTibetanRules } from '../../src/utils/tibetan/engine';
import { CASE_RULES } from '../../src/utils/tibetan/rules/case';

const run = (text: string) => runTibetanRules(text, { groups: ['particle', 'case'] });

/** [name, wrong text, corrected text] */
type Auto = [string, string, string];
/** [name, text, rule id, flagged text, options] */
type Flag = [string, string, string, string, string[]];

function expectAuto(ruleId: string, input: string, expected: string): void {
  const r = run(input);
  expect(r.text).toBe(expected);
  expect(r.applied.map((a) => a.ruleId)).toContain(ruleId);
}

function expectFlag(input: string, ruleId: string, flagged: string, options: string[]): void {
  const r = run(input);
  expect(r.text).toBe(input); // a flag never changes the text
  const f = r.flags.find((x) => x.ruleId === ruleId);
  expect(f).toBeDefined();
  expect(r.text.slice(f!.start, f!.end)).toBe(flagged);
  expect(f!.options).toEqual(options);
  expect(f!.replacement).toBe(options[0]);
  expect(f!.type).toBe('grammar');
  expect(f!.explanation.length).toBeGreaterThan(10);
}

function expectUntouched(text: string): void {
  const r = run(text);
  expect(r.text).toBe(text);
  expect(r.flags.map((f) => `${f.ruleId} ${text.slice(f.start, f.end)}`)).toEqual([]);
}

describe('rule list', () => {
  it('every rule has an id and belongs to the particle or case group', () => {
    expect(CASE_RULES.length).toBeGreaterThan(10);
    for (const r of CASE_RULES) {
      expect(r.id).toMatch(/^CASE-/);
      expect(['particle', 'case']).toContain(r.group);
    }
  });

  it('a finding carries its catalogue id, subtype and an exact span', () => {
    const text = 'ཁོ་ཚོས་སང་ཉིན་ལྷ་སར་འགྲོ་གི་རེད།';
    const [f] = run(text).flags;
    expect(f).toMatchObject({ ruleId: 'CASE-15', action: 'flag', subtype: 'ergative_intransitive', type: 'grammar', replacement: 'ཚོ', options: ['ཚོ'] });
    expect(text.slice(f.start, f.end)).toBe('ཚོས');
  });
});

describe('CASE-03 in context: a la-don written སུ (also "who")', () => {
  it.each<Auto>([
    ['after a one-syllable place noun', 'ང་ཚོ་ཉིན་གུང་ཁྲོམ་སུ་འགྲོ་གི་ཡིན།', 'ང་ཚོ་ཉིན་གུང་ཁྲོམ་དུ་འགྲོ་གི་ཡིན།'],
    ['after ཁྱིམ', 'ཨ་མ་ཁྱིམ་སུ་བསྡད་ཡོད།', 'ཨ་མ་ཁྱིམ་དུ་བསྡད་ཡོད།'],
    ['after a relator noun', 'དེབ་དེ་ཅོག་ཙེའི་སྟེང་སུ་བཞག་ཡོད།', 'དེབ་དེ་ཅོག་ཙེའི་སྟེང་དུ་བཞག་ཡོད།'],
    ['after a final ག the la-don is ཏུ', 'བྱིའུ་ཤིང་སྡོང་གི་འོག་སུ་བསྡད་འདུག', 'བྱིའུ་ཤིང་སྡོང་གི་འོག་ཏུ་བསྡད་འདུག'],
    ['a place name ending in a vowel: ར joins', 'ཁོ་ཚོ་ལྷ་ས་སུ་སླེབས་སོང་།', 'ཁོ་ཚོ་ལྷ་སར་སླེབས་སོང་།'],
    ['"all" ending in a vowel: ར joins', 'སློབ་ཕྲུག་ཚང་མ་སུ་དེབ་རེ་སྤྲད་པ་ཡིན།', 'སློབ་ཕྲུག་ཚང་མར་དེབ་རེ་སྤྲད་པ་ཡིན།'],
    ['an ordinal', 'ཟླ་བ་གསུམ་པ་སུ་སློབ་གྲྭ་འགོ་ཚུགས་ཀྱི་རེད།', 'ཟླ་བ་གསུམ་པར་སློབ་གྲྭ་འགོ་ཚུགས་ཀྱི་རེད།'],
    ['དུ before the negation མ + verb (not དུ་མ "many")', 'ཡི་གེ་དེ་དུས་ཐོག་དུ་མ་འབྱོར།', 'ཡི་གེ་དེ་དུས་ཐོག་ཏུ་མ་འབྱོར།'],
  ])('%s', (_n, input, expected) => expectAuto('CASE-03', input, expected));

  it.each<Flag>([
    ['a pronoun + སུ can be "which of us"', 'ང་ཚོ་སུ་རོགས་པ་བྱེད་མཁན་མེད།', 'CASE-03', '་སུ', ['ར']],
    ['an unlisted noun', 'ཁོ་རྫིང་སུ་མཆོངས་སོང་།', 'CASE-03', 'སུ', ['དུ']],
  ])('flag: %s', (_n, input, id, flagged, options) => expectFlag(input, id, flagged, options));

  it.each([
    'བུ་མོ་དེ་སུ་རེད།', // who is that girl
    'ཁྱིམ་ལ་སུ་ཡོད།', // who is at home
    'ཁང་པའི་ནང་སུ་ཡང་མི་འདུག', // nobody
    'མི་སུ་འདེམས་དགོས་སམ།', // which person
    'ཁྱེད་རང་སུ་དང་མཉམ་དུ་ཡོང་བ་ཡིན།', // with whom
    'དེབ་འདི་སུའི་རེད།', // whose
    'ཁོ་ཚོ་ལྷོ་ཕྱོགས་སུ་ཕྱིན་སོང་།', // སུ after ས is right
    'དཔེ་མཛོད་ཁང་དུ་དཔེ་ཆ་དུ་མ་ཡོད།', // དུ་མ "many"
    'དེ་སུ།', // "who is that?"
    'བློན་པོ་སུ་རུ་དང་གནང་གཉིས།', // the name སུ་རུ: a la-don never comes before another (AI spelling run, 2026-12-04)
  ])('left alone: %s', expectUntouched);
});

describe('CASE-07 in context: a connective written ཞིང / ཤིང (also "field", "wood")', () => {
  it.each<Auto>([
    ['adjective ending in ག', 'གནམ་གཤིས་ཡག་ཞིང་དྲོ་པོ་འདུག', 'གནམ་གཤིས་ཡག་ཅིང་དྲོ་པོ་འདུག'],
    ['verb ending in ས', 'ཁོ་མོས་གླུ་བླངས་ཞིང་ཞབས་བྲོ་བརྒྱབ།', 'ཁོ་མོས་གླུ་བླངས་ཤིང་ཞབས་བྲོ་བརྒྱབ།'],
    ['verb ending in བ', 'ཆར་པ་འབབ་ཤིང་རླུང་རྒྱག་གི་འདུག', 'ཆར་པ་འབབ་ཅིང་རླུང་རྒྱག་གི་འདུག'],
    ['auxiliary ending in ད', 'ཁོ་ལ་དེབ་མང་པོ་ཡོད་ཞིང་ཚང་མ་ཀློག་གི་འདུག', 'ཁོ་ལ་དེབ་མང་པོ་ཡོད་ཅིང་ཚང་མ་ཀློག་གི་འདུག'],
    ['adjective ending in མ', 'ཁ་ལག་འདི་ཞིམ་ཤིང་བཅུད་ཆེན་པོ་འདུག', 'ཁ་ལག་འདི་ཞིམ་ཞིང་བཅུད་ཆེན་པོ་འདུག'],
    ['verb + connective, then ཁ་པར (not ཞིང་ཁ)', 'ཁོས་སྐད་ཆ་བཤད་ཞིང་ཁ་པར་ལ་བལྟས།', 'ཁོས་སྐད་ཆ་བཤད་ཅིང་ཁ་པར་ལ་བལྟས།'],
  ])('%s', (_n, input, expected) => expectAuto('CASE-07', input, expected));

  it.each<Flag>([
    ['after a word it does not know', 'ས་ཆ་དེ་འཇགས་ཞིང་སྐྱིད་པོ་འདུག', 'CASE-07', 'ཞིང', ['ཤིང']],
    ['at the very start of a clause (a noun is as likely)', 'ཀློག་ཞིང་བསྡད།', 'CASE-07', 'ཞིང', ['ཅིང']],
  ])('flag: %s', (_n, input, id, flagged, options) => expectFlag(input, id, flagged, options));

  it.each([
    'ཁོ་ཚོས་ཞིང་ཁར་ལས་ཀ་བྱེད་ཀྱི་འདུག', // ཞིང་ཁ field
    'ཨ་ཕས་མེ་ཤིང་ཁུར་ནས་ཡོང་སོང་།', // firewood
    'ཁོའི་ཞིང་ཆེན་པོ་རེད།', // his field
    'སྒོ་ཁར་ཤིང་སྡོང་ཞིག་འདུག', // a tree at the door
    'ཁོས་ཤིང་ཞིག་བཅད་སོང་།', // clause-initial after an ergative: "a piece of wood"
    'ཁོ་ཚོས་གླང་ལ་གཉའ་ཤིང་བཀལ།', // yoke
    'དགེ་རྒན་དེ་སྔོན་ཆད་ཞིང་ཆེན་གྱི་རུ་ཁག་ཏུ་ཡོད།', // ཞིང་ཆེན province
    'ལམ་དེ་རིང་ཞིང་དོག་པོ་རེད།', // already right
    'ཁོ་མོ་མཛེས་ཤིང་སེམས་བཟང་།', // already right
  ])('left alone: %s', expectUntouched);
});

describe('CASE-08: ཏེ / སྟེ / དེ by final letter', () => {
  it.each<Auto>([
    ['སྟེ after ས is ཏེ', 'ཁོས་ཡི་གེ་བྲིས་སྟེ་བསྐུར།', 'ཁོས་ཡི་གེ་བྲིས་ཏེ་བསྐུར།'],
    ['ཏེ after ད is དེ', 'ངས་ཁོ་ལ་བཤད་ཏེ་ཕྱིན།', 'ངས་ཁོ་ལ་བཤད་དེ་ཕྱིན།'],
    ['ཏེ after ང is སྟེ', 'ཁོས་ཡི་གེ་བཏང་ཏེ་ལན་སྒུག་བསྡད།', 'ཁོས་ཡི་གེ་བཏང་སྟེ་ལན་སྒུག་བསྡད།'],
    ['སྟེ after ན is ཏེ', 'ཁོ་མོ་ལྷ་སར་ཕྱིན་སྟེ་ཨ་ཅག་དང་མཇལ།', 'ཁོ་མོ་ལྷ་སར་ཕྱིན་ཏེ་ཨ་ཅག་དང་མཇལ།'],
    ['ཏེ after a vowel is སྟེ', 'ཁོ་ཚོ་ངུ་ཏེ་བསྡད།', 'ཁོ་ཚོ་ངུ་སྟེ་བསྡད།'],
  ])('%s', (_n, input, expected) => expectAuto('CASE-08', input, expected));

  it('flags a དེ straight after a past verb stem when a new clause follows, and never rewrites it', () => {
    expectFlag('ཁོ་ཚོ་ཞོགས་པ་སྔ་པོ་ལངས་དེ་རི་ལ་འཛེགས་སོང་།', 'CASE-08', 'དེ', ['ཏེ']);
  });

  it.each([
    'ཁོ་ཁྱིམ་དུ་ལོག་སྟེ་ཁ་ལག་བཟས།', // སྟེ after ག is right
    'ཁོ་སླེབས་ཏེ་ང་ལ་ཁ་པར་བཏང་།', // ཏེ after ས is right
    'ཁང་པ་དེ་ཆེན་པོ་རེད།', // དེ "that"
    'ཁ་བཏགས་དེ་དཀར་པོ་རེད།', // "that scarf": བཏགས is the second half of a noun
    'ཁོང་གི་ཕྱག་བྲིས་དེ་ང་ལ་འབྱོར་སོང་།', // "that letter"
    'ཁོ་ཚོ་སྔ་པོ་ལངས་དེ་རིང་ལས་ཀ་མང་པོ་ཡོད།', // དེ་རིང "today" starts the next phrase
    'གལ་ཏེ་ཆར་པ་བབས་ན་ང་མི་འགྲོ།', // གལ་ཏེ "if"
  ])('left alone: %s', expectUntouched);
});

describe('CASE-09: ཅེས / ཞེས', () => {
  it.each<Auto>([
    ['ཅེས after ན is ཞེས', 'ཁོས་ང་ཡོང་གི་ཡིན་ཅེས་བཤད།', 'ཁོས་ང་ཡོང་གི་ཡིན་ཞེས་བཤད།'],
    ['ཞེས after ད is ཅེས', 'ཁོང་གིས་དེ་བདེན་པ་རེད་ཞེས་གསུངས།', 'ཁོང་གིས་དེ་བདེན་པ་རེད་ཅེས་གསུངས།'],
    ['ཞེས་པ after ག is ཅེས་པ', 'དེབ་འདི་ལ་ལམ་ཡིག་ཞེས་པའི་མིང་བཏགས།', 'དེབ་འདི་ལ་ལམ་ཡིག་ཅེས་པའི་མིང་བཏགས།'],
    ['ཅེས་བྱ་བ after a vowel is ཞེས་བྱ་བ', 'རྒྱལ་པོ་ཅེས་བྱ་བ་ཞིག་ཡོད།', 'རྒྱལ་པོ་ཞེས་བྱ་བ་ཞིག་ཡོད།'],
    ['ཞེས after བ is ཅེས', 'ཁོས་ང་ཡོང་ཐུབ་ཞེས་བཤད།', 'ཁོས་ང་ཡོང་ཐུབ་ཅེས་བཤད།'],
  ])('%s', (_n, input, expected) => expectAuto('CASE-09', input, expected));

  it('only flags ཅེས after ས (the form is still written; the reviewer decides)', () => {
    expectFlag('ཁོས་ལས་ཀ་བྱས་ཅེས་བཤད།', 'CASE-09', 'ཅེས', ['ཞེས']);
  });

  it.each([
    'ཁོས་དོན་དག་དེ་ཤེས་ཀྱི་རེད།', // ཤེས "know"
    'ངས་བོད་སྐད་ཤེས་ཀྱི་ཡོད།',
    'ཨ་ཅེས་ཁ་ལག་བཟོས་སོང་།', // elder sister + ergative
    'ཁོས་ལས་ཀ་བྱས་ཞེས་བཤད།', // ཞེས after ས
    'ཁོང་གིས་དེ་བདེན་པ་རེད་ཅེས་གསུངས།',
    'ཞེས་པ་འདི་ནི་སྔོན་གྱི་གཏམ་དཔེ་ཞིག་རེད།', // starts the sentence: nothing to agree with
  ])('left alone: %s', expectUntouched);
});

describe('CASE-10: ཅིག / ཞིག / ཤིག', () => {
  it.each<Auto>([
    ['ཤིག after བ is ཅིག', 'ངས་དེབ་ཤིག་ཉོས་པ་ཡིན།', 'ངས་དེབ་ཅིག་ཉོས་པ་ཡིན།'],
    ['ཤིག after པ is ཞིག', 'ཁོང་སྨན་པ་ཤིག་རེད།', 'ཁོང་སྨན་པ་ཞིག་རེད།'],
    ['ཅིག after ས is ཤིག', 'ཁོས་དཔེ་རིས་ཅིག་བྲིས་འདུག', 'ཁོས་དཔེ་རིས་ཤིག་བྲིས་འདུག'],
    ['a command: ཤིག after ག is ཅིག', 'འདིར་ཤོག་ཤིག', 'འདིར་ཤོག་ཅིག'],
  ])('%s', (_n, input, expected) => expectAuto('CASE-10', input, expected));

  it.each<Flag>([
    ['a written ཞིག after བ (the everyday form)', 'ངས་དེབ་ཞིག་ཉོས་པ་ཡིན།', 'CASE-10', 'ཞིག', ['ཅིག']],
    ['a written ཞིག after ས', 'ལམ་ཁར་རྟགས་ཞིག་བཙུགས་འདུག', 'CASE-10', 'ཞིག', ['ཤིག']],
    // spoken ཅིག "a" after a vowel or ང ན མ ར ལ: a card since the real-text sweep (2026-12-03), the option is unchanged
    ['ཅིག after a vowel (spoken style)', 'ལམ་ཁར་མི་ཅིག་འདུག', 'CASE-10', 'ཅིག', ['ཞིག']],
    ['ཅིག after ང (spoken style)', 'ཁྲོམ་དུ་ཚོང་ཁང་ཅིག་བཙུགས་འདུག', 'CASE-10', 'ཅིག', ['ཞིག']],
  ])('flag: %s', (_n, input, id, flagged, options) => expectFlag(input, id, flagged, options));

  it.each([
    'ཁོང་ལ་བུ་ཞིག་ཡོད།',
    'ངས་དེབ་ཅིག་ཉོས་པ་ཡིན།',
    'ང་ཚོ་ལྷན་ཅིག་ཏུ་འགྲོ།', // together
    'སྐད་ཅིག་སྒུག་རོགས།', // a moment
    'མི་ཁ་ཅིག་ཡོང་མ་སོང་།', // some
    'ལན་ཅིག་ཕེབས་རོགས།', // once
    'ཁང་པ་རྙིང་པ་དེ་ཞིག་སོང་།', // collapsed
    'ཆར་པ་བབས་པས་ཁང་པ་ཐོག་ཞིག་རལ་དུ་གྱུར།', // ཞིག་རལ ruin
    'ལྟོས་ཤིག', // look!
    'ཁོང་ལ་གཅིག་སྤྲད།', // the number one
  ])('left alone: %s', expectUntouched);
});

describe('CASE-11 / CASE-12: the cases the legacy particle rule leaves', () => {
  it.each<[string, string, string, string]>([
    ['a separate འོ after བ', 'CASE-11', 'སྨོན་ལམ་བཏབ་འོ།', 'སྨོན་ལམ་བཏབ་བོ།'],
    ['a separate འོ after མ', 'CASE-11', 'ངས་དེ་ལྟར་བསམ་འོ།', 'ངས་དེ་ལྟར་བསམ་མོ།'],
    ['a question particle before ཞེས', 'CASE-12', 'ཁོས་ཁྱོད་སློབ་ཕྲུག་ཡིན་དམ་ཞེས་དྲིས།', 'ཁོས་ཁྱོད་སློབ་ཕྲུག་ཡིན་ནམ་ཞེས་དྲིས།'],
    ['a question particle before ཟེར', 'CASE-12', 'ཁོང་ནང་ལ་ཡོད་ནམ་ཟེར།', 'ཁོང་ནང་ལ་ཡོད་དམ་ཟེར།'],
  ])('%s', (_n, id, input, expected) => expectAuto(id, input, expected));

  it.each([
    'བྱ་བ་དེ་བྱའོ།', // joined འོ after a vowel
    'ཨ་མས་ཕྲུ་གུར་འོ་མ་སྤྲད།', // འོ་མ milk
    'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ་ཞེས་དྲིས།',
    'ཁོང་ལམ་ཞེས་པའི་དེབ་དེ་ཀློག་གི་འདུག', // ལམ "road" before ཞེས: no auxiliary before it
  ])('left alone: %s', expectUntouched);
});

describe('CASE-14: པ / བ after a verb stem', () => {
  it.each<Auto>([
    ['པ after ང is བ', 'ཁོ་ཁྱིམ་ལ་སོང་པ་རེད།', 'ཁོ་ཁྱིམ་ལ་སོང་བ་རེད།'],
    ['བ after ད is པ', 'ཁོས་ལས་ཀ་བྱེད་བ་རེད།', 'ཁོས་ལས་ཀ་བྱེད་པ་རེད།'],
    ['པའི after a vowel is བའི', 'ང་འགྲོ་པའི་ལམ་དེ་རིང་པོ་རེད།', 'ང་འགྲོ་བའི་ལམ་དེ་རིང་པོ་རེད།'],
    ['བ after ས is པ', 'ངས་ཡི་གེ་བྲིས་བ་ཡིན།', 'ངས་ཡི་གེ་བྲིས་པ་ཡིན།'],
    ['པར after a vowel is བར', 'ཁོ་ཁ་ལག་ཟ་པར་ཕྱིན་སོང་།', 'ཁོ་ཁ་ལག་ཟ་བར་ཕྱིན་སོང་།'],
  ])('%s', (_n, input, expected) => expectAuto('CASE-14', input, expected));

  it.each([
    'ཁོ་ཞིང་པ་རེད།', // farmer: not a verb
    'ཁོ་ལྷ་ས་པ་རེད།', // person from Lhasa
    'ཁོ་བཟོ་པ་རེད།', // craftsman
    'ཁོ་སངས་རྒྱས་སུ་གྱུར་པ་རེད།', // old spelling kept
    'འགྱུར་བ་ཆེན་པོ་བྱུང་།',
    'ཁོ་ལྷ་ས་ནས་སླེབས་པ་རེད།',
    'མར་ཁུ་སེར་པོ་ཆགས་བར་དུ་བཙོ་དགོས།', // བར་དུ "until"
    'ཁོ་གསར་པ་རེད།', // adjective
  ])('left alone: %s', expectUntouched);
});

describe('CASE-NEW-01: missing ergative', () => {
  it.each<Auto>([
    ['first person + past transitive + པ་ཡིན', 'ང་ཁ་སང་ཁ་ལག་བཟས་པ་ཡིན།', 'ངས་ཁ་སང་ཁ་ལག་བཟས་པ་ཡིན།'],
    ['we', 'ང་ཚོ་དེབ་གསུམ་ཉོས་པ་ཡིན།', 'ང་ཚོས་དེབ་གསུམ་ཉོས་པ་ཡིན།'],
    ['after a time word', 'དེ་རིང་ང་ཡི་གེ་གཉིས་བྲིས་པ་ཡིན།', 'དེ་རིང་ངས་ཡི་གེ་གཉིས་བྲིས་པ་ཡིན།'],
    ['"I too": the concessive follows the ergative', 'ང་ཡང་དེབ་དེ་ཉོས་པ་ཡིན།', 'ངས་ཀྱང་དེབ་དེ་ཉོས་པ་ཡིན།'],
  ])('auto: %s', (_n, input, expected) => expectAuto('CASE-NEW-01', input, expected));

  it.each<Flag>([
    ['a kinship term', 'ཨ་མ་དེ་རིང་ཐུག་པ་བཟོས་པ་རེད།', 'CASE-NEW-01', 'མ', ['མས']],
    ['a name ending in ང', 'ཚེ་རིང་ང་ལ་དེབ་གཅིག་སྤྲད་བྱུང་།', 'CASE-NEW-01', 'རིང', ['རིང་གིས']],
    ['a pronoun ending in ང', 'ཁོང་ཁ་སང་ང་ཚོར་གཏམ་བཤད་གནང་སོང་།', 'CASE-NEW-01', 'ཁོང', ['ཁོང་གིས']],
    ['a name ending in ས', 'བཀྲ་ཤིས་དེབ་དེ་དཔེ་མཛོད་དུ་སྤྲད་སོང་།', 'CASE-NEW-01', 'ཤིས', ['ཤིས་ཀྱིས']],
    ['a name ending in བ', 'དོན་གྲུབ་ཁང་པ་གསར་པ་ཞིག་བརྒྱབ་པ་རེད།', 'CASE-NEW-01', 'གྲུབ', ['གྲུབ་ཀྱིས']],
    ['two transitive verbs in a row', 'ཁོང་ཡི་གེ་བྲིས་ནས་བསྐུར་སོང་།', 'CASE-NEW-01', 'ཁོང', ['ཁོང་གིས']],
    ['the plural', 'སློབ་ཕྲུག་ཚོ་ལས་འགན་བྲིས་ཚར་སོང་།', 'CASE-NEW-01', 'ཚོ', ['ཚོས']],
    ['before "…ཞིང" and a second subject', 'ཁོ་མོ་ཁ་ལག་བཟོས་ཤིང་ཨ་མས་ཇ་བསྐོལ་སོང་།', 'CASE-NEW-01', 'མོ', ['མོས']],
    ['after a place phrase', 'ཁྲོམ་གྱི་ནང་ནས་ཁོ་ཤ་དང་མར་ཉོས་སོང་།', 'CASE-NEW-01', 'ཁོ', ['ཁོས']],
    ['first person, but a chain of verbs: only a flag', 'ང་ཡི་གེ་བྲིས་ནས་བསྐུར་བ་ཡིན།', 'CASE-NEW-01', 'ང', ['ངས']],
  ])('flag: %s', (_n, input, id, flagged, options) => expectFlag(input, id, flagged, options));

  it.each([
    'ངས་ཁ་ལག་བཟས་པ་ཡིན།', // already marked
    'ང་ནི་ཁ་ལག་བཟས་པ་ཡིན།', // a topic with ནི
    'ང་ལ་ཁོས་དེབ་སྤྲད་བྱུང་།', // receiver first
    'ཁོ་ངས་མཐོང་བྱུང་།', // the object in front
    'ངའི་དེབ་ཁོས་ཉོས་པ་རེད།',
    'ང་ཁྱིམ་ལ་ལོག་ནས་ཁ་ལག་བཟས་པ་ཡིན།', // an intransitive verb first: the bare subject belongs to it
    'ང་དེབ་ཀློག་གི་ཡོད།', // present: the ergative is optional
    'ང་སང་ཉིན་དེབ་ཉོ་གི་ཡིན།', // future
    'ཨ་མ་སྨན་ཁང་དུ་བསྐྱལ་བ་ཡིན།', // "(I) took mother to hospital"
    'ཁོ་ང་ཚོར་གཏམ་རྒྱུད་ཅིག་བཤད།', // no past ending, and བཤད is not only a past stem
    'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ་ཞེས་དྲིས།', // the bare word is the subject of the quoted question, not the asker
    'ང་ཚོ་ཚང་མ་ལྷ་སར་ཕྱིན་པ་ཡིན།', // intransitive
    'ང་ཁ་སང་ནུབ་མོ་ཆུ་ཚོད་བཅུ་ལ་ཉལ་བ་ཡིན།',
    'ཁོ་ཚོ་ལས་ཀ་བྱེད་པར་གྲོང་ཁྱེར་དུ་སྤོས་པ་རེད།', // "moved": also used with no object
    'ཁྱོད་ཀྱི་ཨ་ཇོ་བཀྲ་ཤིས་བྲིས།', // a letter's sign-off: role + name straight before the verb
    'མོ་ཊ་དེ་ཁོས་ཉོས་པ་རེད།', // མོ་ཊ "car", not "she"
  ])('left alone: %s', expectUntouched);
});

describe('CASE-15 / CASE-16 / CASE-21: an ergative with nothing to do', () => {
  it.each<Flag>([
    ['pronoun + go', 'ཁོ་ཚོས་སང་ཉིན་ལྷ་སར་འགྲོ་གི་རེད།', 'CASE-15', 'ཚོས', ['ཚོ']],
    ['pronoun + went', 'ངས་ཁ་སང་སློབ་གྲྭར་ཕྱིན་པ་ཡིན།', 'CASE-15', 'ངས', ['ང']],
    ['kinship term + stayed', 'ཨ་མས་ཁྱིམ་ལ་བསྡད་ཡོད།', 'CASE-15', 'མས', ['མ']],
    ['name with a separate ergative + slept', 'ཚེ་རིང་གིས་དགོང་མོ་སྔ་པོ་ཉལ་སོང་།', 'CASE-15', 'རིང་གིས', ['རིང']],
    ['animal + that', 'ཁྱི་དེས་ཉིན་གང་སྒོ་འགྲམ་ལ་ཉལ་འདུག', 'CASE-15', 'དེས', ['དེ']],
    ['"everyone" after a time clause', 'རྒན་ལགས་ཕེབས་དུས་སློབ་ཕྲུག་ཚང་མས་ལངས་སོང་།', 'CASE-15', 'མས', ['མ']],
    ['"went" as the main verb', 'ཁོས་ཁ་སང་ཁྱིམ་ལ་སོང་།', 'CASE-15', 'ཁོས', ['ཁོ']],
    ['X is Y', 'ཁོས་སློབ་ཕྲུག་རེད།', 'CASE-16', 'ཁོས', ['ཁོ']],
    ['we are …', 'ང་ཚོས་གྲོགས་པོ་ཡག་པོ་ཡིན།', 'CASE-16', 'ཚོས', ['ཚོ']],
    ['a name is …', 'སྒྲོལ་མས་ང་ཚོའི་དགེ་རྒན་གསར་པ་རེད།', 'CASE-16', 'མས', ['མ']],
    ['X has Y', 'ངས་དངུལ་ཡོད།', 'CASE-21', 'ངས', ['ང་ལ']],
    ['X has Y, separate ergative', 'ཁོང་གིས་བུ་གཉིས་ཡོད།', 'CASE-21', 'ཁོང་གིས', ['ཁོང་ལ']],
    ['X needs Y', 'ངས་དེབ་གསར་པ་ཞིག་དགོས།', 'CASE-21', 'ངས', ['ང་ལ']],
  ])('flag: %s', (_n, input, id, flagged, options) => expectFlag(input, id, flagged, options));

  it.each([
    'ཁོས་དེབ་ཁྱེར་ནས་ཕྱིན་སོང་།', // a transitive verb owns the ergative
    'ཁོས་སློབ་གྲྭར་འགྲོ་སྐབས་དེབ་ཁྱེར་སོང་།',
    'ངས་ཁོར་དེབ་ཁ་ཤས་ཁྱེར་ཡོང་བ་ཡིན།', // "brought": verb pair
    'ནད་ཀྱིས་ཤི་སོང་།', // a cause
    'ཁ་བ་ཆེན་པོས་ཕྱུགས་མང་པོ་ཤི་སོང་།', // a cause
    'རླངས་འཁོར་གྱིས་ལྷ་སར་ཕྱིན་པ་ཡིན།', // a vehicle
    'ངས་འགྲོ་དགོས་བསམས་བྱུང་།', // "I thought I must go"
    'ཁོས་བྲིས་པ་རེད།', // verb + པ་རེད, not "X is Y"
    'ཁོས་མེ་སྤར་བ་རེད།',
    'ཁོ་སློབ་ཕྲུག་རེད།',
    'ངས་ཡི་གེ་བྲིས་ཡོད།', // a verb before ཡོད
    'ངས་ལས་ཀ་བྱེད་དགོས།', // a verb before དགོས
    'ཁྱེད་རང་ཚོས་སེམས་ཁྲལ་བྱེད་མི་དགོས།',
    'ང་ལ་དངུལ་ཡོད།',
    'དེ་ལ་ཁོང་གིས་མོས་མཐུན་བྱས།', // མོས་མཐུན "agreement"
    'ཁོ་དལ་བུས་ཁྱིམ་དུ་ལོག', // དལ་བུས "slowly"
    'ང་ཚོས་སྤོ་ལོ་རྩེས་པ་ཡིན།', // "played" takes an ergative subject
    'དེས་ན་ང་ཚོ་སང་ཉིན་འགྲོ་གི་ཡིན།', // དེས་ན "therefore"
    // the ergative belongs to "raised" before the link ཏེ, not to the final ཡིན (AI spelling run, 2026-12-04)
    'ཆུང་ངུའི་དུས་ནས་ཨ་ཞང་གིས་བསྙོར་ཏེ་ནར་སོན་པ་ཞིག་ཡིན།',
  ])('left alone: %s', expectUntouched);
});

describe('CASE-17: no la-don on a destination', () => {
  it.each<Flag>([
    ['a place ending in a vowel', 'ང་སང་ཉིན་སློབ་གྲྭ་འགྲོ་གི་ཡིན།', 'CASE-17', 'གྲྭ', ['གྲྭར', 'གྲྭ་ལ']],
    ['a place ending in མ', 'ཁོ་ཚོ་ཁྲོམ་ཕྱིན་སོང་།', 'CASE-17', 'ཁྲོམ', ['ཁྲོམ་ལ', 'ཁྲོམ་དུ']],
    ['a place ending in ས', 'ང་ལས་ཁུངས་འགྲོ་དགོས།', 'CASE-17', 'ཁུངས', ['ཁུངས་སུ', 'ཁུངས་ལ']],
    ['any …ཁང', 'ཁོ་མོ་སྨན་ཁང་ཕྱིན་སོང་།', 'CASE-17', 'ཁང', ['ཁང་ལ', 'ཁང་དུ']],
    ['a place name', 'ཁོང་ལོ་རྗེས་མ་རྒྱ་གར་ཕེབས་ཀྱི་རེད།', 'CASE-17', 'གར', ['གར་ལ', 'གར་དུ']],
    ['"went" as the main verb', 'ཉི་མ་ཁ་སང་དགོན་པ་སོང་།', 'CASE-17', 'པ', ['པར', 'པ་ལ']],
    ['a purpose clause', 'ཨ་མ་ཚོད་མ་ཉོ་བ་ཕྱིན་སོང་།', 'CASE-17', 'བ', ['བར']],
    // "those who go to school" still go somewhere (reviewer 2026-12-05)
    ['before འགྲོ་མཁན', 'སློབ་གྲྭ་འགྲོ་མཁན་མང་པོ་འདུག', 'CASE-17', 'གྲྭ', ['གྲྭར', 'གྲྭ་ལ']],
  ])('flag: %s', (_n, input, id, flagged, options) => expectFlag(input, id, flagged, options));

  it.each([
    'ང་སློབ་གྲྭར་འགྲོ་གི་ཡིན།',
    'ང་ཚོ་ཕ་ཡུལ་དུ་ལོག་གི་ཡིན།',
    'ལམ་འགྲོ་ཡག་པོ་བྱུང་།', // ལམ་འགྲོ "luck"
    'སློབ་གྲྭའི་འགྲོ་སོང་ཆེན་པོ་རེད།', // འགྲོ་སོང "expenses"
    'མཁའ་འགྲོ་མ་ཞིག་ཕེབས་སོང་།', // dakini
    'འགྲོ་བ་མི་ཚང་མ་བདེ་བ་འདོད།', // འགྲོ་བ "beings"
    'ཁོ་ལྷ་ས་ནས་ཡོང་བ་རེད།',
  ])('left alone: %s', expectUntouched);
});

describe('CASE-18: a clock time without ལ', () => {
  it.each<Flag>([
    ['after a part of the day', 'ཚོགས་འདུ་ཕྱི་དྲོ་ཆུ་ཚོད་གསུམ་འཚོགས་ཀྱི་རེད།', 'CASE-18', 'གསུམ', ['གསུམ་པར', 'གསུམ་པ་ལ']], // reviewer 2026-12-02: a clock time is an ordinal
    ['an ordinal', 'ང་ཆུ་ཚོད་བརྒྱད་པ་ལངས་པ་ཡིན།', 'CASE-18', 'པ', ['པར', 'པ་ལ']],
  ])('flag: %s', (_n, input, id, flagged, options) => expectFlag(input, id, flagged, options));

  it.each([
    'ཕྱི་དྲོ་ཆུ་ཚོད་གསུམ་ལ་ཚོགས་འདུ་འཚོགས་ཀྱི་རེད།',
    'ང་ཆུ་ཚོད་གཉིས་རིང་བསྡད་པ་ཡིན།', // for two hours
    'ང་ཚོས་ཆུ་ཚོད་གཉིས་ལས་ཀ་བྱས་པ་ཡིན།', // two hours of work: a length of time
    'ད་ལྟ་ཆུ་ཚོད་བརྒྱད་པ་རེད།', // it is eight
    'ཞོགས་པ་ཆུ་ཚོད་དགུ་ནས་ལས་ཀ་འགོ་ཚུགས།', // from nine
    'ང་ཆུ་ཚོད་བརྒྱད་པར་ལངས་པ་ཡིན།',
  ])('left alone: %s', expectUntouched);
});

describe('CASE-19 / CASE-20: ནས and ལས', () => {
  it.each<Flag>([
    ['ནས in a comparison', 'ཁོ་ང་ནས་ཆེ་བ་རེད།', 'CASE-19', 'ནས', ['ལས']],
    ['a bare adjective at the end', 'རི་འདི་རི་དེ་ནས་མཐོ།', 'CASE-19', 'ནས', ['ལས']],
    ['with a measure between', 'ཁོ་ང་ནས་ལོ་གཉིས་ཆེ།', 'CASE-19', 'ནས', ['ལས']],
    ['ལས for "from" a place', 'ཁོ་ལྷ་ས་ལས་ཡོང་བ་རེད།', 'CASE-20', 'ལས', ['ནས']],
  ])('flag: %s', (_n, input, id, flagged, options) => expectFlag(input, id, flagged, options));

  it.each([
    'ཁོ་ང་ལས་ཆེ་བ་རེད།',
    'སློབ་ཕྲུག་ཚོའི་ནང་ནས་ཁོ་ཆེ་ཤོས་རེད།', // among: superlative
    'ལྷ་ས་ནས་མི་མང་པོ་ཡོང་སོང་།', // "many people": not a comparison
    'ཁ་སང་ནས་ཆར་པ་བབས་ཀྱི་འདུག', // since yesterday
    'ཁོ་ལྷ་ས་ནས་ཡོང་བ་རེད།',
    'ཁོ་ལས་ཀ་བྱེད་པར་ཡོང་བ་རེད།', // ལས་ཀ "work"
    'ཆུ་ལས་བྱུང་བའི་མེ་ཏོག', // "arisen from water": literary
  ])('left alone: %s', expectUntouched);
});

describe('CASE-22 / CASE-23', () => {
  it.each<Flag>([
    ['ཡི after a pronoun', 'ཁོ་ཡི་དེབ་དེ་ཡག་པོ་འདུག', 'CASE-22', 'ཁོ་ཡི', ['ཁོའི']],
    ['ཡིས after the plural', 'ང་ཚོ་ཡིས་ལས་ཀ་བྱས་པ་ཡིན།', 'CASE-22', 'ཚོ་ཡིས', ['ཚོས']],
    ['a genitive before a past verb', 'ཁོང་གི་བྲིས་སོང་།', 'CASE-23', 'གི', ['གིས']],
    ['a joined genitive before a past verb', 'ངའི་བཟས་པ་ཡིན།', 'CASE-23', 'ངའི', ['ངས']],
  ])('flag: %s', (_n, input, id, flagged, options) => expectFlag(input, id, flagged, options));

  it.each([
    'ཁོང་ཡི་གེ་འབྲི་གི་འདུག', // ཡི་གེ "letter"
    'ཁྲོམ་ར་མི་ཡིས་ཁེངས་འདུག', // a one-syllable noun keeps the full form
    'གངས་རི་ཡི་རྩེ་ལ་སྤྲིན་དཀར་འཁོར། །ང་ཡི་སེམས་ལ་དགའ་བ་སྐྱེས། །', // verse
    'ཁོང་གི་ཡི་གེ་བྲིས་སོང་།', // "his letter": a noun follows
    'ཁོང་གི་དེབ་དེ་ཡག་པོ་འདུག',
    'ཁོའི་བཤད་པ་དེ་བདེན་པ་རེད།', // "what he said": a noun
  ])('left alone: %s', expectUntouched);
});

describe('whole sentences with several mistakes', () => {
  it('fixes the letters and flags the cases in one run', () => {
    const r = run('ཁོ་ཚོས་ཉིན་རེར་ལས་ཁུངས་འགྲོ་གི་ཡོད་ཅེས་བཤད་ཞིང་ཁྱིམ་སུ་ལོག');
    expect(r.text).toBe('ཁོ་ཚོས་ཉིན་རེར་ལས་ཁུངས་འགྲོ་གི་ཡོད་ཅེས་བཤད་ཅིང་ཁྱིམ་དུ་ལོག');
    expect(r.flags.map((f) => f.ruleId)).toContain('CASE-17');
  });

  it('leaves quoted speech alone', () => {
    expectUntouched('ཁོས་“ང་ཁྲོམ་སུ་འགྲོ”ཟེར།');
  });

  it('returns nothing for text without Tibetan', () => {
    expectUntouched('Hello, world.');
    expectUntouched('');
  });
});
