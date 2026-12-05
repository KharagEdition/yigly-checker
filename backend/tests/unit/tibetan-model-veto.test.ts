/**
 * Regression: the 2026-11-11 benchmark showed the model "upgrading" pronouns (ཁྱོད → ཁྱེད 47 times, ཁོ → ཁོང 19),
 * and turning གྲྭ་པ into གྲྭ་བ (13). The answer keys want neither, so they are undone before the rules run.
 */
import { vetoModelEdits } from '../../src/utils/tibetan/model-veto';
import { GRAMMAR_SYSTEM_PROMPT, GRAMMAR_TIBETAN_ADDENDUM } from '../../src/modules/grammar/grammar.prompt';

describe('vetoModelEdits()', () => {
  it.each([
    ['pronoun ཁྱོད → ཁྱེད', 'ང་ཁྱོད་ལ་ཁ་པར་གཏོང་གི་ཡིན།', 'ང་ཁྱེད་ལ་ཁ་པར་གཏོང་གི་ཡིན།'],
    ['pronoun ཁྱོད → ཁྱེད་རང', 'ཁྱོད་ག་པར་འགྲོ་གི་ཡོད།', 'ཁྱེད་རང་ག་པར་འགྲོ་གི་ཡོད།'],
    ['pronoun ཁོ → ཁོང', 'ཁོ་སང་ཉིན་ཡོང་གི་རེད།', 'ཁོང་སང་ཉིན་ཡོང་གི་རེད།'],
    ['genitive pronoun ཁོའི → ཁོང་གི', 'ཁོའི་དེབ་འདི་རེད།', 'ཁོང་གི་དེབ་འདི་རེད།'],
    ['monk གྲྭ་པ → གྲྭ་བ', 'དགོན་པའི་གྲྭ་པ་ཚོས་ཇ་བཏུངས།', 'དགོན་པའི་གྲྭ་བ་ཚོས་ཇ་བཏུངས།'],
  ])('undoes: %s', (_name, original, model) => {
    expect(vetoModelEdits(original, model)).toEqual({ text: original, reverted: expect.any(Number) });
    expect(vetoModelEdits(original, model).reverted).toBeGreaterThan(0);
  });

  it.each([
    ['ergative added to a completed action', 'ང་ཡི་གེ་བྲིས་པ་ཡིན།', 'ངས་ཡི་གེ་བྲིས་པ་ཡིན།'],
    ['ergative added before སོང', 'ཁོ་ཁ་ལག་བཟས་སོང་།', 'ཁོས་ཁ་ལག་བཟས་སོང་།'],
    ['a particle fix', 'བོད་གི་སྐད་ཡིག', 'བོད་ཀྱི་སྐད་ཡིག'],
    ['a lost ས put back on a verb (spelling, not an ergative)', 'ང་ཚོས་དེ་ཤེ་ཀྱི་ཡོད།', 'ང་ཚོས་དེ་ཤེས་ཀྱི་ཡོད།'],
    ['པ → བ after a verb (the real letter rule)', 'ང་ཚོས་ཁ་བཏགས་ཕུལ་པ་ཡིན།', 'ང་ཚོས་ཁ་བཏགས་ཕུལ་བ་ཡིན།'],
    ['an honorific verb', 'རྒན་ལགས་ཕྱིན་སོང་།', 'རྒན་ལགས་ཕེབས་སོང་།'],
    ['a spelling fix', 'སློབ་གྲ་ཆེན་པོ།', 'སློབ་གྲྭ་ཆེན་པོ།'],
    ['a different pronoun the writer did not have', 'ཁོང་ཕེབས་སོང་།', 'ཁོང་ཕེབས་སོང་།'],
  ])('keeps: %s', (_name, original, model) => {
    expect(vetoModelEdits(original, model)).toEqual({ text: model, reverted: 0 });
  });

  // Reviewer 2026-12-02: in a present-tense clause the ergative is optional and the sentence without it is
  // correct, so an ergative the model adds there is undone (it was the main harm on the 750 rule cases).
  it.each([
    ['ཨ་མ → ཨ་མས before བྱེད་ཀྱི་ཡོད་རེད', 'ཨ་མ་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད།', 'ཨ་མས་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད།'],
    ['ཚོ → ཚོས before བྱེད་ཀྱི་འདུག', 'ཞིང་པ་ཚོ་ཞིང་ཁར་ལས་ཀ་བྱེད་ཀྱི་འདུག', 'ཞིང་པ་ཚོས་ཞིང་ཁར་ལས་ཀ་བྱེད་ཀྱི་འདུག'],
    ['ང → ངས before ཤེས་ཀྱི་ཡོད', 'ཁོ་ག་པར་ཡོད་པ་ང་ཤེས་ཀྱི་ཡོད།', 'ཁོ་ག་པར་ཡོད་པ་ངས་ཤེས་ཀྱི་ཡོད།'],
    ['ང་ཚོ → ང་ཚོས before བྱེད་ཀྱི་མེད', 'ང་ཚོ་ཆུ་ལ་དོ་སྣང་བྱེད་ཀྱི་མེད།', 'ང་ཚོས་ཆུ་ལ་དོ་སྣང་བྱེད་ཀྱི་མེད།'],
    ['ཁོ → ཁོས when the verb is coming (ཡོང་བ་རེད)', 'ཁོ་ལས་ཀ་བྱེད་པར་ཡོང་བ་རེད།', 'ཁོས་ལས་ཀ་བྱེད་པར་ཡོང་བ་རེད།'],
    ['a separate particle (ཁོང → ཁོང་གིས)', 'ཁོང་དེབ་ཀློག་གི་ཡོད།', 'ཁོང་གིས་དེབ་ཀློག་གི་ཡོད།'],
  ])('undoes an ergative added in the present, and offers it as an optional card: %s', (_name, original, model) => {
    const r = vetoModelEdits(original, model);
    expect(r).toMatchObject({ text: original, reverted: 1 });
    expect(r.suggestions).toHaveLength(1);
    const s = r.suggestions![0];
    expect(s.ruleId).toBe('CASE-25');
    expect(original.slice(s.start, s.end)).toBe(s.original);
    // accepting the card gives the model's sentence back
    expect(original.slice(0, s.start) + s.replacement + original.slice(s.end)).toBe(model);
  });

  it("explains the optional ergative card in the reviewer's Tibetan wording, then in English", () => {
    const r = vetoModelEdits('ཨ་མ་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད།', 'ཨ་མས་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད།');
    expect(r.suggestions![0].explanation).toBe(
      'འདེམས་ཀ། ཨ་མས་ཞེས་བྱེད་སྒྲ་སྦྱར་ན་བྱེད་པ་པོ་གསལ་པོར་སྟོན། ད་ལྟའི་ཚིག་གྲུབ་ནང་བྱེད་སྒྲ་མ་སྦྱར་ཡང་ཆོག ཨ་མ་ཞེས་པ་ཡང་ཡང་དག་རེད། '
        + 'Optional: ཨ་མས marks the doer with the ergative for emphasis or clarity. In a present-tense sentence it can be left out; ཨ་མ is also correct.',
    );
    // a separate particle keeps its own tsheg inside the quoted words
    expect(vetoModelEdits('ཁོང་དེབ་ཀློག་གི་ཡོད།', 'ཁོང་གིས་དེབ་ཀློག་གི་ཡོད།').suggestions![0].explanation)
      .toMatch(/^འདེམས་ཀ། ཁོང་གིས་ཞེས་.*ཁོང་ཞེས་པ་ཡང་ཡང་དག་རེད། Optional: ཁོང་གིས /);
  });

  it('keeps the other fixes in a sentence where it undoes the ergative', () => {
    expect(vetoModelEdits('ཨ་མ་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད། ཁོ་ཁ་ལག་བཟས་སོང་།', 'ཨ་མས་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད། ཁོས་ཁ་ལག་བཟས་སོང་།').text).toBe('ཨ་མ་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད། ཁོས་ཁ་ལག་བཟས་སོང་།');
  });

  it('undoes only the bad edit and keeps the good one in the same text', () => {
    const original = 'ཁྱོད་ཀྱི་དཔེ་མཛོད་གི་དེབ།';
    const model = 'ཁྱེད་ཀྱི་དཔེ་མཛོད་ཀྱི་དེབ།';
    expect(vetoModelEdits(original, model).text).toBe('ཁྱོད་ཀྱི་དཔེ་མཛོད་ཀྱི་དེབ།');
  });

  it('returns the model text untouched when nothing changed or the text was rewritten', () => {
    expect(vetoModelEdits('ཀ', 'ཀ')).toEqual({ text: 'ཀ', reverted: 0 });
    expect(vetoModelEdits('', 'ཁོང་')).toEqual({ text: 'ཁོང་', reverted: 0 });
  });
});

