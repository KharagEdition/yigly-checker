/**
 * Tibetan corrections: which WORD was wrong, where it is, what kind of mistake it was and why.
 * Everything here is deterministic (no model is called).
 */

import fs from 'node:fs';
import path from 'node:path';
import { computeCorrections } from '../../src/utils/grammar-diff';
import { analyzeTibetan } from '../../src/utils/tibetan/classify';
import { finalClass } from '../../src/utils/tibetan/syllables';
import { detectParticleErrors } from '../../src/utils/tibetan/particles';

const bo = (original: string, fixed: string) => computeCorrections(original, fixed, 'bo');

const DELIMITERS = new Set(['་', '།', ' ', '\n']);
/** An edit starts where a syllable starts and ends where one ends (or is a pure insertion at such a place). */
function onBoundary(text: string, start: number, end: number): boolean {
  const startOk = start === 0 || DELIMITERS.has(text[start - 1]) || (end > start && DELIMITERS.has(text[start]));
  const endOk = end === text.length || DELIMITERS.has(text[end]) || (end > start && DELIMITERS.has(text[end - 1]));
  return startOk && endOk;
}

describe('finalClass()', () => {
  it.each([
    ['ཡིག', 'ག'],
    ['ཁང', 'ང'],
    ['མཛོད', 'ད'],
    ['དགོན', 'ན'],
    ['ཚོགས', 'ས'],
    ['ཡུལ', 'ལ'],
    ['གར', 'ར'],
    ['ཁོ', 'V'],
    ['ང', 'V'], // its only consonant is the root
    ['སྒྲ', 'V'],
    ['དགའ', 'འ'],
  ])('%s ends in %s', (syllable, expected) => {
    expect(finalClass(syllable)).toBe(expected);
  });
});

describe('word-level corrections', () => {
  it('reports the wrong word, not a fragment of it', () => {
    const [c] = bo('དཔེ་མཛོད་གི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད།', 'དཔེ་མཛོད་ཀྱི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད།');
    expect(c.original).toBe('གི');
    expect(c.replacement).toBe('ཀྱི');
    expect(c.error_type).toBe('grammar');
    expect(c.explanation).toBe('After a final ད the genitive particle is ཀྱི, not གི.');
  });

  it('a particle joined to an open syllable is one correction (ཁོ་ཀྱི → ཁོའི)', () => {
    const corrections = bo('ང་ཁོ་ཀྱི་ཡི་གེ་ཀློག་ཚར་བ་ཡིན།', 'ངས་ཁོའི་ཡི་གེ་ཀློག་ཚར་བ་ཡིན།');
    expect(corrections.map((c) => [c.original, c.replacement])).toEqual([
      ['ང', 'ངས'],
      ['ཁོ་ཀྱི', 'ཁོའི'],
    ]);
    expect(corrections[1].explanation).toBe('After a syllable ending in a vowel (or འ) the genitive is འི joined to the syllable (ཁོའི), not a separate ཀྱི.');
  });

  it('a missing tsheg names the glued word', () => {
    const [c] = bo('ཁྱེད་རངསྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།', 'ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།');
    expect(c.original).toBe('རངསྐུ');
    expect(c.replacement).toBe('རང་སྐུ');
    expect(c.error_type).toBe('punctuation');
  });

  it('a missing shad is attached to the last word of the sentence', () => {
    const [c] = bo('ཁོང་སློབ་གྲྭར་འགྲོ་གི་རེད', 'ཁོང་སློབ་གྲྭར་འགྲོ་གི་རེད།');
    expect([c.original, c.replacement]).toEqual(['རེད', 'རེད།']);
    expect(c.explanation).toBe('The sentence must end with a shad (།).');
  });

  it('a tsheg before the shad is a shad error, not a tsheg error', () => {
    const [c] = bo('ཁོ་ཚོ་ཞིང་ཁར་ཕྱིན་ཡོད་།', 'ཁོ་ཚོ་ཞིང་ཁར་ཕྱིན་ཡོད།');
    expect(c.error_type).toBe('punctuation');
    expect(c.explanation).toMatch(/No tsheg is written before the shad/);
  });

  it('a plain word replaced by its honorific is an honorific correction, with its particle folded in', () => {
    const corrections = bo('རྒན་ལགས་ད་ལྟ་ཉལ་གྱི་ཡོད་རེད།', 'རྒན་ལགས་ད་ལྟ་གཟིམས་ཀྱི་ཡོད་རེད།');
    expect(corrections).toHaveLength(1);
    expect(corrections[0].error_type).toBe('honorific');
    expect(corrections[0].original).toBe('ཉལ་གྱི');
  });

  it('a missing ergative on a consonant-final name is recognised', () => {
    const [c] = bo('བསོད་ནམས་ན་ནིང་ཁྱིམ་དུ་སླེབས་སོང་།', 'བསོད་ནམས་ཀྱིས་ན་ནིང་ཁྱིམ་དུ་སླེབས་སོང་།');
    expect(c.error_type).toBe('grammar');
    expect(c.explanation).toMatch(/ergative/);
  });

  it('returns nothing for identical text', () => {
    expect(bo('བཀྲ་ཤིས་བདེ་ལེགས།', 'བཀྲ་ཤིས་བདེ་ལེགས།')).toEqual([]);
  });

  it('every correction slices back to the original text and starts and ends on a syllable boundary', () => {
    const original = 'ང་ཚོ་ཀྱིས་ལོ་གསར་ལ་གསོལ་ཚིགས་བཤམས་པ་ཡིན་ཁོ་ཚོ་ཞིང་ཁར་ཕྱིན་ཡོད་།';
    const fixed = 'ང་ཚོས་ལོ་གསར་ལ་གསོལ་ཚིགས་བཤམས་པ་ཡིན། ཁོ་ཚོ་ཞིང་ཁར་ཕྱིན་ཡོད།';
    const corrections = bo(original, fixed);
    expect(corrections.length).toBeGreaterThan(0);
    for (const c of corrections) {
      expect(original.slice(c.start_index, c.end_index)).toBe(c.original);
      expect(onBoundary(original, c.start_index, c.end_index)).toBe(true);
    }
  });
});

