/**
 * Word-order rules of the Tibetan rule engine (src/utils/tibetan/rules/order.ts): wrong text each rule must
 * catch (exact output) and correct look-alike text it must leave alone.
 */
import { detectRuleFindings, runTibetanRules } from '../../src/utils/tibetan/engine';

const run = (text: string) => runTibetanRules(text, { groups: ['order'] });
const flags = (text: string) => {
  const r = run(text);
  return r.flags.map((f) => [f.ruleId, r.text.slice(f.start, f.end), f.options]);
};

function expectUntouched(text: string): void {
  const r = run(text);
  expect({ text: r.text, applied: r.applied.map((f) => f.ruleId), flags: r.flags.map((f) => f.ruleId) }).toEqual({ text, applied: [], flags: [] });
}

describe('ORDER-01: a phrase after the sentence-final verb', () => {
  it('offers the clause with a time phrase put back after the subject', () => {
    expect(flags('ཁོ་ལས་ཀར་འགྲོ་གི་རེད་ཆུ་ཚོད་དགུ་པར།')).toEqual([['ORDER-01', 'ལས་ཀར་འགྲོ་གི་རེད་ཆུ་ཚོད་དགུ་པར', ['ཆུ་ཚོད་དགུ་པར་ལས་ཀར་འགྲོ་གི་རེད']]]);
    expect(flags('ང་ཚོ་ཁྲོམ་ལ་ཕྱིན་པ་ཡིན་ཁ་སང་ཕྱི་དྲོ།')).toEqual([['ORDER-01', 'ཁྲོམ་ལ་ཕྱིན་པ་ཡིན་ཁ་སང་ཕྱི་དྲོ', ['ཁ་སང་ཕྱི་དྲོ་ཁྲོམ་ལ་ཕྱིན་པ་ཡིན']]]);
    // the moved clause now ends in ང, so it brings the tsheg that the shad needs
    expect(flags('དེ་རིང་ཁ་བ་བབས་སོང་ཉིན་གང་།')).toEqual([['ORDER-01', 'ཁ་བ་བབས་སོང་ཉིན་གང་', ['ཉིན་གང་ཁ་བ་བབས་སོང་']]]);
  });

  it('handles a place or companion phrase, and offers two places when no pronoun or time word leads the clause', () => {
    expect(flags('ཁོ་མོ་སློབ་ཁྲིད་བྱེད་ཀྱི་ཡོད་རེད་སློབ་གྲྭ་ཞིག་ཏུ།')).toEqual([
      ['ORDER-01', 'སློབ་ཁྲིད་བྱེད་ཀྱི་ཡོད་རེད་སློབ་གྲྭ་ཞིག་ཏུ', ['སློབ་གྲྭ་ཞིག་ཏུ་སློབ་ཁྲིད་བྱེད་ཀྱི་ཡོད་རེད']],
    ]);
    expect(flags('ཨ་མས་ཇ་བཟོས་སོང་ང་ཚོའི་ཆེད་དུ།')).toEqual([
      ['ORDER-01', 'ཨ་མས་ཇ་བཟོས་སོང་ང་ཚོའི་ཆེད་དུ', ['ང་ཚོའི་ཆེད་དུ་ཨ་མས་ཇ་བཟོས་སོང་', 'ཨ་མས་ཇ་ང་ཚོའི་ཆེད་དུ་བཟོས་སོང་']],
    ]);
    expect(flags('ང་ཚོས་ཁ་ལག་ཟོས་པ་ཡིན་ཟ་ཁང་ཞིག་ཏུ།')).toEqual([['ORDER-01', 'ཁ་ལག་ཟོས་པ་ཡིན་ཟ་ཁང་ཞིག་ཏུ', ['ཟ་ཁང་ཞིག་ཏུ་ཁ་ལག་ཟོས་པ་ཡིན']]]);
  });

  it('puts a manner adverb straight before the verb, an object after the subject', () => {
    expect(flags('ཁོས་གཞས་གཏོང་གི་འདུག་ཡག་པོ།')).toEqual([['ORDER-01', 'གཏོང་གི་འདུག་ཡག་པོ', ['ཡག་པོ་གཏོང་གི་འདུག']]]);
    expect(flags('ཁོ་མོས་བྲིས་པ་རེད་ཡི་གེ་རིང་པོ་ཞིག')).toEqual([['ORDER-01', 'བྲིས་པ་རེད་ཡི་གེ་རིང་པོ་ཞིག', ['ཡི་གེ་རིང་པོ་ཞིག་བྲིས་པ་རེད']]]);
  });

  it('is a flag with subtype word_order and never changes the text', () => {
    const text = 'ཁོ་ལས་ཀར་འགྲོ་གི་རེད་ཆུ་ཚོད་དགུ་པར།';
    const [f] = detectRuleFindings(text, { groups: ['order'] });
    expect([f.ruleId, f.action, f.type, f.subtype]).toEqual(['ORDER-01', 'flag', 'grammar', 'word_order']);
    expect(f.explanation).toMatch(/^[^\n]{20,220}\.$/);
    expect(run(text).text).toBe(text);
  });

  it.each([
    'ཁོ་ཡོང་གི་རེད། སང་ཉིན།', // an afterthought after the shad
    'ཁོ་འགྲོ་གི་ཡོད་པ་རེད།',
    'ཁོ་ཡོང་གི་ཡིན་ཟེར་ནས་ང་ལ་སྐད་ཆ་བཤད་སོང་།',
    'ཁྱེད་རང་ཕེབས་ཀྱི་ཡིན་ནམ།',
    'ཁོས་བྱས་པ་རེད་དམ།',
    'ང་འགྲོ་གི་ཡིན་ཡང་ཁོ་འགྲོ་གི་མ་རེད།',
    'ཁོ་ཕྱིན་པ་རེད་ཅེས་ངས་གོ་སོང་།',
    'ཁོ་ཁྱིམ་ལ་སྡོད་ཀྱི་ཡོད་དུས་ང་སླེབས་སོང་།',
    'ཆུ་ཚོད་བརྒྱད་པར་ཁོ་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད།',
    'ང་འགྲོ་གི་ཡིན་ད་ལྟ་ཁྱོད་འདིར་སྡོད།', // a second sentence with its shad missing
    'ཁོས་བཤད་སོང་ལོ།', // hearsay ལོ
    'ཁོ་ཕྱིན་སོང་བའི་རྗེས་སུ་ང་ཡོང་བ་ཡིན།',
    'ཁོ་ཚོ་འགྲོ་གི་ཡོད་པའི་ལམ་ཁ་དེ་ལ་རྡོ་མང་པོ་འདུག',
    'འགྲོ་སོང་ཚང་མ་ཁོང་ལ་སྤྲད་པ་ཡིན།', // འགྲོ་སོང "expense"
  ])('leaves alone: %s', expectUntouched);
});

