/**
 * Rules vs AI, the pure comparison (src/analytics/rules-vs-ai.ts): span overlap + replacement, with
 * English, Tibetan and mixed text, and UTF-16 offsets (emoji, Tibetan stacks).
 */
import { compareFixes, spansOverlap, type CapturedFix } from '../../src/analytics/rules-vs-ai';

/** A fix on `text` at the first occurrence of `original` (after `from`). */
function fix(text: string, source: 'rules' | 'ai', original: string, replacement: string, extra: Partial<CapturedFix> = {}, from = 0): CapturedFix {
  const start = text.indexOf(original, from);
  if (start < 0) throw new Error(`"${original}" not in text`);
  return {
    source,
    kind: 'fix',
    rule_id: source === 'rules' ? 'R-1' : null,
    error_type: 'grammar',
    start,
    end: start + original.length,
    original,
    replacement,
    ...extra,
  };
}

describe('spansOverlap', () => {
  it('shares a character; touching spans do not overlap', () => {
    expect(spansOverlap({ start: 0, end: 3 }, { start: 2, end: 5 })).toBe(true);
    expect(spansOverlap({ start: 0, end: 3 }, { start: 3, end: 5 })).toBe(false);
  });
  it('an insertion overlaps the span it touches or sits in, and another insertion at the same point', () => {
    expect(spansOverlap({ start: 3, end: 3 }, { start: 0, end: 3 })).toBe(true);
    expect(spansOverlap({ start: 3, end: 3 }, { start: 3, end: 3 })).toBe(true);
    expect(spansOverlap({ start: 3, end: 3 }, { start: 4, end: 6 })).toBe(false);
  });
});

describe('compareFixes: English', () => {
  const text = 'I ate a apple and she go home.';

  it('same span, same replacement → both', () => {
    const c = compareFixes(text, [fix(text, 'rules', 'a', 'an', {}, 6)], [fix(text, 'ai', 'a', 'an', {}, 6)]);
    expect(c).toMatchObject({ rules_count: 1, ai_count: 1, both_count: 1, differ_count: 0, rules_only_count: 0, ai_only_count: 0 });
    expect(c.per_rule).toEqual([{ source: 'rules', kind: 'fix', rule_id: 'R-1', error_type: 'grammar', outcome: 'both' }]);
  });

  it('different spans that give the same text → both (word diff vs a lint on one word)', () => {
    // The rule changes "a" → "an"; the AI rewrote "a apple" → "an apple".
    const c = compareFixes(text, [fix(text, 'rules', 'a', 'an', {}, 6)], [fix(text, 'ai', 'a apple', 'an apple')]);
    expect(c.both_count).toBe(1);
  });

  it('same place, different fix → differ; the AI fix is not also ai_only', () => {
    const c = compareFixes(text, [fix(text, 'rules', 'go', 'goes')], [fix(text, 'ai', 'go', 'went')]);
    expect(c).toMatchObject({ both_count: 0, differ_count: 1, ai_only_count: 0 });
    expect(c.per_rule.map((p) => p.outcome)).toEqual(['differ']);
  });

  it('a rule fix the AI did not make → rules_only; an AI fix no rule made → ai_only', () => {
    const c = compareFixes(text, [fix(text, 'rules', 'a', 'an', {}, 6)], [fix(text, 'ai', 'go', 'goes')]);
    expect(c).toMatchObject({ both_count: 0, rules_only_count: 1, ai_only_count: 1 });
    expect(c.per_rule).toEqual([
      { source: 'rules', kind: 'fix', rule_id: 'R-1', error_type: 'grammar', outcome: 'rules_only' },
      { source: 'ai', kind: 'fix', rule_id: null, error_type: 'grammar', outcome: 'ai_only' },
    ]);
  });

  it('no fixes on either side → all zero', () => {
    expect(compareFixes(text, [], [])).toMatchObject({ rules_count: 0, ai_count: 0, per_rule: [] });
  });

  it('per_rule carries no text', () => {
    const c = compareFixes(text, [fix(text, 'rules', 'go', 'goes')], [fix(text, 'ai', 'apple', 'pear')]);
    const json = JSON.stringify(c);
    expect(json).not.toContain('goes');
    expect(json).not.toContain('apple');
    expect(json).not.toContain('pear');
  });
});