describe('punctuation and Sanskrit the writer chose (rule cases, 2026-11-30)', () => {
  // Inputs and model answers are real: benchmark/results/tibetan-rule-cases-ai-2026-11-30.
  it.each([
    ['a shad after ག with a space taken away', 'གནམ་གཤིས་གྲང་མོ་ཡོད་ཀྱང་ཉི་མ་ཤར་འདུག །', 'གནམ་གཤིས་གྲང་མོ་ཡོད་ཀྱང་ཉི་མ་ཤར་འདུག།'],
    ['a double shad made single', 'ཁོ་ཚོ་ལྷ་སར་སླེབས་སོང་།།', 'ཁོ་ཚོ་ལྷ་སར་སླེབས་སོང་།'],
    ['the non-breaking tsheg turned into a tsheg', 'ཨ་ཅག་གིས་ང་ལ་ལག་རྟགས་ཤིག་སྤྲད་བྱུང༌།', 'ཨ་ཅག་གིས་ང་ལ་ལག་རྟགས་ཤིག་སྤྲད་བྱུང་།'],
    ['zero-width spaces removed', 'ང་\u200bཚོ་\u200bའགྲོ།', 'ང་ཚོ་འགྲོ།'],
    ['a colon turned into a shad', 'མིང་: ཚེ་རིང', 'མིང་། ཚེ་རིང'],
    ['a Sanskrit stack split', 'ཁོ་བུདདྷ་གཡཱ་ལ་ཕྱིན་སོང་།', 'ཁོ་བུད་དྷ་ག་ཡཱ་ལ་ཕྱིན་སོང་།'],
    ['a Sanskrit reversed vowel removed', 'ཀྲྀཥྞ་ནི་ལྷ་ཞིག་རེད།', 'ཀྲཥྞ་ནི་ལྷ་ཞིག་རེད།'],
  ])('undoes: %s', (_name, original, model) => {
    expect(vetoModelEdits(original, model)).toEqual({ text: original, reverted: expect.any(Number) });
  });

  it.each([
    ['a shad joined straight to a final ག taken away (benchmark grammar-bo-575)', 'དཔེ་དེབ་གཡར་མི་ཆོག། གསུམ་པ།', 'དཔེ་དེབ་གཡར་མི་ཆོག གསུམ་པ།'],
    ['a tsheg added inside ལྷ words (ལྷ is Tibetan, not Sanskrit)', 'ཤོགལྷེ་འདྲལ་བ།', 'ཤོག་ལྷེ་འདྲལ་བ།'],
    ['a shad added at the end', 'ང་ཚོ་འགྲོ', 'ང་ཚོ་འགྲོ།'],
  ])('keeps: %s', (_name, original, model) => {
    expect(vetoModelEdits(original, model)).toEqual({ text: model, reverted: 0 });
  });
});

describe('the prompt does not teach pronoun upgrades', () => {
  const prompt = GRAMMAR_SYSTEM_PROMPT + GRAMMAR_TIBETAN_ADDENDUM;
  it('tells the model to keep the writer\'s pronouns', () => {
    expect(prompt).toContain("Keep the writer's pronouns as written");
    expect(prompt).not.toMatch(/Polite you/);
  });
  it('limits the ergative to completed actions', () => {
    expect(prompt).toContain('Do not add it in the present or future');
  });
});

describe('the punctuation veto stays fast on long runs of spaces', () => {
  it('handles 50,000 spaces in well under a second', () => {
    const spaces = ' '.repeat(50_000);
    const t0 = Date.now();
    vetoModelEdits(`ཁོ་ག${spaces}x:`, `ཁོ་ག${spaces}y།`);
    vetoModelEdits(`ཁོ་ག${spaces}ཀ`, `ཁོ་གཀ`);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
