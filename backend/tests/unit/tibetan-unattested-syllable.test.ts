/**
 * ORTH-20: a possible Tibetan syllable that no dictionary word and no published text uses gets a card with the
 * attested syllables one key press away. The syllable list is generated from the Monlam Grand Dictionary word
 * list, tsikchen, tc, the verb list and the Nanhai corpus (src/utils/tibetan/data/syllable-lexicon.ts).
 */
import { runTibetanRules } from '../../src/utils/tibetan/engine';
import { attestedClass, isAttestedSyllable, oneEditAway, setPairLookup, slipBonus, syllableClass } from '../../src/utils/tibetan/rules/syllable-lexicon';
import { enableDictionaryPairs } from '../../src/utils/tibetan/server-lexicon';

const cards = (text: string): Array<{ at: string; options: string[] }> => {
  const r = runTibetanRules(text);
  return r.flags.filter((f) => f.ruleId === 'ORTH-20').map((f) => ({ at: r.text.slice(f.start, f.end), options: f.options ?? [] }));
};

describe('syllable list', () => {
  it('knows common syllables and ranks particles above rare syllables', () => {
    for (const s of ['བོད', 'ཀྱི', 'ཡིན', 'སློབ', 'གྲྭ', 'ཕྱག', 'འབྱོར']) expect(syllableClass(s)).toBeGreaterThanOrEqual(0);
    expect(syllableClass('ཀྱི')).toBeGreaterThan(syllableClass('འབྱོར'));
  });

  it('does not know typos', () => {
    for (const s of ['པྱག', 'དབྱོར', 'ཡིནས']) expect(syllableClass(s)).toBe(-1);
  });

  it('finds the stem under a joined particle', () => {
    expect(isAttestedSyllable('གྲྭར')).toBe(true); // སློབ་གྲྭར
    expect(isAttestedSyllable('ཚོའི')).toBe(true);
    expect(isAttestedSyllable('མཐའི')).toBe(true); // མཐའ + འི, the འ dropped
    expect(attestedClass('ཡིནས')).toBe(-1); // ཡིན is closed: ས cannot be a joined particle on it
  });

  it('gives every one-key-press neighbour, never the syllable itself', () => {
    const e = oneEditAway('ཕྱག');
    expect(e.has('ཕྱག')).toBe(false);
    expect(e.has('པྱག')).toBe(true);
    expect(e.has('ཕག')).toBe(true);
  });

  it('counts a superscript added or left out as one key press', () => {
    expect(oneEditAway('ཀད').has('སྐད')).toBe(true); // superscript left out
    expect(oneEditAway('ཇོངས').has('ལྗོངས')).toBe(true);
    expect(oneEditAway('རྐྱི').has('ཀྱི')).toBe(true); // superscript added
    expect(oneEditAway('ཨ').has('རྸ')).toBe(false); // ཨ has no subjoined form in the list
    expect(slipBonus('ཀད', 'སྐད')).toBe(2);
    expect(slipBonus('རྐྱི', 'ཀྱི')).toBe(2);
  });

  it('scores sound and prefix slips above other edits', () => {
    expect(slipBonus('པྱག', 'ཕྱག')).toBe(2);
    expect(slipBonus('དབྱོར', 'འབྱོར')).toBe(0); // a prefix swapped, not dropped: an ordinary edit
    expect(slipBonus('བྱོར', 'འབྱོར')).toBe(2);
  });
});

describe('ORTH-20 cards', () => {
  afterEach(() => setPairLookup(null));

  it.each([
    ['ང་ཚོས་པྱག་འཚལ་ལོ།', 'པྱག', 'ཕྱག'],
    ['ཁོང་གིས་དབྱོར་ལྡན་བྱས་སོང་།', 'དབྱོར', 'འབྱོར'],
    // a superscript left out or added (before 2026-12-04e the right form was never offered)
    ['ཁོང་གི་ཀད་ཆ་ཡག་པོ་རེད།', 'ཀད', 'སྐད'],
    ['བོད་ཇོངས་སུ་སོང་།', 'ཇོངས', 'ལྗོངས'],
    ['ཁོང་ཚོ་སློབ་གྲྭར་རྐྱི་སོང་།', 'རྐྱི', 'ཀྱི'],
  ])('%s: a card on %s with %s first', (text, at, best) => {
    const c = cards(text);
    expect(c).toHaveLength(1);
    expect(c[0].at).toBe(at);
    expect(c[0].options[0]).toBe(best);
    expect(c[0].options.length).toBeLessThanOrEqual(3);
  });

  it('never changes the text', () => {
    const t = 'ང་ཚོས་པྱག་འཚལ་ལོ།';
    expect(runTibetanRules(t).text).toBe(t);
  });

  it.each([
    'ང་སློབ་གྲྭར་འགྲོ་གི་ཡོད།',
    'ངས་དཔེ་ཆ་བཀླགས་པ་ཡིན།',
    'བོད་ཀྱི་སྐད་ཡིག་སློབ་སྦྱོངས་བྱེད་ཀྱི་ཡོད།',
    'དེ་རིང་གནམ་གཤིས་ཡག་པོ་འདུག',
    'ཁོས་ང་ཚོར་འོ་སྐྱལ་སོང་།', // spoken spelling, reviewer-accepted
    'ཁྲུང་གོའི་ཀྲན་ཞིན་ཧྲུའུ་ཡིས་གསུངས།', // a Chinese name
    'ཧྥ་རན་སིའི་རྒྱལ་ས་པ་རི།', // a foreign stack
    'ཨོཾ་མ་ཎི་པདྨེ་ཧཱུྃ།', // a mantra
    '«པྱག»་ཞེས་བྲིས་འདུག', // inside quotes
  ])('leaves correct text, names, mantras and quotes alone: %s', (t) => {
    expect(cards(t)).toEqual([]);
  });

  it('lets a rule that knows the word speak first (NEW-NUM-05: ཁགས → ཁག)', () => {
    const r = runTibetanRules('ས་ཁུལ་ཁགས་ནས་མི་མང་པོ་ཡོང་སོང་།');
    expect(r.flags.some((f) => f.ruleId === 'ORTH-20')).toBe(false);
  });

  it('on the server, ranks with the words the syllable makes with its neighbours', () => {
    enableDictionaryPairs();
    const c = cards('ང་ཚོས་པྱག་འཚལ་ལོ།');
    expect(c[0].options[0]).toBe('ཕྱག');
  });
});
