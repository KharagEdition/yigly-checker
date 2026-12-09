/**
 * Unit tests for the server-side grammar diff (utils/grammar-diff.ts).
 *
 * These have no external dependencies — pure functions over strings.
 */

import { computeCorrections } from '../../src/utils/grammar-diff';

describe('computeCorrections — invariants', () => {
  it('returns no corrections when text is unchanged', () => {
    expect(computeCorrections('Hello world.', 'Hello world.', 'en')).toEqual([]);
  });

  it('every correction slices back to its original substring (English)', () => {
    const original = 'i has a apple and two banana';
    const fixed = 'I have an apple and two bananas';
    const corrections = computeCorrections(original, fixed, 'en');
    expect(corrections.length).toBeGreaterThan(0);
    for (const c of corrections) {
      expect(original.slice(c.start_index, c.end_index)).toBe(c.original);
      expect(c.confidence).toBeGreaterThan(0);
      expect(c.confidence).toBeLessThanOrEqual(1);
    }
  });

  it('every correction slices back to its original substring (Tibetan)', () => {
    const original = 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།';
    const fixed = 'ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།';
    const corrections = computeCorrections(original, fixed, 'bo');
    expect(corrections.length).toBeGreaterThan(0);
    for (const c of corrections) {
      expect(original.slice(c.start_index, c.end_index)).toBe(c.original);
    }
  });
});

describe('computeCorrections — English classification', () => {
  it('detects a single-word misspelling as spelling', () => {
    const corrections = computeCorrections('helllo world', 'hello world', 'en');
    expect(corrections).toHaveLength(1);
    expect(corrections[0]).toMatchObject({
      original: 'helllo',
      replacement: 'hello',
      error_type: 'spelling',
      start_index: 0,
      end_index: 6,
    });
  });

  it('detects a missing word as grammar (insertion)', () => {
    // "where are you go" → "where are you going"  (replace go→going)
    const corrections = computeCorrections('where are you go', 'where are you going', 'en');
    expect(corrections).toHaveLength(1);
    expect(corrections[0].original).toBe('go');
    expect(corrections[0].replacement).toBe('going');
  });

  it('detects added punctuation as punctuation', () => {
    const corrections = computeCorrections('Hello world', 'Hello world.', 'en');
    expect(corrections).toHaveLength(1);
    expect(corrections[0].error_type).toBe('punctuation');
    expect(corrections[0].replacement).toContain('.');
  });

  it('detects capitalization as grammar', () => {
    const corrections = computeCorrections('hello world.', 'Hello world.', 'en');
    expect(corrections).toHaveLength(1);
    expect(corrections[0].error_type).toBe('grammar');
    expect(corrections[0].original).toBe('hello');
    expect(corrections[0].replacement).toBe('Hello');
  });

  it('produces one correction per independent change', () => {
    const corrections = computeCorrections('i hav a cat', 'I have a cat', 'en');
    // "i" → "I" and "hav" → "have"
    expect(corrections).toHaveLength(2);
    expect(corrections.map((c) => c.original)).toEqual(['i', 'hav']);
  });
});

describe('computeCorrections — Tibetan classification', () => {
  it('classifies a missing tsheg as punctuation', () => {
    // Only difference is an inserted tsheg (་) between two syllables.
    const original = 'བཀྲ་ཤིས་བདེ་ལེགས';
    const fixed = 'བཀྲ་ཤིས་བདེ་ལེགས་';
    const corrections = computeCorrections(original, fixed, 'bo');
    expect(corrections.length).toBeGreaterThanOrEqual(1);
    expect(corrections.some((c) => c.error_type === 'punctuation')).toBe(true);
  });
});

/** `original` with every correction applied, back to front (what "Accept all" does). */
function applyAll(original: string, corrections: { start_index: number; end_index: number; replacement: string }[]): string {
  return [...corrections]
    .sort((x, y) => y.start_index - x.start_index)
    .reduce((t, c) => t.slice(0, c.start_index) + c.replacement + t.slice(c.end_index), original);
}

describe('computeCorrections — reworded phrases are one correction', () => {
  // A real report (Yigly Desktop in Slack): the reworded phrases came back as pieces that are only
  // right together, so accepting some of them garbled the message.
  const original =
    'This was made by zeeshan, bassically if user asked i need exhibition in Tokoy for cars and if it exist then it shows hit or thin, if missing it shows miss and if any error shows errror.';
  const fixed =
    'This was made by Zeeshan. Basically, if a user asks, "I need an exhibition in Tokyo for cars," and if it exists, it shows "hit." If it\'s missing, it shows "miss." If there\'s any error, it shows "error."';
  const corrections = computeCorrections(original, fixed, 'en');

  it('keeps a reworded phrase together', () => {
    const pairs = corrections.map((c) => [c.original, c.replacement]);
    expect(pairs).toContainEqual(['zeeshan, bassically ', 'Zeeshan. Basically, ']);
    expect(pairs).toContainEqual([' or thin, if ', '." If it\'s ']);
    // The pieces the old diff produced, each wrong on its own.
    expect(pairs).not.toContainEqual(['bassically if', 'if']);
    expect(pairs.map(([o]) => o)).not.toContain('or');
  });

  it('still adds up to the corrected text, with valid spans', () => {
    for (const c of corrections) expect(original.slice(c.start_index, c.end_index)).toBe(c.original);
    expect(applyAll(original, corrections)).toBe(fixed);
  });

  it('keeps separate single-word fixes apart', () => {
    const c = computeCorrections('I has a apple', 'I have an apple', 'en');
    expect(c.map((x) => [x.original, x.replacement])).toEqual([
      ['has', 'have'],
      ['a', 'an'],
    ]);
  });
});
