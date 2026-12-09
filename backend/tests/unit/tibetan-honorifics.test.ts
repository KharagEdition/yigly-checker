/**
 * Honorific rules of the Tibetan rule engine (HON-01 … HON-15), run alone: no model, no network.
 *
 * Every rule has (a) wrong text with the exact fix or the exact flag, and (b) correct look-alikes that must
 * come back untouched and unflagged. The look-alikes matter most: an honorific rule that fires on correct
 * Tibetan teaches the user to ignore it.
 */
import { runTibetanRules } from '../../src/utils/tibetan/engine';
import { HONORIFIC_PAIRS, HUMBLE_PAIRS } from '../../src/utils/tibetan/honorifics';
import { HONORIFICS as TABLE } from '../../src/utils/tibetan/data/honorific-table';
import { HONORIFIC_NOUNS, HONORIFIC_VERBS, NOUNS, PLAIN_VERBS, agree } from '../../src/utils/tibetan/rules/honorific-lexicon';
import { GRAMMAR_SYSTEM_PROMPT, GRAMMAR_TIBETAN_ADDENDUM } from '../../src/modules/grammar/grammar.prompt';

const run = (text: string) => runTibetanRules(text, { groups: ['honorific'] });

/** The one flag expected on `text`: [rule, flagged words, options]. */
function expectFlag(text: string, ruleId: string, flagged: string, options: string[]): void {
  const r = run(text);
  expect(r.text).toBe(text); // a flag never changes the text
  expect(r.flags.map((f) => [f.ruleId, r.text.slice(f.start, f.end), f.options])).toEqual([[ruleId, flagged, options]]);
  expect(r.flags[0].action).toBe('flag');
  expect(r.flags[0].type).toBe('honorific');
  expect(r.flags[0].replacement).toBe(options[0]);
}

function expectUntouched(text: string): void {
  const r = run(text);
  expect({ text: r.text, flags: r.flags.map((f) => `${f.ruleId} ${r.text.slice(f.start, f.end)}`) }).toEqual({ text, flags: [] });
}