describe('compareFixes: Tibetan', () => {
  // A missing shad at the end (rule inserts "།"), and a particle.
  const text = 'ང་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད';

  it('an insertion at the end, same on both sides → both', () => {
    const end = text.length;
    const rule: CapturedFix = { source: 'rules', kind: 'fix', rule_id: 'PUNCT-01', error_type: 'punctuation', start: end, end, original: '', replacement: '།' };
    // The AI's word diff replaced the last syllable with itself + shad.
    const ai = fix(text, 'ai', 'ཡོད', 'ཡོད།');
    expect(compareFixes(text, [rule], [ai])).toMatchObject({ both_count: 1, ai_only_count: 0 });
  });

  it('the AI changed the same syllable differently → differ', () => {
    const rule = fix(text, 'rules', 'གི', 'གིན', { rule_id: 'VERB-CONN-02' });
    const ai = fix(text, 'ai', 'གི', 'ཀྱི');
    expect(compareFixes(text, [rule], [ai]).per_rule[0]).toMatchObject({ rule_id: 'VERB-CONN-02', outcome: 'differ' });
  });

  it('a flag counts both when one of its options gives the AI text, differ otherwise', () => {
    const flag = (options: string[]): CapturedFix => ({ ...fix(text, 'rules', 'གྲྭར', '', { kind: 'flag', rule_id: 'CASE-15' }), options, replacement: options[0] ?? '' });
    const ai = [fix(text, 'ai', 'གྲྭར', 'གྲྭ་ལ')];
    expect(compareFixes(text, [flag(['གྲྭ་རུ', 'གྲྭ་ལ'])], ai).both_count).toBe(1);
    expect(compareFixes(text, [flag(['གྲྭ་རུ'])], ai).differ_count).toBe(1);
    // Advice only (no options): the AI changed those words, so it agrees there was an issue.
    expect(compareFixes(text, [flag([])], ai).both_count).toBe(1);
    expect(compareFixes(text, [flag(['གྲྭ་ལ'])], []).per_rule[0]).toMatchObject({ kind: 'flag', outcome: 'rules_only' });
  });

  it('counts fixes and flags apart', () => {
    const f = fix(text, 'rules', 'གི', 'གིན');
    const g: CapturedFix = { ...fix(text, 'rules', 'ཚོ', ''), kind: 'flag', options: [] };
    expect(compareFixes(text, [f, g], [])).toMatchObject({ rules_count: 2, rules_fix_count: 1, rules_flag_count: 1, rules_only_count: 2 });
  });
});

describe('compareFixes: mixed text and UTF-16 offsets', () => {
  it('an emoji and a Tibetan stack before the fixes do not move the spans (UTF-16, as JavaScript counts)', () => {
    const text = '😀 བསྒྲུབས། I ate a apple. ང་ཚོ་འགྲོ་གི་ཡོད';
    expect('😀'.length).toBe(2); // a surrogate pair: two UTF-16 code units
    const rules = [fix(text, 'rules', 'a', 'an', {}, text.indexOf('a apple')), { ...fix(text, 'rules', 'ཡོད', 'ཡོད།'), rule_id: 'PUNCT-01' }];
    const ai = [fix(text, 'ai', 'a apple', 'an apple'), fix(text, 'ai', 'ཡོད', 'ཡོད།'), fix(text, 'ai', 'ate', 'eat')];
    for (const f of [...rules, ...ai]) expect(text.slice(f.start, f.end)).toBe(f.original);
    expect(compareFixes(text, rules, ai)).toMatchObject({ both_count: 2, rules_only_count: 0, ai_only_count: 1, differ_count: 0 });
  });

  it('a fix one code unit off does not count as the same fix', () => {
    const text = 'བཀྲ་ཤིས་ teh cat';
    const ai = fix(text, 'ai', 'teh', 'the');
    const shifted: CapturedFix = { ...ai, source: 'rules', rule_id: 'harper', start: ai.start + 1, end: ai.end + 1, original: text.slice(ai.start + 1, ai.end + 1) };
    expect(compareFixes(text, [shifted], [ai]).both_count).toBe(0);
  });
});
