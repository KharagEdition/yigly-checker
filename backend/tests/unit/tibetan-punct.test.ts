/**
 * Tibetan punctuation rules (rules/punctuation.ts): tsheg, shad and spaces.
 * Every rule: wrong text → the exact result, and correct look-alikes that must stay as they are.
 */
import { runTibetanRules } from '../../src/utils/tibetan/engine';

const run = (text: string) => runTibetanRules(text, { groups: ['orth', 'punct'] });
const fixed = (text: string) => run(text).text;

describe('punctuation rules: fixes', () => {
  it.each([
    // PUNCT-NEW-03 a tsheg with no syllable before it
    ['PUNCT-NEW-03 tsheg at the start', '་ཁོ་ཡོང་གི་རེད།', 'ཁོ་ཡོང་གི་རེད།'],
    ['PUNCT-NEW-03 tsheg after a shad', 'ཁོ་ཡོང་གི་རེད།་ང་འགྲོ་གི་ཡིན།', 'ཁོ་ཡོང་གི་རེད།ང་འགྲོ་གི་ཡིན།'],
    ['PUNCT-NEW-03 tsheg after a space', 'ཁོ་ཡོང་གི་རེད། ་ང་འགྲོ་གི་ཡིན།', 'ཁོ་ཡོང་གི་རེད། ང་འགྲོ་གི་ཡིན།'],
    ['PUNCT-NEW-03 tsheg at the start of a line', 'ཁོ་ཡོང་གི་རེད།\n་ང་འགྲོ་གི་ཡིན།', 'ཁོ་ཡོང་གི་རེད།\nང་འགྲོ་གི་ཡིན།'],
    // PUNCT-09 space before a shad
    ['PUNCT-09 space before a shad', 'ཁོ་བོད་པ་ཡིན །', 'ཁོ་བོད་པ་ཡིན།'],
    ['PUNCT-09 after ང the tsheg comes back (PUNCT-02)', 'ཁོ་ལྷ་སར་ཕྱིན་སོང །', 'ཁོ་ལྷ་སར་ཕྱིན་སོང་།'],
    ['PUNCT-09 tsheg, space, shad', 'ཁོ་བོད་པ་ཡིན་ །', 'ཁོ་བོད་པ་ཡིན།'],
    // PUNCT-10 stray shad at the start
    ['PUNCT-10 shad at the start of the text', '། ཁོ་ཡོང་གི་རེད།', 'ཁོ་ཡོང་གི་རེད།'],
    // PUNCT-04 a space where a sentence ends
    ['PUNCT-04 auxiliary, space, new sentence', 'ཁོ་ཡོང་གི་རེད ང་འགྲོ་གི་ཡིན།', 'ཁོ་ཡོང་གི་རེད། ང་འགྲོ་གི་ཡིན།'],
    ['PUNCT-04 after ང the shad keeps its tsheg', 'ཁོ་ཕྱིན་སོང ད་ལྟ་མི་འདུག', 'ཁོ་ཕྱིན་སོང་། ད་ལྟ་མི་འདུག'],
    ['PUNCT-04 tsheg and space after ང', 'ཁོ་ཕྱིན་སོང་ ད་ལྟ་མི་འདུག', 'ཁོ་ཕྱིན་སོང་། ད་ལྟ་མི་འདུག'],
    ['PUNCT-04 tsheg and space after another letter', 'དེབ་མང་པོ་ཡོད་ ཞོགས་པ་འགྲོ་དགོས།', 'དེབ་མང་པོ་ཡོད། ཞོགས་པ་འགྲོ་དགོས།'],
    // PUNCT-NEW-02 a space inside a common word
    ['PUNCT-NEW-02 space inside a common word', 'ཁྱེད རང་ག་པར་ཕེབས་ཀྱི་ཡིན།', 'ཁྱེད་རང་ག་པར་ཕེབས་ཀྱི་ཡིན།'],
    ['PUNCT-NEW-02 inside a longer word', 'ང་དཔེ་མཛོད ཁང་ལ་འགྲོ་གི་ཡིན།', 'ང་དཔེ་མཛོད་ཁང་ལ་འགྲོ་གི་ཡིན།'],
    // PUNCT-NEW-01 no shad at the end
    ['PUNCT-NEW-01 after a copula', 'ངས་ཁ་ལག་ཟས་པ་ཡིན', 'ངས་ཁ་ལག་ཟས་པ་ཡིན།'],
    ['PUNCT-NEW-01 after ང: tsheg and shad', 'ཁོ་ལྷ་སར་ཕྱིན་སོང', 'ཁོ་ལྷ་སར་ཕྱིན་སོང་།'],
    ['PUNCT-NEW-01 the text ends in a tsheg', 'ཁོ་ཡོང་གི་རེད་', 'ཁོ་ཡོང་གི་རེད།'],
    ['PUNCT-NEW-01 ང and a tsheg at the end', 'ཁོ་ལྷ་སར་ཕྱིན་སོང་', 'ཁོ་ལྷ་སར་ཕྱིན་སོང་།'],
    ['PUNCT-NEW-01 a negated verb', 'ཁོ་ད་ལྟ་མ་ཐོན', 'ཁོ་ད་ལྟ་མ་ཐོན།'],
    ['PUNCT-NEW-01 a question particle after the copula', 'ཁྱེད་རང་བོད་པ་ཡིན་ནམ', 'ཁྱེད་རང་བོད་པ་ཡིན་ནམ།'],
    ['PUNCT-NEW-01 at the end of every line', 'ཁོ་ཡོང་གི་རེད\nང་འགྲོ་གི་ཡིན', 'ཁོ་ཡོང་གི་རེད།\nང་འགྲོ་གི་ཡིན།'],
    ['PUNCT-NEW-01 keeps trailing spaces', 'ངས་ཁ་ལག་ཟས་པ་ཡིན  ', 'ངས་ཁ་ལག་ཟས་པ་ཡིན།  '],
    // the reviewed data never writes a shad after a sentence-final ག (31 gold removals)
    ['PUNCT-03 shad after a final འདུག at the end', 'ལྗོན་ཤིང་ཆེན་པོ་ཞིག་འདུག།', 'ལྗོན་ཤིང་ཆེན་པོ་ཞིག་འདུག'],
    ['PUNCT-03 shad after འདུག between sentences', 'མཛེས་པོ་འདུག། ང་ཚོ་འགྲོ།', 'མཛེས་པོ་འདུག ང་ཚོ་འགྲོ།'],
    ['PUNCT-03 keeps the sentences apart', 'མཛེས་པོ་འདུག།ང་ཚོ་འགྲོ།', 'མཛེས་པོ་འདུག ང་ཚོ་འགྲོ།'],
    ['PUNCT-03 after ཆོག', 'ཁྱེད་རང་འགྲོ་ཆོག། ང་སྡོད་ཀྱི་ཡིན།', 'ཁྱེད་རང་འགྲོ་ཆོག ང་སྡོད་ཀྱི་ཡིན།'],
  ])('%s', (_name, input, expected) => {
    expect(fixed(input)).toBe(expected);
  });
});