describe('HON-03: a respected doer takes an honorific verb', () => {
  it.each([
    // name / title + ལགས, a lama: the verb, and the particle that depends on it, are fixed
    ['རྒན་ལགས་ཁ་སང་ལྷ་སར་ཕྱིན་སོང་།', 'རྒན་ལགས་ཁ་སང་ལྷ་སར་ཕེབས་སོང་།'],
    ['རྒན་ལགས་སང་ཉིན་ལྷ་སར་འགྲོ་གི་རེད།', 'རྒན་ལགས་སང་ཉིན་ལྷ་སར་ཕེབས་ཀྱི་རེད།'],
    ['རྒན་ལགས་ཀྱིས་ང་ཚོར་ཆོས་བཤད་དོ།', 'རྒན་ལགས་ཀྱིས་ང་ཚོར་ཆོས་གསུངས་སོ།'],
    ['བླ་མས་ང་ཚོར་སྙིང་རྗེའི་སྐོར་ལ་བཤད་པ་རེད།', 'བླ་མས་ང་ཚོར་སྙིང་རྗེའི་སྐོར་ལ་གསུངས་པ་རེད།'],
    ['ཨ་མ་ལགས་ད་ལྟ་ཉལ་གྱི་ཡོད་རེད།', 'ཨ་མ་ལགས་ད་ལྟ་གཟིམས་ཀྱི་ཡོད་རེད།'],
    ['རྒན་ལགས་ཀྱིས་ང་ཚོའི་ལས་འགན་ལ་བལྟས་པ་རེད།', 'རྒན་ལགས་ཀྱིས་ང་ཚོའི་ལས་འགན་ལ་གཟིགས་པ་རེད།'],
    ['རྒན་ལགས་ཀྱིས་ང་ཚོར་བོད་ཡིག་སློབ་ཚན་བྱེད་ཀྱི་རེད།', 'རྒན་ལགས་ཀྱིས་ང་ཚོར་བོད་ཡིག་སློབ་ཚན་གནང་གི་རེད།'],
    ['བླ་མ་ཞོགས་པ་ཆུ་ཚོད་ལྔ་པར་ལངས་སོང་།', 'བླ་མ་ཞོགས་པ་ཆུ་ཚོད་ལྔ་པར་བཞེངས་སོང་།'],
    ['རིན་པོ་ཆེ་ཁ་སང་དགོན་པར་ཕྱིར་ལོག་སོང་།', 'རིན་པོ་ཆེ་ཁ་སང་དགོན་པར་ཕྱིར་ཕེབས་སོང་།'],
    // "gave to me / us": surely གནང
    ['རྒན་ལགས་ཀྱིས་ང་ལ་དེབ་ཅིག་སྤྲད་བྱུང་།', 'རྒན་ལགས་ཀྱིས་ང་ལ་དེབ་ཅིག་གནང་བྱུང་།'],
    // the verb of saying after ཅེས belongs to the speaker; the quoted words are left alone
    ['རྒན་ལགས་ཀྱིས་སང་ཉིན་དེབ་འཁྱེར་ཡོང་དགོས་རེད་ཅེས་ལབ་སོང་།', 'རྒན་ལགས་ཀྱིས་སང་ཉིན་དེབ་འཁྱེར་ཡོང་དགོས་རེད་ཅེས་གསུངས་སོང་།'],
    // a polite request to ཁྱེད་རང
    ['ཁྱེད་རང་ནང་ལ་ཡོང་རོགས།', 'ཁྱེད་རང་ནང་ལ་ཕེབས་རོགས།'],
    // plain noun + plain verb that change together
    ['ཁྱེད་རང་ཁ་ལག་ཟ་རོགས།', 'ཁྱེད་རང་ཞལ་ལག་བཞེས་རོགས།'],
    ['སྐུ་ཞབས་ཚེ་རིང་ལགས་ད་ལྟ་ལས་ཁུངས་ལ་ལས་ཀ་བྱེད་ཀྱི་འདུག', 'སྐུ་ཞབས་ཚེ་རིང་ལགས་ད་ལྟ་ལས་ཁུངས་ལ་ཕྱག་ལས་གནང་གི་འདུག'],
  ])('fixes %s', (wrong, fixed) => {
    const r = run(wrong);
    expect(r.text).toBe(fixed);
    expect(r.applied.every((a) => a.ruleId === 'HON-03' && a.action === 'auto' && a.type === 'honorific' && a.subtype === 'honorific_mismatch')).toBe(true);
    expect(r.flags).toEqual([]);
  });

  it('explains the fix like the reviewed data, with an exact span', () => {
    const text = 'རྒན་ལགས་སང་ཉིན་ལྷ་སར་འགྲོ་གི་རེད།';
    const [fix] = run(text).applied;
    expect(text.slice(fix.start, fix.end)).toBe('འགྲོ་གི'); // the verb and the particle that must change with it
    expect(fix.replacement).toBe('ཕེབས་ཀྱི');
    expect(fix.explanation).toBe('Use the honorific ཕེབས instead of འགྲོ when speaking about or to a respected person.');
  });

  it.each([
    // ཁོང / ཁྱེད་རང: polite, but not always honorific in reviewed texts: flag
    ['ཁོང་སང་ཉིན་ལྷ་སར་འགྲོ་གི་རེད།', 'འགྲོ་གི', ['ཕེབས་ཀྱི']],
    ['ཁྱེད་རང་ག་པར་འགྲོ་གི་ཡིན།', 'འགྲོ་གི', ['ཕེབས་ཀྱི']],
    ['ཁོང་གིས་ང་ཚོར་གཏམ་རྒྱུད་བཤད་ཀྱི་རེད།', 'བཤད་ཀྱི', ['གསུངས་ཀྱི', 'གསུང་གི']],
    // giving to someone other than the writer: གནང, or ཕུལ when the receiver is higher
    ['རྒན་ལགས་ཀྱིས་སློབ་ཕྲུག་རེ་རེར་ལག་ཁྱེར་སྤྲད་སོང་།', 'སྤྲད', ['གནང', 'ཕུལ']],
    // after a ནས clause the doer usually stays, but not surely: flag
    ['ཨ་མ་ལགས་ཁྱིམ་དུ་ཕེབས་ནས་ཁ་ལག་ཟ་གི་འདུག', 'ཁ་ལག་ཟ་གི', ['ཞལ་ལག་བཞེས་ཀྱི', 'ཞལ་ལག་མཆོད་ཀྱི']],
    // a bare verb before the shad (literary)
    ['ཁོང་རྟ་ཐོག་ཏུ་འགྲོ།', 'འགྲོ', ['ཕེབས']],
    // a leader or a doctor: only when the writer uses an honorific verb in the same sentence
    ['འགོ་ཁྲིད་མཛད་སྒོར་ཡོང་ནས་སློབ་ཕྲུག་ཚོར་བཀའ་སློབ་གནང་ཡོད།', 'ཡོང', ['ཕེབས']],
    ['རྒན་ལགས་ཀྱིས་ཁྱོད་ག་པར་ཕྱིན་པ་ཡིན་ཞེས་སྐད་ཆ་དྲིས་སོང་།', 'སྐད་ཆ་དྲིས', ['བཀའ་འདྲི་གནང']],
    ['མཁན་པོ་ལགས་ཞག་ཁ་ཤས་ནས་ན་གི་འདུག', 'ན་གི་འདུག', ['སྙུང་གི་འདུག', 'སྐུ་ཁམས་བདེ་པོ་མི་འདུག']],
    // a doctor or a leader who said something: a card for གསུངས (reviewer 2026-12-03), never an automatic fix
    ['སྨན་པས་ཉིན་རེར་སྨན་ཟ་དགོས་ཞེས་བཤད་སོང་།', 'བཤད', ['གསུངས', 'གསུང']],
  ])('flags %s', (text, flagged, options) => expectFlag(text, 'HON-03', flagged, options));

  it.each([
    'རྒན་ལགས་ཁ་སང་ལྷ་སར་ཕེབས་སོང་།', // already honorific
    'ཁོས་སྨན་པ་ཡག་པོ་རེད་ཞེས་བཤད་སོང་།', // the doctor is inside what HE said; the speaker is plain
    'ཁོ་ཁ་སང་ལྷ་སར་ཕྱིན་སོང་།', // a plain "he"
    'ང་ལྷ་སར་ཕྱིན་པ་ཡིན།', // the writer
    'ང་དང་རྒན་ལགས་གཉིས་ལྷ་སར་ཕྱིན་པ་ཡིན།', // the writer is part of the group
    'ཁོང་ཚོ་ལྷ་སར་ཕྱིན་པ་རེད།', // "they" for anyone
    'སྨན་པས་ང་ལ་སྨན་སྤྲད་བྱུང་།', // a doctor, no honorific word in the sentence
    'རྒན་ལགས་ཕེབས་དུས་སློབ་ཕྲུག་ཚང་མ་ལངས་སོང་།', // a new doer after དུས
    'རྒན་ལགས་ཀྱིས་ང་སང་ཉིན་ཡོང་གི་ཡིན་ཞེས་གསུངས་སོང་།', // HON-12: the teacher's own words
    'བླ་མས་«ང་སང་ཉིན་ཡོང་གི་ཡིན»ཞེས་གསུངས།', // HON-12: quotation marks
    'རྒན་ལགས་ཀྱིས་སློབ་ཕྲུག་ཚོས་ལས་བྱ་བྱེད་དགོས་ཞེས་གསུངས་སོང་།', // the students do it
    'རྒན་ལགས་ཀྱིས་གསུངས་པ་ལྟར་བྱས་པ་ཡིན།', // "(I) did as the teacher said"
    'ངས་རྒན་ལགས་ཀྱིས་གསུངས་པ་ལྟར་བྱས་པ་ཡིན།',
    'ངས་ཁྱེད་རང་གིས་གནང་བའི་དེབ་དེ་ཀློག་གི་ཡོད།', // the relative clause ends, "I" read
    'རྒན་ལགས་སང་ཉིན་ཕེབས་ཀྱི་རེད་ཟེར།', // HON-10: hearsay ཟེར
    'རྒན་ལགས་ཕེབས་ཀྱི་རེད་ཟེར་གྱི་འདུག',
    'རྒན་ལགས་ཀྱི་མཚན་ལ་བཀྲ་ཤིས་ཟེར།', // "is called"
    'རྒན་ལགས་དགའ་པོ་ཡོང་གི་རེད།', // HON-11: auxiliary ཡོང "will be"
    'རྒན་ལགས་ཀྱིས་དེབ་འཁྱེར་ཡོང་གི་རེད།', // HON-11: verb + ཡོང
    'ཁྱེད་རང་ལྷ་སར་ཕེབས་ནས་ལོ་གཅིག་ཕྱིན་སོང་།', // "a year has passed"
    'ཨ་མ་ལགས་ཀྱི་སྐུ་གཟུགས་དྲག་ཏུ་ཕྱིན་འདུག', // "got better"
    'ཁོང་གི་འགྲོ་སོང་ཆེན་པོ་རེད།', // "expenses"
    'ཁོང་གི་ལྟ་བ་དེ་ཡག་པོ་འདུག', // "view"
    'ཁོང་གིས་ཡི་གེ་སྦྱོང་གི་འདུག', // HON-07: a content verb is never replaced by bare གནང
    'རྒན་ལགས་ཀྱིས་དེབ་ཀློག་གི་འདུག',
    'རྒན་ལགས་ཕེབས་ན་ང་དགའ་པོ་ཡོད།', // ན "if", not "be ill"
    'ཨ་མ་ལགས་ལྷ་ས་ན་བཞུགས་ཀྱི་ཡོད་རེད།', // ན "in"
    'ཁྱིམ་ན་སུ་ཡང་མི་འདུག ཁོ་ན་སོང་།',
    'ཁོང་ཁྲོ་ལངས་སོང་།', // ཁོང་ཁྲོ "anger" is not ཁོང
  ])('leaves %s alone', (text) => expectUntouched(text));
});

