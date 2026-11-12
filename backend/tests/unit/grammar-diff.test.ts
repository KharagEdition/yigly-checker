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
