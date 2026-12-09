import { choiceSpots, parseChoices, applyChoices, choiceUserMessage, choiceHint, MAX_CHOICES } from '../../src/utils/tibetan/ai-choice';
import type { RuleFinding } from '../../src/utils/tibetan/rules/types';

const flag = (start: number, end: number, options: string[], ruleId = 'T'): RuleFinding => ({ ruleId, action: 'flag', start, end, replacement: options[0] ?? '', options, type: 'grammar', subtype: 't', explanation: 'why' });

describe('choiceSpots()', () => {
  const text = 'ab cd ef gh';
  it('keeps only options that differ from the words, at most 3', () => {
    const [s] = choiceSpots(text, [flag(3, 5, ['cd', 'x', 'y', 'z', 'w'])]);
    expect(s.original).toBe('cd');
    expect(s.options).toEqual(['x', 'y', 'z']);
  });
  it('drops a flag with nothing new to offer, an empty span, or one overlapping an earlier spot', () => {
    expect(choiceSpots(text, [flag(3, 5, ['cd'])])).toEqual([]);
    expect(choiceSpots(text, [flag(3, 3, ['x'])])).toEqual([]);
    expect(choiceSpots(text, [flag(0, 5, ['x']), flag(3, 8, ['y'])]).map((s) => s.original)).toEqual(['ab cd']);
  });
  it('asks about at most MAX_CHOICES spots', () => {
    const many = Array.from({ length: 12 }, (_, i) => flag(i, i + 1, ['Q']));
    expect(choiceSpots('abcdefghijkl', many)).toHaveLength(MAX_CHOICES);
  });
});

describe('parseChoices()', () => {
  it('reads one number per spot, out-of-range or missing as 0', () => {
    expect(parseChoices('```json\n{"choices": [1, 0, 7, "2"]}\n```', 5)).toEqual([1, 0, 0, 2, 0]);
  });
  it('returns null for an answer that is not the JSON asked for', () => {
    expect(parseChoices('first one', 1)).toBeNull();
    expect(parseChoices('{"fixed_text": "x"}', 1)).toBeNull();
    expect(parseChoices('{"choices": [1', 1)).toBeNull();
  });
});

describe('applyChoices()', () => {
  const text = 'ab cd ef';
  const spots = choiceSpots(text, [flag(0, 2, ['AB', 'Ab']), flag(6, 8, ['EFG'])]);
  it('puts in only an offered option, from the end so offsets stay right', () => {
    const r = applyChoices(text, spots, [2, 1]);
    expect(r.text).toBe('Ab cd EFG');
    expect(r.applied).toHaveLength(2);
    expect(r.kept).toEqual([]);
  });
  it('keeps the words for 0 and for a choice past the option list', () => {
    const r = applyChoices(text, spots, [0, 3]);
    expect(r.text).toBe(text);
    expect(r.kept).toHaveLength(2);
  });
});

describe('prompts', () => {
  it('number the spots and show each in context', () => {
    const text = 'ཁོ་ཚོས་སློབ་གྲྭར་འགྲོ་གི་ཡོད།';
    const spots = choiceSpots(text, [flag(0, 6, ['ཁོ་ཚོ'])]);
    expect(choiceUserMessage(text, spots)).toContain('1. "ཁོ་ཚོས" in "…[ཁོ་ཚོས]');
    expect(choiceUserMessage(text, spots)).toContain('0 = keep, 1 = ཁོ་ཚོ');
    expect(choiceHint(spots)).toContain('"ཁོ་ཚོས" → ཁོ་ཚོ');
    expect(choiceHint([])).toBe('');
  });
});