describe('HON-04: a respected person\'s body part or belonging is honorific', () => {
  it.each([
    ['རྒན་ལགས་ཀྱི་ལག་པ་ལ་དཔེ་དེབ་གཅིག་ཡོད།', 'རྒན་ལགས་ཀྱི་ཕྱག་ལ་དཔེ་དེབ་གཅིག་ཡོད།'],
    ['ཨ་ཕ་ལགས་ཀྱི་མགོ་སྐྲ་དཀར་པོ་ཆགས་ཡོད་རེད།', 'ཨ་ཕ་ལགས་ཀྱི་དབུ་སྐྲ་དཀར་པོ་ཆགས་ཡོད་རེད།'],
    ['རྒན་ལགས་གྱི་མིང་བསྟན་འཛིན་རེད།', 'རྒན་ལགས་གྱི་མཚན་བསྟན་འཛིན་རེད།'],
    ['ཨ་ཅག་ལགས་ཀྱི་མིག་ཤེལ་གསར་པ་ཡག་པོ་འདུག', 'ཨ་ཅག་ལགས་ཀྱི་སྤྱན་ཤེལ་གསར་པ་ཡག་པོ་འདུག'],
    ['པ་ལགས་ཀྱི་རྐང་པ་ན་གི་འདུག', 'པ་ལགས་ཀྱི་ཞབས་ན་གི་འདུག'],
    ['བླ་མའི་ཞྭ་མོ་དེ་སེར་པོ་རེད།', 'བླ་མའི་དབུ་ཞྭ་དེ་སེར་པོ་རེད།'],
    // the particle after the new noun agrees with it
    ['རྒན་ལགས་ཀྱི་མིང་གི་སྐོར།', 'རྒན་ལགས་ཀྱི་མཚན་གྱི་སྐོར།'],
    // ཁོང / ཁྱེད་རང: the body and the name
    ['ཁོང་གི་མགོ་ན་གི་འདུག', 'ཁོང་གི་དབུ་ན་གི་འདུག'],
    ['ཁྱེད་རང་གི་མིང་ག་རེ་རེད།', 'ཁྱེད་རང་གི་མཚན་ག་རེ་རེད།'],
    ['ཁྱེད་རང་ལུས་པོ་བདེ་པོ་ཡིན་པས།', 'ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་པས།'],
  ])('fixes %s', (wrong, fixed) => {
    const r = run(wrong);
    expect(r.text).toBe(fixed);
    expect(r.applied.map((a) => [a.ruleId, a.subtype, a.type])).toEqual([['HON-04', 'honorific_mismatch', 'honorific']]);
  });

  it.each([
    // གཟིམ་ཤག is not VERIFIED in the table: flag; the case ending moves to the new word
    ['བླ་མའི་ཁང་པ་དགོན་པའི་རྒྱབ་ལོགས་ན་ཡོད།', 'ཁང་པ', ['གཟིམ་ཤག']],
    ['སྤོ་ལགས་ཀྱི་ཁང་པར་ང་ཚོ་འཛོམས་པ་ཡིན།', 'ཁང་པར', ['གཟིམ་ཤག་ཏུ']],
    // the thing may not be the person's own: flag
    ['ཨ་མ་ལགས་ཀྱི་ཁ་ལག་ཞིམ་པོ་འདུག', 'ཁ་ལག', ['ཞལ་ལག']],
    ['ཁྱེད་རང་གི་ལས་ཀ་གང་འདྲ་འདུག', 'ལས་ཀ', ['ཕྱག་ལས']],
    // the doer's own hand, later in the clause
    ['བླ་མས་ཕྲུ་གུའི་མགོ་ལ་ལག་པ་བཞག་སོང་།', 'ལག་པ', ['ཕྱག']],
    ['ཨ་མ་ལགས་ཁ་སང་ནས་མགོ་ན་གི་འདུག', 'མགོ', ['དབུ']],
  ])('flags %s', (text, flagged, options) => expectFlag(text, 'HON-04', flagged, options));

  it.each([
    'རྒན་ལགས་ཀྱི་ཕྱག་ལ་དཔེ་དེབ་གཅིག་ཡོད།',
    'ངའི་མགོ་ན་གི་འདུག', // the writer's own
    'ཁོའི་མིང་ལ་བཀྲ་ཤིས་ཟེར།', // a plain "he"
    'བླ་མའི་མགོ་ཁྲིད་འོག་ང་ཚོས་ལས་ཀ་བྱས་པ་ཡིན།', // མགོ་ཁྲིད "leadership"
    'བླ་མས་མགོ་འཛུགས་གནང་སོང་།', // མགོ་འཛུགས "begin"
    'ཁོང་གི་མིང་རྟགས་འདི་རེད།', // མིང་རྟགས "signature"
    'ཨ་མ་ལགས་ཀྱི་ཁ་སང་གི་གཏམ་དེ་བདེན་པ་རེད།', // ཁ་སང "yesterday"
    'ཨ་མ་ལགས་ཀྱིས་ཁ་ལག་བཟོས་སོང་།', // not after a genitive: the food is for everyone
    'བླ་མས་ཕྲུ་གུའི་མགོ་ལ་ཕྱག་བཞག་སོང་།', // the child's head stays མགོ
    'རྒན་ལགས་ཀྱི་སློབ་ཕྲུག་གི་མིང་ལ་བཀྲ་ཤིས་ཟེར།', // the student's name
  ])('leaves %s alone', (text) => expectUntouched(text));
});