describe('punctuation rules: possible issues (the text is not changed)', () => {
  it.each([
    ['PUNCT-03 shad after a noun in ག stays a possible issue', 'འདི་ནི་ངའི་སློབ་ཕྲུག། ཁོ་ཡག་པོ་འདུག', 'PUNCT-03', 'ག།', ['ག']],
    ['PUNCT-03 after a final ཀ', 'ཁོས་ལས་ཀ། བྱས་སོང་།', 'PUNCT-03', 'ཀ།', ['ཀ']],
    ['PUNCT-NEW-02 a space that may be a tsheg or a shad', 'ངས་ཞོགས་ཇ བཟོས་པ་ཡིན།', 'PUNCT-NEW-02', ' ', ['་', '། ']],
    ['PUNCT-NEW-02 the auxiliary goes on (ཡོད་པ་རེད)', 'ཁོ་ལ་དེབ་ཡོད པ་རེད།', 'PUNCT-NEW-02', ' ', ['་', '། ']],
    ['PUNCT-NEW-02 after ང the shad option keeps the tsheg', 'ཁོང ཁྱེད་ཀྱི་གྲོགས་པོ་རེད།', 'PUNCT-NEW-02', ' ', ['་', '་། ']],
    // a shad at the start of a line belongs to the line before (a heading may end in a shad, reviewer 2026-12-05)
    ['PUNCT-10 shad at the start of a line moves up', 'ཁོ་ཡོང་གི་འདུག\n།ང་འགྲོ་གི་ཡིན།', 'PUNCT-10', '\n།', ['།\n']],
    ['PUNCT-11 question mark','ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ?', 'PUNCT-11', '?', ['།']],
    ['PUNCT-11 full stop after ང', 'ཁོ་ལྷ་སར་ཕྱིན་སོང.', 'PUNCT-11', '.', ['་།']],
    ['PUNCT-11 comma', 'ཆར་པ་བབས་ན, ང་མི་འགྲོ།', 'PUNCT-11', ',', ['།']],
    ['PUNCT-11 after a shad', 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།?', 'PUNCT-11', '།?', ['།']],
    ['PUNCT-12 shad before a particle', 'ཁོས་ཁ་ལག་ཟ། གི་ཡོད།', 'PUNCT-12', '། ', ['་']],
    ['PUNCT-12 double shad before a connective', 'ཁོ་སླེབས།། ནས་ཁ་ལག་ཟས་སོང་།', 'PUNCT-12', '།། ', ['་']],
    ['PUNCT-12 after ང the old tsheg is replaced too', 'ཁོང་།གིས་བྲིས་པ་རེད།', 'PUNCT-12', '་།', ['་']],
    ['PUNCT-NEW-05 shad after a genitive', 'ང་ཚོའི། སློབ་གྲྭ་ཆེན་པོ་རེད།', 'PUNCT-NEW-05', '། ', ['་']],
    ['PUNCT-NEW-04 double shad inside a sentence', 'ཨ་མས།། ཡི་གེ་བྲིས་སོང་།', 'PUNCT-NEW-04', '།། ', ['་', '། ']],
    ['PUNCT-NEW-04 after a finished sentence the single shad comes first', 'ཁོ་ཡོང་གི་རེད།། ང་འགྲོ་གི་ཡིན།', 'PUNCT-NEW-04', '།། ', ['། ', '་']],
  ])('%s', (_name, input, id, on, options) => {
    const r = run(input);
    expect(r.text).toBe(input);
    expect(r.flags.map((f) => ({ id: f.ruleId, on: input.slice(f.start, f.end), options: f.options }))).toContainEqual({ id, on, options });
  });
});

describe('punctuation rules: correct text stays as it is', () => {
  it.each([
    // PUNCT-03: the traditional sentence break after ག / ཀ
    'ཡག་པོ་འདུག ཁོ་ཚོ་ཡོང་གི་རེད།',
    'དེ་རིང་གནམ་གཤིས་ཡག་པོ་འདུག',
    'ཁྱེད་རང་བཞུགས་རོགས།', // གས keeps its shad
    'སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ། གྲུ།', // a stacked ག keeps its shad
    'ཀ། ཁ། ག། ང་།', // list labels
    'དགེ་ལེགས་འཕེལ། །ཡག ། །', // traditional "ག །"
    // PUNCT-05 / 06 / 07 / 08 / 13: clause shad, double shad, special marks
    'གལ་སྲིད་ཆར་པ་བབས་ན། ང་མི་འགྲོ།',
    'ལོ་གསར་ལ་བཀྲ་ཤིས་བདེ་ལེགས།།',
    '༄༅། །བླ་མ་ལ་ཕྱག་འཚལ་ལོ། །',
    '།བླ་མ་ལ་ཕྱག་འཚལ་ལོ། །\n།སངས་རྒྱས་ལ་ཕྱག་འཚལ་ལོ། །', // verse lines start with a shad
    'དཀོན་མཆོག་གསུམ་གྱི། །བྱིན་རླབས་ཀྱིས། །', // a verse line may end in a genitive
    'བོད་ཡུལ་མཐོ་སྒང་ཡངས་ཤིང་ཆེ། །གངས་རི་དཀར་པོས་བསྐོར་བའི་ཞིང་༎',
    '༈ བླ་མ་མཁྱེན།',
    'ཨོཾ་ཨཱཿཧཱུྃ༔ བཛྲ་གུ་རུ༔',
    'ཁོ་ཡོང་གི་རེད༑',
    // PUNCT-NEW-01: titles, names, headings, list entries and unfinished clauses get no shad
    'སློབ་གྲྭ',
    'བོད་ཀྱི་ལོ་རྒྱུས',
    'བཀྲ་ཤིས་བདེ་ལེགས',
    'ང་ཡིན',
    'དཔེ་ཆ་ཀློག་པ',
    'ལས་འགན།\nསློབ་སྦྱོང\nརྩེད་མོ',
    'ཁོ་ཡོང་ན', // an unfinished clause
    'སྐུ་ཞབས་བཀྲ་ཤིས་ལགས', // a name with ལགས
    // PUNCT-04 / PUNCT-NEW-02: spaces that are correct
    'སྤྱི་ལོ་༡༩༨༥ ལོར་བཙུགས་པ་རེད།',
    'ཚོགས་འདུར་མི་གྲངས་ 123 ཞུགས་ཡོད།',
    'ཁོ་ཡོང་གི་རེད། ང་འགྲོ་གི་ཡིན།',
    'ཁོ་ཡོང་གི་རེད།\n\nང་འགྲོ་གི་ཡིན།',
    // PUNCT-11: marks that are not Tibetan punctuation
    'དྲ་ཚིགས་ www.example.com ལ་གཟིགས།',
    'ཚད་ ༡.༥ ཡིན།',
    'གོང་ཚད་ 1.5 རེད།',
    // PUNCT-12: words that only look like a particle after a shad
    'ཁོང་གིས་ང་ཡིན། ཞེས་གསུངས།',
    'ལོ་ཏོག་ཡག་པོ་བྱུང་སོང་། ནས་དང་གྲོ་དང་སྲན་མ་ཡོད།', // ནས "barley"
    'རྒྱལ་ཁ་ཐོབ་པ་རེད། རུ་ཁག་གི་འགོ་ཁྲིད་དགའ་སོང་།', // རུ་ཁག "team"
    'ཁོ་ཡོང་སོང་། ཡང་སྐྱར་ཕྱིན་སོང་།',
    // PUNCT-01 / 02 are still right
    'ཁོ་ཚོ་སོང་།',
    'བཏང་ངོ་།',
    '', // empty
  ])('%s', (text) => {
    expect(run(text)).toEqual({ text, applied: [], flags: [] });
  });
});

describe('punctuation rules: findings', () => {
  it('reports the missing final shad as an insertion at the end', () => {
    const text = 'ངས་ཁ་ལག་ཟས་པ་ཡིན';
    const { applied } = run(text);
    expect(applied).toEqual([{ ruleId: 'PUNCT-NEW-01', action: 'auto', start: text.length, end: text.length, replacement: '།', type: 'punctuation', subtype: 'shad_tsheg', explanation: 'The sentence must end with a shad (།).' }]);
  });

  it('reports a space inside a word with its exact span', () => {
    const text = 'ཁྱེད རང་ཡིན།';
    const { applied } = run(text);
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({ ruleId: 'PUNCT-NEW-02', start: 4, end: 5, replacement: '་', subtype: 'missing_tsheg' });
  });

  it('fixes several things in one text over several passes', () => {
    expect(fixed('་ཁྱེད རང་སློབགྲྭར་ཕེབས་་ཀྱི་ཡིན །ང་ཡང་འགྲོ་གི་ཡིན')).toBe('ཁྱེད་རང་སློབ་གྲྭར་ཕེབས་ཀྱི་ཡིན།ང་ཡང་འགྲོ་གི་ཡིན།');
  });
});
