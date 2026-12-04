/**
 * Gaps found by the injection test on published Tibetan (benchmark/scripts/tibetan-injection-test.mjs, 2026-12-04):
 * one particle of a correct, published sentence is swapped for another form, and the rules must give the
 * published form back. Each sentence below is shortened from a case the rules used to miss or repair wrongly.
 */
import { runTibetanRules } from '../../src/utils/tibetan/engine';

describe('injection gaps: fixed automatically', () => {
  it.each([
    // root cause: ཤིན was treated like any word in ན, so the la-don became དུ; ཤིན་ཏུ "very" is a fixed word
    ['ཤིན་རུ → ཤིན་ཏུ (was "fixed" to ཤིན་དུ)', 'ཆུ་མ་འཐུང་བས་ཤིན་རུ་སྐོམ་འདུག', 'ཆུ་མ་འཐུང་བས་ཤིན་ཏུ་སྐོམ་འདུག'],
    ['ཤིན་དུ → ཤིན་ཏུ', 'དེ་ནི་ཤིན་དུ་གལ་ཆེན་པོ་རེད།', 'དེ་ནི་ཤིན་ཏུ་གལ་ཆེན་པོ་རེད།'],
    // root cause: ལམ "road" was never read as a question particle, also after "to be", where no noun in ལམ starts
    ['ཡིན་ལམ། → ཡིན་ནམ།', 'འདི་ཁྱེད་ཀྱི་དེབ་ཡིན་ལམ།', 'འདི་ཁྱེད་ཀྱི་དེབ་ཡིན་ནམ།'],
    ['ཐུབ་ལམ། → ཐུབ་བམ།', 'ཡག་པོ་ཞིག་བྱེད་ཐུབ་ལམ།', 'ཡག་པོ་ཞིག་བྱེད་ཐུབ་བམ།'],
    ['ཡོད་ལམ། → ཡོད་དམ།', 'འབྲེལ་བ་ཅི་ཞིག་ཡོད་ལམ།', 'འབྲེལ་བ་ཅི་ཞིག་ཡོད་དམ།'],
    // root cause: མོ / བོ were kept as possible noun endings after an auxiliary too (only a main verb cleared them)
    ['ཡོད་བོ། → ཡོད་དོ།', 'དེ་ལྟར་མངོན་ཡོད་བོ།', 'དེ་ལྟར་མངོན་ཡོད་དོ།'],
    // root cause: ངེས, མངོན, མཚུངས were not known as words that close a sentence
    ['ངེས་ལོ། → ངེས་སོ།', 'མང་ཤོས་སུ་ངེས་ལོ།', 'མང་ཤོས་སུ་ངེས་སོ།'],
    ['མངོན་ངོ། → མངོན་ནོ།', 'གསལ་བར་མངོན་ངོ་།', 'གསལ་བར་མངོན་ནོ།'],
    // root cause: the particle after verb + པས "because" was not checked
    ['ཡིན་པས་ངོ་། → ཡིན་པས་སོ།', 'དུས་རབས་ཤིག་ཡིན་པས་ངོ་།', 'དུས་རབས་ཤིག་ཡིན་པས་སོ།'],
  ])('%s', (_name, input, expected) => {
    expect(runTibetanRules(input).text).toBe(expected);
  });
});

describe('injection gaps: a card for དེ written for ཏེ / སྟེ', () => {
  it.each([
    ['past stem + དེ before a shad', 'དཔེ་ཆར་ལེགས་པོར་བལྟས་དེ། རང་གི་མི་ཚེ་བསྐྱལ།', 'ཏེ'],
    ['past stem + དེ, no adverb before the verb', 'ཁོས་དཔེ་ཆ་བལྟས་དེ་སློབ་སྦྱོང་བྱས།', 'ཏེ'],
    ['a past stem from the verb database (བརྒྱབས)', 'ཁོས་སྒོ་བརྒྱབས་དེ་ཁང་པའི་ནང་བསྡད།', 'ཏེ'],
    ['"to be" + དེ', 'རྫོགས་པར་འགྱུར་བ་ཡིན་དེ་དཔེར་ན་མི་ཞིག་ལྟ་བུའོ།', 'ཏེ'],
    ['a helper verb + དེ', 'མང་དུ་སྨྲ་མི་དགོས་དེ། དོན་གནད་གཅིག་ཡིན།', 'ཏེ'],
  ])('%s', (_name, text, option) => {
    const r = runTibetanRules(text);
    expect(r.text).toBe(text);
    const card = r.flags.find((f) => f.ruleId === 'CASE-08');
    expect(card?.options).toEqual([option]);
    expect(text.slice(card!.start, card!.end)).toBe('དེ');
  });
});

describe('injection gaps: correct writing is left alone', () => {
  it.each([
    ['ཤིན་ཏུ', 'དེ་ནི་ཤིན་ཏུ་གལ་ཆེན་པོ་རེད།'],
    ['ཀུན་ཏུ', 'དུས་ཀུན་ཏུ་བདེ་བར་ཤོག'],
    ['ཀུན་དུ is also written', 'ཕྱོགས་ཀུན་དུ་ཁྱབ་པ་རེད།'],
    ['འགྲོ་ལམ "path" at the end', 'འདི་ནི་ང་ཚོའི་འགྲོ་ལམ།'],
    ['hearsay ཡིན་ལོ', 'ཁོ་དགེ་རྒན་ཡིན་ལོ།'],
    ['ཕྱག་བྲིས་དེ "that letter"', 'ཁོང་གི་ཕྱག་བྲིས་དེ་ང་ལ་འབྱོར་སོང་།'],
    ['ཡོད་དེ, the right form after ད', 'ཁོ་ལ་དེབ་ཡོད་དེ་ཀློག་གི་མི་འདུག'],
    ['ཡིན་མིན་དེ "whether or not, that"', 'བདེན་པ་ཡིན་མིན་དེ་ངས་མི་ཤེས།'],
    ['འདུག་དེ་བས "so"', 'ལེགས་པོ་འདུག་དེ་བས་ང་ཚོ་འགྲོ།'],
    ['གནས་བབ་དེ "that situation"', 'རྩོམ་ཡིག་གི་གནས་བབ་དེ་རྒྱལ་ཁབ་ལ་ཕན།'],
    ['ཚིག་དེ "that word"', 'གླུ་ཚིག་དེ་སྙན་པོ་འདུག'],
    ['…པས་སོ།', 'དུས་རབས་ཤིག་ཡིན་པས་སོ།'],
  ])('%s', (_name, text) => {
    const r = runTibetanRules(text);
    expect(r.text).toBe(text);
    expect(r.flags.filter((f) => f.ruleId === 'CASE-08' || f.ruleId === 'CASE-01' || f.ruleId === 'CASE-03')).toEqual([]);
  });
});