describe('HON-05: the writer\'s own body part or belonging stays plain', () => {
  it.each([
    ['ངའི་དབུ་ན་གི་འདུག', 'ངའི་མགོ་ན་གི་འདུག'],
    ['ངའི་མཚན་ལ་བསོད་ནམས་ཟེར།', 'ངའི་མིང་ལ་བསོད་ནམས་ཟེར།'],
    ['ང་ཚོའི་ཕྱག་ལ་རྨ་ཕོག་སོང་།', 'ང་ཚོའི་ལག་པ་ལ་རྨ་ཕོག་སོང་།'],
    ['ངའི་དབུ་སྐྲ་རིང་དྲགས་འདུག', 'ངའི་སྐྲ་རིང་དྲགས་འདུག'],
    ['ང་རང་གི་སྐུ་གཟུགས་བདེ་པོ་ཡོད།', 'ང་རང་གི་ལུས་པོ་བདེ་པོ་ཡོད།'],
    ['ངའི་ཕྱག་ལས་མང་པོ་འདུག', 'ངའི་ལས་ཀ་མང་པོ་འདུག'],
  ])('fixes %s', (wrong, fixed) => {
    const r = run(wrong);
    expect(r.text).toBe(fixed);
    expect(r.applied.map((a) => [a.ruleId, a.subtype])).toEqual([['HON-05', 'honorific_self']]);
  });

  it.each([
    'ངའི་མགོ་ན་གི་འདུག',
    'ངའི་མིང་ལ་བསོད་ནམས་ཟེར།',
    'ང་ཚོའི་རྒན་ལགས་ཀྱི་ཕྱག་དཔེ་དེ་ཡག་པོ་འདུག', // the teacher's book, not the writer's
    'ངའི་ཨ་མ་ལགས་ཀྱི་མཚན་ལ་སྒྲོལ་མ་ཞུ་གི་ཡོད།', // mother's name
    'ངའི་ཕྱག་འཚལ་ཁོང་ལ་ཕུལ་བ་ཡིན།', // ཕྱག་འཚལ "prostration" is a humble act
    'ངའི་མཚན་ཉིད་སློབ་གྲྭ་དེ་སེ་ར་ན་ཡོད།', // མཚན་ཉིད "dialectics"
    'ང་ཚོའི་དབུ་ཁྲིད་ཡག་པོ་འདུག', // དབུ་ཁྲིད "leader"
  ])('leaves %s alone', (text) => expectUntouched(text));
});

