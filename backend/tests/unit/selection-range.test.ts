/**
 * Selection assist: growing a selected range to whole words and keeping only the fixes inside it.
 * Pure functions; the cases in shared/selection-fixtures are the contract clients test against too.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  applyInsideSelection,
  insideSelection,
  isValidSelection,
  keepInsideSelection,
  snapSelection,
} from '../../src/utils/selection-range';

const FIXTURES = path.resolve(__dirname, '../../../shared/selection-fixtures');
const load = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(FIXTURES, file), 'utf8')) as T;

interface Range { start: number; end: number }
interface SnapCase { name: string; input: { text: string; selection: Range }; expected: Range }
interface FixtureCorrection { start_index: number; end_index: number; original: string; replacement: string }
interface FilterCase {
  name: string;
  input: { text: string; selection: Range; corrections: FixtureCorrection[] };
  expected: { kept: number[]; selection: Range & { original: string; corrected: string }; corrected: string };
}

describe('shared/selection-fixtures/snap.json', () => {
  const cases = load<SnapCase[]>('snap.json');

  it('has cases', () => expect(cases.length).toBeGreaterThan(15));

  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(isValidSelection(c.input.text, c.input.selection)).toBe(true);
    const used = snapSelection(c.input.text, c.input.selection);
    expect({ start: used.start, end: used.end }).toEqual(c.expected);
    // The range only grows, and growing it again changes nothing.
    expect(used.start).toBeLessThanOrEqual(c.input.selection.start);
    expect(used.end).toBeGreaterThanOrEqual(c.input.selection.end);
    const again = snapSelection(c.input.text, used);
    expect({ start: again.start, end: again.end }).toEqual(c.expected);
  });
});

describe('shared/selection-fixtures/filter.json', () => {
  const cases = load<FilterCase[]>('filter.json');

  it('has cases', () => expect(cases.length).toBeGreaterThan(10));

  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const { text, selection, corrections } = c.input;
    // The fixture itself is sound: every correction's `original` is the text at its offsets.
    for (const fix of corrections) expect(text.slice(fix.start_index, fix.end_index)).toBe(fix.original);

    const used = snapSelection(text, selection);
    const kept = keepInsideSelection(used, corrections);
    expect(kept.map((k) => corrections.indexOf(k))).toEqual(c.expected.kept);

    const selected = applyInsideSelection(text, used, kept);
    expect({ start: used.start, end: used.end, original: text.slice(used.start, used.end), corrected: selected }).toEqual(
      c.expected.selection,
    );
    expect(text.slice(0, used.start) + selected + text.slice(used.end)).toBe(c.expected.corrected);
  });
});

describe('isValidSelection()', () => {
  const text = 'hello world';

  it.each([
    [{ start: 0, end: 5 }],
    [{ start: 0, end: 11 }],
    [{ start: 10, end: 11 }],
  ])('accepts %j', (selection) => expect(isValidSelection(text, selection)).toBe(true));

  it.each([
    ['empty range', { start: 3, end: 3 }],
    ['reversed range', { start: 5, end: 2 }],
    ['negative start', { start: -1, end: 4 }],
    ['end past the text', { start: 0, end: 12 }],
    ['fractions', { start: 0.5, end: 4 }],
    ['fraction end', { start: 0, end: 4.2 }],
    ['NaN', { start: NaN, end: 4 }],
    ['Infinity', { start: 0, end: Infinity }],
    ['number strings', { start: '0', end: '4' }],
    ['missing end', { start: 0 }],
    ['null', null],
    ['an array', [0, 4]],
    ['a string', '0-4'],
    ['undefined', undefined],
  ])('refuses %s', (_name, selection) => expect(isValidSelection(text, selection)).toBe(false));
});

describe('insideSelection()', () => {
  // "one two three": the range is "two " (4..8), its words are 4..7.
  const used = snapSelection('one two three', { start: 4, end: 8 });

  it('keeps the inner edges for insertions', () => {
    expect(used).toEqual({ start: 4, end: 8, innerStart: 4, innerEnd: 7 });
  });

  it.each([
    ['inside', 4, 7, true],
    ['the whole range', 4, 8, true],
    ['one unit of it', 5, 6, true],
    ['before, touching the start', 0, 4, false],
    ['after, touching the end', 8, 13, false],
    ['crossing the start', 3, 5, false],
    ['crossing the end', 6, 9, false],
    ['covering the range and more', 0, 13, false],
    ['far outside', 0, 3, false],
  ])('a replacement %s → %s', (_name, start, end, expected) => {
    expect(insideSelection(used, start, end)).toBe(expected);
  });

  it.each([
    ['before the first selected word', 4, true],
    ['inside', 5, true],
    ['after the last selected word', 7, true],
    ['after the trailing space (the next word)', 8, false],
    ['before the range', 3, false],
    ['after the range', 9, false],
  ])('an insertion %s → %s', (_name, at, expected) => {
    expect(insideSelection(used, at, at)).toBe(expected);
  });
});

describe('keepInsideSelection()', () => {
  const text = 'aa bb cc dd';
  const used = snapSelection(text, { start: 3, end: 8 });
  const fix = (start_index: number, end_index: number, replacement = 'X') => ({ start_index, end_index, replacement });

  it('returns the kept fixes in text order', () => {
    const second = fix(6, 8);
    const first = fix(3, 5);
    expect(keepInsideSelection(used, [second, first])).toEqual([first, second]);
  });

  it('drops a fix that overlaps an earlier kept one, so the rest can be applied together', () => {
    const a = fix(3, 6, 'B');
    const b = fix(5, 8, 'C');
    const kept = keepInsideSelection(used, [a, b]);
    expect(kept).toEqual([a]);
    expect(applyInsideSelection(text, used, kept)).toBe('Bcc');
  });

  it('keeps an insertion that starts where the fix before it ends', () => {
    const word = fix(6, 8, 'CC');
    const stop = fix(8, 8, '.');
    const kept = keepInsideSelection(used, [word, stop]);
    expect(kept).toEqual([word, stop]);
    expect(applyInsideSelection(text, used, kept)).toBe('bb CC.');
  });

  it('keeps nothing when no fix is inside', () => {
    expect(keepInsideSelection(used, [fix(0, 2), fix(9, 11)])).toEqual([]);
    expect(applyInsideSelection(text, used, [])).toBe('bb cc');
  });
});