describe('particle rules never fire on correct writing', () => {
  it.each([
    'ཁོང་ཡི་གེ་ཀློག་གི་ཡོད།', // ཡི་གེ = letter; གི་ཡོད = imperfective
    'ང་ལྷ་སར་འགྲོ་གི་ཡོད།',
    'དེ་ཤིན་ཏུ་ལེགས་པོ་རེད།', // ཤིན་ཏུ = very
    'ཁོ་ཚོ་ཞིང་ཁར་ཕྱིན་པ་རེད།', // ཞིང་ཁ = field
    'ལྗོན་ཤིང་ཆེན་པོ་ཞིག་འདུག',
    'ང་དང་ཁོ་ཚོ་ལྷ་སར་འགྲོ་ཡི་ཡིན།',
  ])('%s', (text) => {
    expect(detectParticleErrors(text)).toEqual([]);
  });
});

// ── Regression guard against the reviewed benchmark data ──────────────────────────────────────
const CORPUS = path.join(__dirname, '../../../benchmark/data/grammar/bo.jsonl');
const maybe = fs.existsSync(CORPUS) ? describe : describe.skip;

maybe('reviewed grammar data (the model gives the perfect fix; the engine must describe it)', () => {
  interface GoldError { subtype: string; wrong: string; right: string }
  interface GoldCase { id: string; input: string; expected: string; errors: GoldError[] }
  const cases: GoldCase[] = fs.readFileSync(CORPUS, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as GoldCase).filter((c) => c.errors.length > 0);

  it('never cuts a word in half and keeps spans exact', () => {
    let bad = 0;
    for (const c of cases) {
      for (const e of analyzeTibetan(c.input, c.expected)) {
        const { start, end, original } = e.edit;
        if (c.input.slice(start, end) !== original || !onBoundary(c.input, start, end)) bad++;
      }
    }
    expect(bad).toBe(0);
  });

  it('names the right kind of mistake for at least 93% of them', () => {
    let gold = 0;
    let predicted = 0;
    let agree = 0;
    for (const c of cases) {
      const g: Record<string, number> = {};
      const p: Record<string, number> = {};
      c.errors.forEach((e) => (g[e.subtype] = (g[e.subtype] ?? 0) + 1));
      analyzeTibetan(c.input, c.expected).forEach((e) => (p[e.subtype] = (p[e.subtype] ?? 0) + 1));
      gold += c.errors.length;
      predicted += Object.values(p).reduce((a, b) => a + b, 0);
      for (const k of new Set([...Object.keys(g), ...Object.keys(p)])) agree += Math.min(g[k] ?? 0, p[k] ?? 0);
    }
    expect(agree / predicted).toBeGreaterThanOrEqual(0.93);
    expect(agree / gold).toBeGreaterThanOrEqual(0.93);
  });
});