describe('HON-01: the writer\'s own action is not honorific', () => {
  it.each([
    ['ང་ཁ་སང་ལྷ་སར་ཕེབས་པ་ཡིན།', 'ཕེབས་པ', ['ཕྱིན་པ', 'ཡོང་བ']],
    ['ང་སང་ཉིན་ཁྱེད་རང་གི་ཁྱིམ་ལ་ཕེབས་ཀྱི་ཡིན།', 'ཕེབས་ཀྱི', ['འགྲོ་གི', 'ཡོང་གི']],
    ['ངས་གནད་དོན་དེ་མཁྱེན་གྱི་མེད།', 'མཁྱེན་གྱི', ['ཤེས་ཀྱི']],
    ['ངས་ཁ་སང་གསར་འགྱུར་དེ་གསན་བྱུང་།', 'གསན', ['གོ', 'ཉན']],
    ['ང་ཚོ་ད་ལྟ་ཁང་པ་གསར་པའི་ནང་བཞུགས་ཀྱི་ཡོད།', 'བཞུགས', ['སྡོད']],
    ['ངས་ད་ལྟ་རང་ཁ་ལག་བཞེས་ཚར།', 'བཞེས', ['བཟས', 'ཟས']],
    ['ང་ཞོགས་པ་ཆུ་ཚོད་དྲུག་ལ་བཞེངས་པ་ཡིན།', 'བཞེངས', ['ལངས']],
    ['ངས་ཁ་སང་ཁྱེད་རང་ལ་ཞལ་པར་གནང་བ་ཡིན།', 'ཞལ་པར་གནང', ['ཁ་པར་བཏང']],
  ])('flags %s', (text, flagged, options) => {
    expectFlag(text, 'HON-01', flagged, options);
    expect(run(text).flags[0].subtype).toBe('honorific_self');
  });

  it.each([
    'ང་ཁ་སང་ལྷ་སར་ཕྱིན་པ་ཡིན།',
    'ཁྱེད་རང་ནང་ལ་ཕེབས་རོགས་གནང་།', // a request to the reader
    'ངས་ཁྱེད་རང་ལ་ཕེབས་རོགས་ཞེས་ཞུས་པ་ཡིན།', // the writer's request, quoted
    'རྒན་ལགས་ཀྱིས་ང་ལ་དེབ་ཅིག་གནང་བྱུང་།', // ང is the receiver
    'ང་ལ་ཁོང་གིས་ཞལ་པར་གནང་བྱུང་།',
    'ངས་རྒན་ལགས་ཕེབས་པ་མཐོང་བྱུང་།', // the teacher came; I saw it
    'ང་ཚོས་ཁྱེད་རང་ཕེབས་པར་དགའ་བསུ་ཞུ་གི་ཡོད།', // HON-14: welcome
    'ཐུགས་རྗེ་ཆེ་གནང་། ང་ཚོས་ཕེབས་བསུ་ཞུ་གི་ཡོད།', // HON-14: thanks, reception
    'ཁྱེད་རང་ག་ལེར་ཕེབས།', // HON-14: goodbye
    'ང་ཚོས་རྒན་ལགས་ལ་ཐུགས་རྗེ་ཆེ་ཞུས་པ་ཡིན།',
    'ང་ཕྱིན་ནས་རྒན་ལགས་ཕེབས་སོང་།', // the doer changes to the teacher
  ])('leaves %s alone', (text) => expectUntouched(text));
});

