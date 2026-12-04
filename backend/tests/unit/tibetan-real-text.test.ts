/**
 * False alarms found by running the rules on published Tibetan text (Esukhia Nanhai corpus, 3,000 pieces,
 * benchmark/scripts/tibetan-real-text-sweep.mjs, 2026-12-03). Each sentence below is shortened from real,
 * correct writing that a rule used to change or question; the second block shows the real mistakes nearby
 * are still fixed.
 */
import { runTibetanRules } from '../../src/utils/tibetan/engine';

const ruleIds = (t: string): string[] => { const r = runTibetanRules(t); return [...r.applied, ...r.flags].map((f) => f.ruleId); };

describe('real text: left alone', () => {
  it.each([
    ['ཤིང་བཟོ carpentry after ན "if"', 'བཟོ་ལྟ་བུ་ལ་མཚོན་ན་ཤིང་བཟོའི་མཚན་ཉིད།'],
    ['ཞིང་འབྲོག farming and herding', 'བོད་ཀྱི་ཐོན་སྐྱེད་ཞིང་འབྲོག་བརྗེ་ལེན།'],
    ['ཚོགས་ཞིང field of merit after a genitive', 'སྐྱབས་འགྲོའི་ཚོགས་ཞིང་།'],
    ['ད་ལྟ "now" before the noun ཤིང', 'དུས་ད་ལྟ་ཤིང་རྒྱ་འཕེན་གྱི་ཡོད།'],
    ['པེ་ཅིང Beijing', 'ང་གྲོང་ཁྱེར་པེ་ཅིང་ན་ཡོད།'],
    ['ཆབས་ཅིག "together with"', 'དེ་དང་ཆབས་ཅིག་སློབ་གྲྭ་ཕྱེ།'],
    ['གྱུར་ཅིག the wish (da-drag)', 'བཀྲ་ཤིས་པར་གྱུར་ཅིག'],
    ['བར་ཁྱད "gap" after a verb', 'ཐོན་སྐྱེད་བར་ཁྱད་ཆེ་བ་རེད།'],
    ['Chinese names ཚའེ, ཕའེ', 'གྲགས་ཅན་ཚའེ་ཡོན་ཕའེ་ནས་བཤད།'],
    ['ཨུ་རུ་སུ Russia', 'ཨུ་རུ་སུ་སོགས་རྒྱལ་ཁབ།'],
  ])('%s', (_name, text) => {
    expect(runTibetanRules(text).text).toBe(text);
    expect(runTibetanRules(text).flags).toEqual([]);
  });

  it.each([
    ['ལྔ་བ, the Amdo ordinal', 'ལེའུ་ལྔ་བ་ཡིན།', 'NEW-NUM-17'],
    ['དང་བོ, the Amdo "first"', 'ཁོ་དང་བོ་ཐོབ་སོང་།', 'NEW-NUM-17'],
    ['ལོ་སར, a spelling in the published word lists', 'བོད་ཀྱི་ལོ་སར་ཡག་པོ་རེད།', 'ORTH-NEW-01'],
    ['spoken ཅིག "a" after a vowel', 'སྙན་ངག་ཡག་པོ་ཅིག་ཐོན་པའི་རེ་བ།', 'CASE-10'],
  ])('%s: only a card, the text is not changed', (_name, text, rule) => {
    const r = runTibetanRules(text);
    expect(r.text).toBe(text);
    expect(r.flags.map((f) => f.ruleId)).toContain(rule);
  });
});

describe('real text: the mistakes next to them are still fixed', () => {
  it.each([
    ['ཡག་ཞིང → ཡག་ཅིང', 'ཁོ་ཡག་ཞིང་བཟང་།', 'ཁོ་ཡག་ཅིང་བཟང་།'],
    ['ཤེས་རིག་ཤིག → ཅིག', 'ཤེས་རིག་ཤིག་ཏུ་བརྗོད།', 'ཤེས་རིག་ཅིག་ཏུ་བརྗོད།'],
    ['ལག་རྟགས་ཅིག → ཤིག (after ས)', 'ཨ་ཅག་གིས་ང་ལ་ལག་རྟགས་ཅིག་སྤྲད་བྱུང་།', 'ཨ་ཅག་གིས་ང་ལ་ལག་རྟགས་ཤིག་སྤྲད་བྱུང་།'],
    ['ཡོངབའི → ཡོང་བའི (a missed tsheg)', 'ཁོ་ཁྱིམ་ལ་ཡོངབའི་དུས།', 'ཁོ་ཁྱིམ་ལ་ཡོང་བའི་དུས།'],
    ['མཐོང་ཅིང → ཞིང is not a place name', 'ཁོས་མཐོང་ཅིང་དགའ།', 'ཁོས་མཐོང་ཞིང་དགའ།'],
    // the genitive guard of CASE-07 must not catch the verb linker: verb + ཀྱི + ཡོད + connective
    ['སྤྲོད་ཀྱི་ཡོད་ཤིང → ཅིང', 'སྨན་ཁང་གིས་ཞབས་ཞུ་སྤྲོད་ཀྱི་ཡོད་ཤིང་། མི་མང་པོ་ཡོང་།', 'སྨན་ཁང་གིས་ཞབས་ཞུ་སྤྲོད་ཀྱི་ཡོད་ཅིང་། མི་མང་པོ་ཡོང་།'],
  ])('%s', (_name, text, want) => {
    expect(runTibetanRules(text).text).toBe(want);
  });

  it('a Chinese-looking syllable with two letters before འ is still checked', () => {
    expect(ruleIds('ཁོ་དགའེ་བ་རེད།').length).toBeGreaterThan(0);
  });
});
