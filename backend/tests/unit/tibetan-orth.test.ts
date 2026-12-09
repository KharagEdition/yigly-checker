/**
 * Tibetan spelling rules (rules/orthography.ts) and the syllable validator (rules/syllable-structure.ts).
 * Every rule: wrong text → the exact result, and correct look-alikes that must stay as they are.
 */
import { runTibetanRules } from '../../src/utils/tibetan/engine';
import { hasForeignStack, isImpossibleSyllable, isStandardSyllable, nearSyllables, splitIntoSyllables } from '../../src/utils/tibetan/rules/syllable-structure';
import { COMMON_WORDS, MERGED_WORDS, MISSPELLINGS, SUSPECT_SPELLINGS } from '../../src/utils/tibetan/data/common-words';

const run = (text: string) => runTibetanRules(text, { groups: ['orth', 'punct'] });
const fixed = (text: string) => run(text).text;
const flagsOf = (text: string) => run(text).flags.map((f) => ({ id: f.ruleId, on: text.slice(f.start, f.end), options: f.options ?? [] }));

describe('syllable validator', () => {
  it.each(['ཀ', 'བཀྲ', 'ཤིས', 'བསྒྲུབས', 'གཡག', 'མཐའ', 'དགའ', 'པའི', 'ངའང', 'མིའི', 'གྲྭ', 'གྲྭར', 'རྩྭ', 'ཞྭ', 'ཁྱེའུ', 'ཏུའུ', 'དྭགས', 'ལྷ', 'འོ', 'ཨིན', 'སྤྱིའི', 'ཀུནད', 'པདྨེ', 'ཀརྨས', 'བརྒྱད'])(
    'accepts %s', (s) => expect(isStandardSyllable(s)).toBe(true));

  it.each(['གཀར', 'བཇ', 'ཡིནས', 'ཡཀ', 'དེཔ', 'སཀད', 'དཅིག', 'ཕྱིརྒྱལ', 'བཀྲཤིས', 'ཀིོ', 'མིའ', 'ཨཕ', 'ལསཀ'])(
    'rejects %s', (s) => expect(isStandardSyllable(s)).toBe(false));

  it('does not judge Sanskrit, mantra and transliterated syllables (ORTH-12)', () => {
    for (const s of ['ཨོཾ', 'ཧཱུྃ', 'བཛྲ', 'དྷརྨ', 'སམྦྷོ', 'ཊ', 'ཧྥ', 'ཧྥེ', 'ཀྵ', 'ཎི', 'སྭཱ']) expect(isImpossibleSyllable(s)).toBe(false);
    expect(hasForeignStack('ཧྥ')).toBe(true);
    expect(hasForeignStack('སྐྱ')).toBe(false);
  });

  it('cuts a run of letters into the fewest syllables', () => {
    const cuts = (s: string) => splitIntoSyllables(s).map((x) => x.parts.join('་'));
    expect(cuts('ཕྱིརྒྱལ')).toEqual(['ཕྱི་རྒྱལ']);
    expect(cuts('ཁངཔ')).toEqual(['ཁང་པ']); // never ཁ་ང་པ
    expect(cuts('ལོགསར')).toEqual(['ལོ་གསར', 'ལོག་སར', 'ལོགས་ར']);
    expect(cuts('བཀྲཤིསབདེལེགས')).toEqual(['བཀྲ་ཤིས་བདེ་ལེགས']);
    expect(cuts('ཡིན')).toEqual([]); // one syllable
    expect(cuts('ལུུས')).toEqual([]); // cannot be cut
  });

  it('suggests the standard syllables one slip away', () => {
    expect(nearSyllables('སཀད')).toEqual(['སྐད']);
    expect(nearSyllables('རགྱལ')).toEqual(['རྒྱལ']);
    expect(nearSyllables('ཡཀ')).toEqual(['ཡག']);
    expect(nearSyllables('ཡིནས')).toEqual(['ཡིན']);
    expect(nearSyllables('གཀོན')).toEqual(['དཀོན', 'བཀོན']);
    expect(nearSyllables('དཅིག')).toEqual(['གཅིག', 'བཅིག']);
    expect(nearSyllables('ཀིོ')).toEqual(['ཀོ', 'ཀི']);
    expect(nearSyllables('ཁངཔ')).toEqual([]); // a missed tsheg, not a slip inside the syllable
  });

  it('is linear enough for a long text', () => {
    const text = 'ཕྱིརྒྱལ་བཀྲཤིས་ཁོ་ཡོང་གི་རེད། '.repeat(350); // about 10,000 characters
    const t0 = Date.now();
    run(text);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe('word lists', () => {
  it('every listed word is spelled with standard syllables', () => {
    for (const w of [...COMMON_WORDS, ...MISSPELLINGS.values(), ...SUSPECT_SPELLINGS.values(), ...MERGED_WORDS.values()]) {
      for (const s of w.split('་')) expect([w, s, isStandardSyllable(s)]).toEqual([w, s, true]);
    }
  });

  it('no wrong spelling is itself a listed word', () => {
    for (const wrong of [...MISSPELLINGS.keys(), ...SUSPECT_SPELLINGS.keys(), ...MERGED_WORDS.keys()]) expect(COMMON_WORDS.has(wrong)).toBe(false);
  });
});

describe('spelling rules: fixes', () => {
  it.each([
    // ORTH-06 invisible and look-alike characters
    ['ORTH-06 zero-width space inside a word', 'བོ​ད་སྐད་ཡག་པོ་འདུག', 'བོད་སྐད་ཡག་པོ་འདུག'],
    ['ORTH-06 middle dot typed for a tsheg', 'ཁོ་བོད་པ་ཡིན·པ་རེད།', 'ཁོ་བོད་པ་ཡིན་པ་རེད།'],
    ['ORTH-06 Devanagari danda typed for a shad', 'ཁོ་ཡོང་གི་རེད।', 'ཁོ་ཡོང་གི་རེད།'],
    // ORTH-01 precomposed characters
    ['ORTH-01 precomposed long i', 'ཤཱི་ལ་ཕྱིན།', 'ཤཱི་ལ་ཕྱིན།'],
    ['ORTH-01 precomposed bha', 'སམྦྷོ་ཊ།'.replace('བྷ', 'བྷ'), 'སམྦྷོ་ཊ།'.replace('བྷ', 'བྷ')],
    // ORTH-02 vowel typed before the subjoined letter
    ['ORTH-02 vowel before a subjoined letter', 'སིྤྱ་ཚོགས་ཡག་པོ་རེད།', 'སྤྱི་ཚོགས་ཡག་པོ་རེད།'],
    // ORTH-03 doubled vowel sign
    ['ORTH-03 doubled vowel sign', 'ལུུས་པོ་བདེ་པོ་ཡིན།', 'ལུས་པོ་བདེ་པོ་ཡིན།'],
    // ORTH-04 doubled tsheg
    ['ORTH-04 doubled tsheg', 'ཁོ་ཉིན་་ཞིང་ལས་བྱས་སོང་།', 'ཁོ་ཉིན་ཞིང་ལས་བྱས་སོང་།'],
    ['ORTH-04 three tshegs', 'ས་་་ནས་ཡོང་བ་ཡིན།', 'ས་ནས་ཡོང་བ་ཡིན།'],
    ['ORTH-04 doubled tsheg before a shad (then PUNCT-01)', 'ང་འགྲོ་གི་ཡིན་་།', 'ང་འགྲོ་གི་ཡིན།'],
    // ORTH-05 fixed-form letters
    ['ORTH-05 fixed-form ra', 'ཪྒྱལ་པོ་ཕེབས་སོང་།', 'རྒྱལ་པོ་ཕེབས་སོང་།'],
    // ORTH-NEW-01 word list
    ['ORTH-NEW-01 missed wa-zur', 'ང་སློབ་གྲ་ལ་འགྲོ་གི་ཡིན།', 'ང་སློབ་གྲྭ་ལ་འགྲོ་གི་ཡིན།'],
    ['ORTH-NEW-01 with a joined particle', 'ང་སློབ་གྲར་འགྲོ་གི་ཡིན།', 'ང་སློབ་གྲྭར་འགྲོ་གི་ཡིན།'],
    ['ORTH-NEW-01 with a joined genitive', 'སློབ་གྲའི་ནང་ལ་ཡོད།', 'སློབ་གྲྭའི་ནང་ལ་ཡོད།'],
    ['ORTH-NEW-01 missed second suffix', 'ཐུག་རྗེ་ཆེ།', 'ཐུགས་རྗེ་ཆེ།'],
    ['ORTH-NEW-01 missed prefix', 'དེ་རིང་གནམ་ཤིས་ཡག་པོ་འདུག', 'དེ་རིང་གནམ་གཤིས་ཡག་པོ་འདུག'],
    ['ORTH-11 two syllables that make a possible but meaningless one', 'ཉིམ་ཤར་སོང་།', 'ཉི་མ་ཤར་སོང་།'],
    // ORTH-11 missed tsheg
    ['ORTH-11 one possible cut', 'ཨ་ཇོ་ཕྱིརྒྱལ་ལ་ཕྱིན་སོང་།', 'ཨ་ཇོ་ཕྱི་རྒྱལ་ལ་ཕྱིན་སོང་།'],
    ['ORTH-11 a name', 'བཀྲཤིས་ཀྱིས་བྲིས་པ་རེད།', 'བཀྲ་ཤིས་ཀྱིས་བྲིས་པ་རེད།'],
    ['ORTH-11 several cuts, one is a common word', 'ལོགསར་ལ་བཀྲ་ཤིས་བདེ་ལེགས།', 'ལོ་གསར་ལ་བཀྲ་ཤིས་བདེ་ལེགས།'],
    ['ORTH-11 several cuts, one of common syllables', 'ང་ཁྱིམདུ་ལོག་པ་ཡིན།', 'ང་ཁྱིམ་དུ་ལོག་པ་ཡིན།'],
    ['ORTH-11 with a joined particle', 'ང་སློབགྲྭར་འགྲོ་གི་ཡིན།', 'ང་སློབ་གྲྭར་འགྲོ་གི་ཡིན།'],
    ['ORTH-11 a letter that only looks like a suffix slip', 'ཨཕ་ལགས་ཕེབས་སོང་།', 'ཨ་ཕ་ལགས་ཕེབས་སོང་།'],
    ['ORTH-11 twice in one text', 'སྨནཁང་དང་ཚོངཁང་གཉིས་ཡོད།', 'སྨན་ཁང་དང་ཚོང་ཁང་གཉིས་ཡོད།'],
    // ORTH-16 one possible repair that is a common word
    ['ORTH-16 full letter for a subjoined one', 'ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག', 'ཁོང་གི་བོད་སྐད་ཡག་པོ་འདུག'],
    ['ORTH-16 two full letters for a stack', 'སཔྱི་ཚོགས་ཡག་པོ་རེད།', 'སྤྱི་ཚོགས་ཡག་པོ་རེད།'],
  ])('%s', (_name, input, expected) => {
    expect(fixed(input)).toBe(expected);
  });
});

describe('spelling rules: possible issues (the text is not changed)', () => {
  it.each([
    ['ORTH-08 wrong prefix: two possible prefixes', 'ཁོ་གཀོན་པོ་རེད།', 'ORTH-08', 'གཀོན', ['དཀོན', 'བཀོན', 'ག་ཀོན']],
    ['ORTH-08 impossible second suffix', 'ང་འགྲོ་གི་ཡིནས།', 'ORTH-08', 'ཡིནས', ['ཡིན', 'ཡི་ནས', 'ཡིན་ས']],
    ['ORTH-08 a repair and a cut compete', 'སློབ་ཕྲུག་ཚང་མས་དེཔ་ཀློག་གི་འདུག', 'ORTH-08', 'དེཔ', ['དེབ', 'དེ་པ']],
    ['ORTH-08 two different vowel signs', 'ཁོ་ཀིོ་རེད།', 'ORTH-08', 'ཀིོ', ['ཀི', 'ཀོ']],
    ['ORTH-08 a final letter that is no suffix, and a possible cut', 'ད་ལྟ་ཆུ་ཚོཏ་གཅིག་རེད།', 'ORTH-08', 'ཚོཏ', ['ཚོད', 'ཚོ་ཏ']],
    ['ORTH-11 two cuts, neither a known word', 'མེགསོད་ཡོ་བྱད་ཡོད།', 'ORTH-11', 'མེགསོད', ['མེ་གསོད', 'མེག་སོད']],
    // a vowel sign typed at the start of a syllable: the text without it is offered (reviewer 2026-12-05)
    ['ORTH-07 a stray vowel sign', 'ཁོ་ིཀ་རེད།', 'ORTH-07', 'ིཀ', ['ཀ']],
    ['ORTH-07 a lone vowel sign goes with its tsheg', 'ཁོ་སྨན་པ་ཡིན་ནོ་ོ།', 'ORTH-07', '་ོ', ['']],
    ['ORTH-NEW-01 a wrong form that could be right elsewhere', 'ང་ཚོས་ཨ་མར་ཡི་གི་ཞིག་བྲིས་པ་ཡིན།', 'ORTH-NEW-01', 'ཡི་གི', ['ཡི་གེ']],
    ['ORTH-06 reversed gigu', 'ཁོ་ཡྀན་པ་རེད།', 'ORTH-06', 'ཡྀན', ['ཡིན']],
    ['ORTH-15 Latin letters stuck to Tibetan', 'བཀྲa་ཤིས་བདེ་ལེགས།', 'ORTH-15', 'a', []],
    // the number in Tibetan digits, the reviewer's spacing first (2026-12-05)
    ['ORTH-13 mixed digits', 'སྤྱི་ལོ་༢༠2༥ ལོར་རེད།', 'ORTH-13', '༢༠2༥', [' ༢༠༢༥', '༢༠༢༥']],
    ['ORTH-13 mixed digits before a tsheg', 'ཁོ་ལོ་༡5་ལོན་སོང་།', 'ORTH-13', '༡5་', [' ༡༥ ', '༡༥་']],
    ['ORTH-13 a digit inside a word', 'ཁོ་ཡ2ན་པ་རེད།', 'ORTH-13', '2', []],
  ])('%s', (_name, input, id, on, options) => {
    const r = run(input);
    expect(r.text).toBe(input);
    expect(flagsOf(input)).toContainEqual({ id, on, options });
  });
});

describe('spelling rules: correct text stays as it is', () => {
  it.each([
    'ཨོཾ་མ་ཎི་པདྨེ་ཧཱུྃ།', // mantra (ORTH-12)
    'བཛྲ་གུ་རུ་པདྨ་སིདྡྷི་ཧཱུྃ།', // Sanskrit stacks
    'ཐོན་མི་སམྦྷོ་ཊས་ཡི་གེ་བཟོས་པ་རེད།', // a Sanskrit name
    'ཁོ་ཧྥ་རན་སི་ནས་ཡིན།', // a loanword with a foreign stack
    'ཏུའུ་ལགས་ཕེབས་སོང་།', // a Chinese name
    'ཀུན་ཏུ་བཟང་པོ་རེད།', // da-drag word
    'གྲྭ་པ་ཚོས་སློབ་གྲྭར་དཔེ་ཆ་བལྟས་པ་རེད།', // wa-zur words
    'ལ་དྭགས་ལ་ཁྱེའུ་ཞིག་ཡོད།', // complete syllables from the list
    'ནམ་མཁའ་མཐའ་མེད་པ་རེད།', // suffix འ
    'དགོང་དག་མར་མེ་སྦར་བ་ཡིན།', // དགོང་དག "evening", not a misspelt དགོངས་དག
    'ཡི་གེ་རྒན་པ་ཞིག་རེད།', // ཡི་གེ + རྒན་པ, not a misspelt དགེ་རྒན
    'བཀྲ་ཤིས་ཀྱིས་ཁ་བཏགས་ཕུལ་སོང་།', // བཀྲ་ཤིས is not བཀྲ་ཤི + ས
    'སངས་རྒྱས་ཀྱི་གནམ་གཤིས།', // the right forms of listed words
    'ཁོང་གི་ཚབ་ལ་ང་ཡོང་བ་ཡིན།', // ཚབ "substitute": a real word, not ཚ་བ
    'ཁབ་ཅིག་དགོས།', // ཁབ "needle"
    'ཁོ་ཚོ་སོང༌།', // the non-breaking tsheg is a valid tsheg
    'སྤྱི་ལོ་༢༠༢༥ ལོར་ལྷ་སར་ཕྱིན་པ་ཡིན།', // Tibetan digits
    'ངས་ 2025 ལོར་བྲིས་པ་ཡིན།', // Western digits, spaced
    'ངས་ Google ནས་བཙལ་བ་ཡིན།', // Latin word, spaced
    'དྲ་ཚིགས་ www.example.com ལ་གཟིགས།',
    'ཁོང་གིས་«ང་སཀད་མི་ཤེས»ཞེས་གསུངས།', // quoted words are the speaker's, even when wrong
    'ང་​ཚོ་​འགྲོ།', // a zero-width space after a tsheg (line-break hint) stays
  ])('%s', (text) => {
    const r = run(text);
    expect(r.text).toBe(text);
    expect(r.flags.filter((f) => f.ruleId.startsWith('ORTH'))).toEqual([]);
  });
});

describe('spelling rules: findings', () => {
  it('reports the exact span, kind and a plain sentence', () => {
    const text = 'ཨ་ཇོ་ཕྱིརྒྱལ་ལ་ཕྱིན་སོང་།';
    const { applied } = run(text);
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({ ruleId: 'ORTH-11', action: 'auto', type: 'punctuation', subtype: 'missing_tsheg', replacement: 'ཕྱི་རྒྱལ', explanation: 'A tsheg (་) is needed between the syllables of ཕྱི་རྒྱལ.' });
    expect(text.slice(applied[0].start, applied[0].end)).toBe('ཕྱིརྒྱལ');
  });

  it('labels a word-list fix as spelling', () => {
    const { applied } = run('ང་སློབ་གྲར་འགྲོ།');
    expect(applied[0]).toMatchObject({ ruleId: 'ORTH-NEW-01', type: 'spelling', subtype: 'spelling', replacement: 'སློབ་གྲྭར', explanation: 'The word is spelled སློབ་གྲྭ, not སློབ་གྲ.' });
  });
});