describe('HON-02: what the writer gives or says to a respected person is humble', () => {
  it.each([
    ['ངས་རྒན་ལགས་ལ་ཕྱག་རྟེན་ཞིག་གནང་བ་ཡིན།', 'གནང་བ', ['ཕུལ་བ', 'བྱས་པ', 'སྤྲད་པ']],
    ['ངས་རྒན་ལགས་ལ་གནས་ཚུལ་དེ་གསུངས་པ་ཡིན།', 'གསུངས', ['ཞུས', 'བཤད']],
    ['ང་ཚོས་བླ་མར་ཁ་བཏགས་སྤྲད་པ་ཡིན།', 'སྤྲད་པ', ['ཕུལ་བ']],
    ['ང་ཚོས་ཁོང་ལ་ལེགས་སྐྱེས་ཤིག་སྤྲོད་རྒྱུ་ཡིན།', 'སྤྲོད', ['འབུལ', 'ཕུལ']],
    ['ང་སང་ཉིན་རྒན་ལགས་ལ་ལྟ་བར་ཡོང་གི་ཡིན།', 'ལྟ', ['མཇལ']],
  ])('flags %s', (text, flagged, options) => expectFlag(text, 'HON-02', flagged, options));

  it.each([
    'ངས་རྒན་ལགས་ལ་ཕྱག་རྟེན་ཞིག་ཕུལ་བ་ཡིན།',
    'རྒན་ལགས་ལ་ང་ཚོས་མེ་ཏོག་ཕུལ་བ་ཡིན།',
    'ངས་གྲོགས་པོ་ལ་དེབ་ཅིག་སྤྲད་པ་ཡིན།', // a friend: plain is right
    'ངས་ཁོ་ལ་སྐད་ཆ་བཤད་པ་ཡིན།',
    'ང་སང་ཉིན་རྒན་ལགས་མཇལ་བར་འགྲོ་གི་ཡིན།',
  ])('leaves %s alone', (text) => expectUntouched(text));
});

describe('HON-13: a respected doer does not take a humble verb', () => {
  it('flags ཕུལ when a respected person gives to the writer', () => {
    expectFlag('རྒན་ལགས་ཀྱིས་ང་ལ་དེབ་ཅིག་ཕུལ་བྱུང་།', 'HON-13', 'ཕུལ', ['གནང']);
  });

  it.each([
    'རྒན་ལགས་ཀྱིས་ང་ལ་དེབ་ཅིག་གནང་བྱུང་།',
    'ཨ་མ་ལགས་ཀྱིས་བླ་མར་མཆོད་མེ་ཕུལ་སོང་།', // between two respected people the humble word is right
    'ཨ་མ་ལགས་ཀྱིས་མཆོད་ཁང་དུ་མར་མེ་ཕུལ་སོང་།',
    'ངས་ཁོང་ལ་དེབ་ཅིག་ཕུལ་བ་ཡིན།',
  ])('leaves %s alone', (text) => expectUntouched(text));
});

describe('HON-06: ཁྱོད with an honorific verb', () => {
  it.each([
    ['ཁྱོད་སང་ཉིན་ཚོགས་འདུར་ཕེབས་ཀྱི་ཡིན་ནམ།', 'ཁྱོད', ['ཁྱེད་རང']],
    ['ཁྱོད་ཀྱིས་ག་རེ་གསུངས་པ་ཡིན།', 'ཁྱོད་ཀྱིས', ['ཁྱེད་རང་གིས']],
  ])('flags %s', (text, flagged, options) => {
    expectFlag(text, 'HON-06', flagged, options);
    expect(run(text).flags[0].subtype).toBe('honorific_mixed');
  });

  it.each([
    'ཁྱོད་སང་ཉིན་ཚོགས་འདུར་ཡོང་གི་ཡིན་ནམ།',
    'ཁྱེད་རང་སང་ཉིན་ཚོགས་འདུར་ཕེབས་ཀྱི་ཡིན་ནམ།',
    'ཨ་མ་ལགས་ཀྱིས་ཁྱོད་ལ་ལེགས་སྐྱེས་ཤིག་གནང་རྒྱུ་ཡིན།', // ཁྱོད is the receiver
    'ཁྱོད་ཀྱིས་རྒན་ལགས་ལ་ཞལ་པར་ཕུལ་རོགས།',
  ])('leaves %s alone', (text) => expectUntouched(text));
});

