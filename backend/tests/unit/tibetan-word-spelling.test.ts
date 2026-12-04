/**
 * ORTH-21 (server only): a typo that gives a real syllable but leaves the segmenter with an unknown stretch;
 * changing that one syllable by one key press makes dictionary words. Card only, never a change.
 */
import { runTibetanRules } from '../../src/utils/tibetan/engine';
import { setWordChecker } from '../../src/utils/tibetan/rules/word-spelling';
import { setPairLookup } from '../../src/utils/tibetan/rules/syllable-lexicon';
import { enableDictionaryPairs, enableWordCheck } from '../../src/utils/tibetan/server-lexicon';

const card = (text: string): { at: string; options: string[] } | null => {
  const r = runTibetanRules(text);
  const f = r.flags.find((x) => x.ruleId === 'ORTH-21');
  return f ? { at: r.text.slice(f.start, f.end), options: f.options ?? [] } : null;
};

describe('ORTH-21 on the server', () => {
  beforeAll(() => {
    enableDictionaryPairs();
    enableWordCheck();
  });
  afterAll(() => {
    setWordChecker(null);
    setPairLookup(null);
  });

  it.each([
    ['རྒྱལ་ཁབ་ཀྲི་དཔལ་འབྱོར་འཕེལ་རྒྱས་བྱུང་བ་རེད།', 'ཀྲི', 'ཀྱི'],
    ['རྒྱལ་ཙབ་ཀྱི་དཔལ་འབྱོར་འཕེལ་རྒྱས་བྱུང་བ་རེད།', 'ཙབ', 'ཁབ'],
    ['ཁོང་གིས་ང་ཛོར་བཀྲ་ཤིས་བདེ་ལེགས་ཞུས།', 'ཛོར', 'ཚོར'],
    ['ཞིང་པ་ཚོས་ལོ་ཏོག་བསྡུས་པ་རེན།', 'རེན', 'རེད'],
  ])('%s: card on %s with %s first', (text, at, best) => {
    const c = card(text);
    expect(c).not.toBeNull();
    expect(c?.at).toBe(at);
    expect(c?.options[0]).toBe(best);
    expect(c?.options.length).toBeLessThanOrEqual(3);
    expect(runTibetanRules(text).text).toBe(text);
  });

  it.each([
    'རྒྱལ་ཁབ་ཀྱི་དཔལ་འབྱོར་འཕེལ་རྒྱས་བྱུང་བ་རེད།',
    'ཁོང་གིས་ང་ཚོར་བཀྲ་ཤིས་བདེ་ལེགས་ཞུས།',
    'སློབ་ཕྲུག་ཚོས་དཔེ་ཆ་བཀླགས་པ་རེད།',
    'དགེ་རྒན་གྱིས་སློབ་ཚན་བཤད་པ་རེད།',
    'ཁྲུང་གོའི་ཀྲན་ཞིན་ཧྲུའུ་ཡིས་གསུངས།',
    'ཨོཾ་མ་ཎི་པདྨེ་ཧཱུྃ།',
  ])('says nothing on correct text, names and mantras: %s', (t) => {
    expect(card(t)).toBeNull();
  });
});

describe('ORTH-21 without the server word check (the apps\' bundle)', () => {
  it('says nothing', () => {
    setWordChecker(null);
    expect(card('རྒྱལ་ཁབ་ཀྲི་དཔལ་འབྱོར་འཕེལ་རྒྱས་བྱུང་བ་རེད།')).toBeNull();
  });
});