describe('ORDER-02: negative on the auxiliary', () => {
  it('flags མི before verb + གི + auxiliary', () => {
    expect(flags('ཁོ་སང་ཉིན་མི་ཡོང་གི་རེད།')).toEqual([['ORDER-02', 'མི་ཡོང་གི་རེད', ['ཡོང་གི་མ་རེད']]]);
    expect(flags('ང་ཤ་མི་ཟ་གི་ཡོད།')).toEqual([['ORDER-02', 'མི་ཟ་གི་ཡོད', ['ཟ་གི་མེད']]]);
    expect(flags('ཁོང་ཚོ་དེར་མི་འགྲོ་གི་ཡོད་རེད།')).toEqual([['ORDER-02', 'མི་འགྲོ་གི་ཡོད་རེད', ['འགྲོ་གི་ཡོད་མ་རེད']]]);
    expect(flags('ཁོ་མོས་ཇ་མི་འཐུང་གི་འདུག')).toEqual([['ORDER-02', 'མི་འཐུང་གི་འདུག', ['འཐུང་གི་མི་འདུག']]]);
  });

  it.each([
    'སང་ཉིན་མི་མང་པོ་ཡོང་གི་རེད།', // "many people will come"
    'མི་ཡོང་གི་རེད།', // "people will come"
    'ཁོ་སང་ཉིན་ཡོང་གི་མ་རེད།',
    'ང་ཚོའི་གྲོང་གསེབ་ལ་མི་སྡོད་ཀྱི་ཡོད།', // "people live in our village"
    'ཁོ་བོད་མི་ཡིན།',
    'ང་སང་ཉིན་མི་འགྲོ།',
  ])('leaves alone: %s', expectUntouched);
});

describe('ORDER-04: negative inside a noun + verb compound', () => {
  it.each([
    ['ངས་དེ་རིང་མ་སློབ་སྦྱོང་བྱས།', 'ངས་དེ་རིང་སློབ་སྦྱོང་མ་བྱས།'],
    ['ཁོས་མི་ལས་ཀ་བྱེད།', 'ཁོས་ལས་ཀ་མི་བྱེད།'],
    ['ཁ་སང་ང་ཚོས་མ་ངལ་གསོ་བརྒྱབ།', 'ཁ་སང་ང་ཚོས་ངལ་གསོ་མ་བརྒྱབ།'],
    ['ཁོང་ཚོས་མ་གྲ་སྒྲིག་བྱས་པ་རེད།', 'ཁོང་ཚོས་གྲ་སྒྲིག་མ་བྱས་པ་རེད།'],
  ])('%s', (input, expected) => {
    const r = run(input);
    expect(r.text).toBe(expected);
    expect(r.applied.map((f) => [f.ruleId, f.action, f.subtype])).toEqual([['ORDER-04', 'auto', 'word_order']]);
  });

  it.each([
    'ཚང་མ་ལས་ཀ་བྱེད་ཀྱི་འདུག', // "everyone is working"
    'ཨ་མ་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད།', // "Mother works"
    'ངས་ལས་ཀ་མ་བྱས།',
    'ངས་མ་ལས་ཀ་བྱེད་དུ་བཅུག་པ་ཡིན།', // "I made mother work"
    'དེ་རིང་མི་ལས་ཀ་བྱེད་ཀྱི་མི་འདུག', // "today people are not working"
    'ཁོའི་ཨ་མ་ལས་ཀ་བྱེད་ཀྱི་འདུག',
  ])('leaves alone: %s', expectUntouched);
});