describe('HON-08: an honorific noun takes an honorific verb', () => {
  it.each([
    ['ཁོང་གིས་ང་ལ་ཞལ་པར་བཏང་བྱུང་།', 'ཁོང་གིས་ང་ལ་ཞལ་པར་གནང་བྱུང་།'],
    ['རྒན་ལགས་ཀྱིས་ཕྱག་ལས་བྱེད་ཀྱི་འདུག', 'རྒན་ལགས་ཀྱིས་ཕྱག་ལས་གནང་གི་འདུག'],
    ['སྲིད་སྐྱོང་མཆོག་གིས་ཚོགས་འདུའི་ཐོག་གསུང་བཤད་བྱས་པ་རེད།', 'སྲིད་སྐྱོང་མཆོག་གིས་ཚོགས་འདུའི་ཐོག་གསུང་བཤད་གནང་བ་རེད།'],
    ['སྐུ་ཞབས་ལགས་ཀྱིས་ཞལ་ལག་བཟས་ཚར་སོང་།', 'སྐུ་ཞབས་ལགས་ཀྱིས་ཞལ་ལག་བཞེས་ཚར་སོང་།'],
    ['ཁྱེད་རང་གསོལ་ཇ་འཐུང་རོགས།', 'ཁྱེད་རང་གསོལ་ཇ་མཆོད་རོགས།'],
  ])('fixes %s', (wrong, fixed) => {
    const r = run(wrong);
    expect(r.text).toBe(fixed);
    expect(r.applied.map((a) => [a.ruleId, a.subtype])).toEqual([['HON-08', 'honorific_mixed']]);
  });

  it('flags the verb when words stand between the noun and the verb', () => {
    expectFlag('ཞལ་ལག་ཀྱང་ཡག་པོ་ཟ་གི་འདུག', 'HON-08', 'ཟ་གི', ['བཞེས་ཀྱི']);
  });

  it.each([
    'ཁོང་གིས་ང་ལ་ཞལ་པར་གནང་བྱུང་།',
    'ངས་ཁོང་ལ་ཞལ་པར་བཏང་བ་ཡིན།', // the writer's own call: གནང would be the HON-01 mistake
    'ངས་ཁོང་གི་ཕྱག་ལས་བྱས་པ་ཡིན།',
    'ཁོང་གིས་ང་ལ་ཁ་པར་ནང་སྐད་ཆ་མང་པོ་གསུངས་སོང་།',
    'སྐུ་ཞབས་ལགས་ཀྱིས་ཞལ་ལག་བཞེས་ཚར་སོང་།',
  ])('leaves %s alone', (text) => expectUntouched(text));
});

describe('HON-09: a plain noun with an honorific verb', () => {
  it.each([
    ['ཁོང་ཚོ་ཉིན་རེར་ཞིང་ཁར་ལས་ཀ་གནང་གི་ཡོད་རེད།', 'ལས་ཀ', ['ཕྱག་ལས']],
    ['ཨ་མ་ལགས་སྨན་ཁང་དུ་ལས་ཀ་གནང་གི་ཡོད།', 'ལས་ཀ', ['ཕྱག་ལས']],
    ['ཁོང་གིས་ཁ་ལག་བཞེས་སོང་།', 'ཁ་ལག', ['ཞལ་ལག']],
  ])('flags %s', (text, flagged, options) => expectFlag(text, 'HON-09', flagged, options));

  it.each([
    'ཨ་མ་ལགས་སྨན་ཁང་དུ་ཕྱག་ལས་གནང་གི་ཡོད།',
    'ང་ཚོས་ལས་ཀ་བྱེད་ཀྱི་ཡོད།',
    'རྒན་ལགས་ཀྱིས་ང་ཚོའི་ལས་ཀ་གཟིགས་སོང་།', // our work, his looking
  ])('leaves %s alone', (text) => expectUntouched(text));
});

describe('the engine never touches protected or unrelated text', () => {
  it('keeps the findings out of quotation marks', () => {
    expectUntouched('ཁོས་«རྒན་ལགས་ལྷ་སར་ཕྱིན་སོང»ཞེས་བཤད།');
  });

  it('runs every pass to a stable text (a fix does not undo another)', () => {
    const once = run('ཁྱེད་རང་ཁ་ལག་ཟ་རོགས། རྒན་ལགས་ཀྱི་ལག་པ་ལ་དེབ་ཅིག་འདུག ངའི་དབུ་ན་གི་འདུག');
    expect(once.text).toBe('ཁྱེད་རང་ཞལ་ལག་བཞེས་རོགས། རྒན་ལགས་ཀྱི་ཕྱག་ལ་དེབ་ཅིག་འདུག ངའི་མགོ་ན་གི་འདུག');
    expect(run(once.text).text).toBe(once.text);
    expect(run(once.text).applied).toEqual([]);
  });
});

