/**
 * Second round of the injection test on published Tibetan (benchmark/scripts/tibetan-injection-test.mjs, 2026-12-04).
 * Each sentence is shortened from a case the rules used to miss.
 */
import { runTibetanRules } from '../../src/utils/tibetan/engine';

describe('ergative right before a shad', () => {
  it.each([
    // root cause: every ergative before a shad was skipped, because གྱིས is also the imperative "do!"
    ['ཚུལ་ཀྱིས། → ཚུལ་གྱིས།', 'མི་གསལ་བའི་ཚུལ་ཀྱིས། ཐ་སྙད་སྣ་ཚོགས།', 'མི་གསལ་བའི་ཚུལ་གྱིས། ཐ་སྙད་སྣ་ཚོགས།'],
    ['ཙམ་གིས། → ཙམ་གྱིས།', 'ཁ་བྱང་ལ་བལྟས་པ་ཙམ་གིས། སྒྲུང་གཏམ་དེས་ཐུབ།', 'ཁ་བྱང་ལ་བལྟས་པ་ཙམ་གྱིས། སྒྲུང་གཏམ་དེས་ཐུབ།'],
    ['ཁ་སང་ཀྱིས། → ཁ་སང་གིས།', 'འགྲོགས་པའི་ཁ་སང་ཀྱིས། དེ་རིང་སྐོམ།', 'འགྲོགས་པའི་ཁ་སང་གིས། དེ་རིང་སྐོམ།'],
  ])('%s', (_name, input, expected) => {
    expect(runTibetanRules(input).text).toBe(expected);
  });

  it.each([
    ['the imperative གྱིས after a closed syllable', 'དགེ་བ་ལེགས་པར་གྱིས།'],
    ['the imperative after an open syllable', 'དགེ་བ་གྱིས།'],
    // after an open syllable a misspelt imperative would become a joined ས (དགེ་བས།): left alone
    ['གིས before a shad after an open syllable', 'དགེ་བ་གིས།'],
  ])('left alone: %s', (_name, text) => {
    expect(runTibetanRules(text).text).toBe(text);
  });
});

describe('sentence-final particle after a number, a plural or ཞེས / ཙམ / ལྟར', () => {
  it.each([
    // root cause: a final particle was checked only after a verb, auxiliary or adjective stem
    ['གསུམ་གོ། → གསུམ་མོ།', 'སྔ་དར་དང་ཕྱི་དར་བཅས་གསུམ་གོ།', 'སྔ་དར་དང་ཕྱི་དར་བཅས་གསུམ་མོ།'],
    ['གཉིས་གོ། → གཉིས་སོ།', 'བྱ་འགུལ་གཉིས་གོ།', 'བྱ་འགུལ་གཉིས་སོ།'],
    ['རྣམས་ནོ། → རྣམས་སོ།', 'སྙམ་པ་རྣམས་ནོ།', 'སྙམ་པ་རྣམས་སོ།'],
    ['དག་སོ། → དག་གོ།', 'སྤྱོད་ཆེ་ཤོས་དག་སོ།', 'སྤྱོད་ཆེ་ཤོས་དག་གོ།'],
    ['ཞེས་ངོ། → ཞེས་སོ།', 'འཕེལ་ནུས་སམ། ཞེས་ངོ།', 'འཕེལ་ནུས་སམ། ཞེས་སོ།'],
    ['ལྟར་ངོ། → ལྟར་རོ། (ཏོ after ར is the classical form and stays)', 'ཁྱད་པར་ཡོད་པ་ལྟར་ངོ།', 'ཁྱད་པར་ཡོད་པ་ལྟར་རོ།'],
    ['ཙམ་དོ། → ཙམ་མོ།', 'གཡོ་བ་ཙམ་དོ།', 'གཡོ་བ་ཙམ་མོ།'],
  ])('%s', (_name, input, expected) => {
    expect(runTibetanRules(input).text).toBe(expected);
  });

  it.each([
    // root cause: a wrong བོ / མོ (also a word ending) was dropped without a word; now it is a card
    ['ངེས་མོ། → card སོ', 'དེ་ནི་གཅིག་ཏུ་ངེས་མོ།', 'སོ'],
    ['དག་བོ། → card གོ', 'སྤྱོད་ཆེ་ཤོས་དག་བོ།', 'གོ'],
    ['གཉིས་བོ། → card སོ', 'གསུང་རབ་གཉིས་བོ།', 'སོ'],
  ])('%s', (_name, text, option) => {
    const r = runTibetanRules(text);
    expect(r.text).toBe(text);
    const card = r.flags.find((f) => f.subtype === 'final_particle');
    expect(card?.options).toEqual([option]);
  });

  it.each([
    ['a name in མོ after an adjective', 'བུ་མོ་དེའི་མིང་ལ་བཀྲ་ཤིས་བཟང་མོ།'],
    ['an adjective in བོ', 'དེ་ནི་བཟང་བོ།'],
    ['ལོ "year" after a number', 'དེ་ནས་ལོ་ལྔ་ལོ།'],
    ['the right particle after a number', 'རིགས་གསུམ་མོ།'],
    ['the right particle after ཞེས', 'ཞེས་སོ།'],
  ])('left alone: %s', (_name, text) => {
    const r = runTibetanRules(text);
    expect(r.text).toBe(text);
    expect(r.flags.filter((f) => f.subtype === 'final_particle')).toEqual([]);
  });
});