describe('the honorific word lists (HON-15)', () => {
  const tableHas = (plain: string, honorific: string, verified: boolean): boolean =>
    TABLE.some((e) => e.plain === plain && e.honorific !== null && (e.honorific === honorific || `${e.honorific}ས` === honorific) && (!verified || e.verified === 'VERIFIED'));

  it('has no pair that is wrong or unsafe to teach a model', () => {
    const pairs = HONORIFIC_PAIRS.map(([p, h]) => `${p}→${h}`);
    for (const bad of ['ན→སྐུ་བསྙུང', 'ལྟད→གཟིགས', 'ལྟ→མཇལ', 'སྦྱོང→གནང']) expect(pairs).not.toContain(bad);
    // humble words are not honorific words
    for (const [, honorific] of HONORIFIC_PAIRS) expect(['ཕུལ', 'འབུལ', 'ཕུལ་བ', 'མཇལ', 'ཞུས']).not.toContain(honorific);
  });

  it('keeps the humble pairs in their own list', () => {
    expect(HUMBLE_PAIRS).toEqual(expect.arrayContaining([['སྤྲད', 'ཕུལ'], ['སྤྲོད', 'འབུལ'], ['བཤད', 'ཞུས'], ['ལྟ', 'མཇལ']]));
    const honorific = new Set(HONORIFIC_PAIRS.map(([p, h]) => `${p}→${h}`));
    for (const [plain, humble] of HUMBLE_PAIRS) expect(honorific.has(`${plain}→${humble}`)).toBe(false);
  });

  it('puts both lists in the Tibetan prompt, built from the same data', () => {
    for (const [plain, honorific] of HONORIFIC_PAIRS) expect(GRAMMAR_TIBETAN_ADDENDUM).toContain(`${plain}→${honorific}`);
    for (const [plain, humble] of HUMBLE_PAIRS) expect(GRAMMAR_TIBETAN_ADDENDUM).toContain(`${plain}→${humble}`);
    expect(GRAMMAR_TIBETAN_ADDENDUM).not.toContain('ན→སྐུ་བསྙུང');
  });

  it('does not call ཁྱེད casual, does not teach pronoun upgrades, and the writer is humble', () => {
    expect(GRAMMAR_SYSTEM_PROMPT).not.toMatch(/Casual:[^\n]*ཁྱེད/);
    // Listing ཁྱོད as "plain" and ཁྱེད་རང as "polite" made the model rewrite the writer's pronouns
    // (ཁྱོད → ཁྱེད 47 times in the 2026-11-11 benchmark), so the prompt now only says to keep them.
    expect(GRAMMAR_SYSTEM_PROMPT).not.toContain('Polite you');
    expect(GRAMMAR_SYSTEM_PROMPT).toContain('never change ཁྱོད to ཁྱེད');
    expect(GRAMMAR_TIBETAN_ADDENDUM).not.toContain('parent of a respected person');
    expect(GRAMMAR_TIBETAN_ADDENDUM).toContain("the writer's own included");
    expect(GRAMMAR_TIBETAN_ADDENDUM).toMatch(/humble \(ཕུལ \/ ཞུས\), never གནང \/ གསུངས/);
    expect(GRAMMAR_TIBETAN_ADDENDUM).not.toMatch(/[{}]/);
  });

  it('only lets VERIFIED table pairs drive an automatic fix', () => {
    for (const [plain, v] of PLAIN_VERBS) {
      if (!v.verified) continue;
      // ཟས is the everyday spelling of བཟས; ལོག stands for the table's ཕྱིར་ལོག → ཕྱིར་ཕེབས
      const key = plain === 'ཟས' ? 'བཟས' : plain === 'ལོག' ? 'ཕྱིར་ལོག' : plain;
      const hon = plain === 'ལོག' ? `ཕྱིར་${v.hon}` : v.hon;
      expect([plain, tableHas(key, hon, true)]).toEqual([plain, true]);
    }
    for (const n of NOUNS.filter((x) => x.verified)) expect([n.plain, tableHas(n.plain, n.hon, true)]).toEqual([n.plain, true]);
    for (const n of HONORIFIC_NOUNS) expect(n.verified).toBe(true);
    expect(NOUNS.find((n) => n.plain === 'ཁང་པ')?.verified).toBe(false); // གཟིམ་ཤག is waiting for the reviewer
  });

  it('never offers an auxiliary or a copula as a plain verb (HON-11)', () => {
    for (const aux of ['ཡིན', 'རེད', 'ཡོད', 'འདུག', 'སོང', 'བྱུང']) expect(PLAIN_VERBS.has(aux)).toBe(false);
    expect(HONORIFIC_VERBS.get('ཕེབས')).toMatchObject({ present: ['འགྲོ', 'ཡོང'], past: ['ཕྱིན', 'ཡོང'] });
  });

  it('makes the particle after a replaced word agree with it', () => {
    expect(agree('འགྲོ', 'ཕེབས', 'གི')).toBe('ཀྱི');
    expect(agree('བྱེད', 'གནང', 'ཀྱི')).toBe('གི');
    expect(agree('ཉལ', 'གཟིམས', 'གྱི')).toBe('ཀྱི');
    expect(agree('བྱས', 'གནང', 'པ')).toBe('བ');
    expect(agree('ཟེར', 'གསུངས', 'བ')).toBe('པ');
    expect(agree('བྱས', 'གནང', 'པའི')).toBe('བའི');
    expect(agree('བཤད', 'གསུངས', 'ཅིང')).toBe('ཤིང');
    expect(agree('སྤྲད', 'གནང', 'ཅིང')).toBe('ཞིང');
    expect(agree('ཡོང', 'ཕེབས', 'སྟེ')).toBe('ཏེ');
    expect(agree('བཤད', 'གསུངས', 'དོ')).toBe('སོ');
    expect(agree('ཕྱིན', 'ཕེབས', 'སོང')).toBeNull(); // སོང does not depend on the verb
  });
});
