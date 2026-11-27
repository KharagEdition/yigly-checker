/**
 * The personal dictionary's matcher (backend/src/utils/basic-check/dictionary.ts). The cases in
 * shared/rule-fixtures/dictionary.json are the contract every client and port is tested against too.
 */
import fs from 'fs';
import path from 'path';
import {
  answerOffer,
  applyListOps,
  DICTIONARY_LIMITS,
  emptyDismissals,
  filterAnswer,
  findWords,
  noteDismissal,
  shouldOffer,
  validateWord,
  wordFromSpan,
  wordsInText,
  type DismissalState,
} from '../../src/utils/basic-check/dictionary';

type Edit = { start_index?: number; end_index?: number; replacement?: string; group_id?: string; options?: string[] };
interface Fixtures {
  validate: { input: string; ok: boolean; word?: string; script?: string; problem?: string }[];
  wordFromSpan: { span: string; word: string | null }[];
  find: { name: string; text: string; words: string[]; matches: [number, number, string][] }[];
  filter: { name: string; text: string; words: string[]; corrections: Edit[]; keepCorrections: number[]; possibleIssues?: Edit[]; keepPossible?: number[] }[];
  listOps: { name: string; words: string[]; add: string[]; remove: string[]; max: number; result: string[]; rejected: [string, string][] }[];
  dismissals: { name: string; steps: [string, string, string, number][]; offer: Record<string, boolean> }[];
}

const FIXTURES: Fixtures = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../shared/rule-fixtures/dictionary.json'), 'utf8'));

describe('shared/rule-fixtures/dictionary.json', () => {
  it.each(FIXTURES.validate.map((c) => [JSON.stringify(c.input), c] as const))('validate %s', (_, c) => {
    const got = validateWord(c.input);
    expect(got).toEqual(c.ok ? { ok: true, word: c.word, script: c.script } : { ok: false, problem: c.problem });
  });

  it.each(FIXTURES.wordFromSpan.map((c) => [c.span, c] as const))('wordFromSpan %s', (_, c) => {
    expect(wordFromSpan(c.span)).toBe(c.word);
  });

  it.each(FIXTURES.find.map((c) => [c.name, c] as const))('find: %s', (_, c) => {
    expect(findWords(c.text, c.words).map((m) => [m.start, m.end, m.word])).toEqual(c.matches);
  });

  it.each(FIXTURES.filter.map((c) => [c.name, c] as const))('filter: %s', (_, c) => {
    const answer = { corrections: c.corrections, possibleIssues: c.possibleIssues, other: 'kept' };
    const out = filterAnswer(c.text, answer, c.words);
    expect(out.corrections).toEqual(c.keepCorrections.map((i) => c.corrections[i]));
    if (c.possibleIssues) expect(out.possibleIssues).toEqual(c.keepPossible!.map((i) => c.possibleIssues![i]));
    expect(out.other).toBe('kept');
  });

  it.each(FIXTURES.listOps.map((c) => [c.name, c] as const))('list: %s', (_, c) => {
    const out = applyListOps(c.words, { add: c.add, remove: c.remove }, c.max);
    expect(out.words).toEqual(c.result);
    expect(out.rejected.map((r) => [r.word, r.problem])).toEqual(c.rejected);
  });

  it.each(FIXTURES.dismissals.map((c) => [c.name, c] as const))('dismissals: %s', (_, c) => {
    let state: DismissalState = emptyDismissals();
    for (const [op, word, textKey, now] of c.steps) {
      state = op === 'dismiss' ? noteDismissal(state, word, textKey, now) : answerOffer(state, word, op as 'add' | 'not_now' | 'never', now);
    }
    for (const [word, expected] of Object.entries(c.offer)) expect(shouldOffer(state, word)).toBe(expected);
  });
});

describe('dictionary', () => {
  it('returns the same answer object when no word is in the text', () => {
    const answer = { corrections: [{ start_index: 0, end_index: 3, replacement: 'The' }] };
    expect(filterAnswer('teh cat', answer, ['Samye'])).toBe(answer);
  });

  it('wordsInText sends each word in the text once, in order, up to the cap', () => {
    const text = 'momo and Samye, then momo, Lhasa and Tenzin.';
    expect(wordsInText(text, ['Tenzin', 'Samye', 'momo', 'Shigatse', 'Lhasa'])).toEqual(['momo', 'Samye', 'Lhasa', 'Tenzin']);
    expect(wordsInText(text, ['Tenzin', 'Samye', 'momo', 'Lhasa'], 2)).toEqual(['momo', 'Samye']);
  });

  it('a list of 1,000 words is searched quickly in a long text', () => {
    const words = Array.from({ length: DICTIONARY_LIMITS.maxWords }, (_, i) => `Wordx${i.toString(36)}`);
    const text = 'Samye is far and the road is long. '.repeat(140); // about 5,000 characters
    const t0 = Date.now();
    expect(findWords(text, [...words, 'Samye'])).toHaveLength(140);
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it('a regex character in an entry is matched literally', () => {
    expect(findWords('Ph.D and PhxD', ['Ph.D']).map((m) => m.start)).toEqual([0]);
  });

  it('keeps at most 300 tracked words and 300 "never" words', () => {
    let state = emptyDismissals();
    for (let i = 0; i < 350; i++) state = noteDismissal(state, `word${i.toString(36)}x`, 't', i);
    expect(state.entries).toHaveLength(300);
    expect(state.entries.some((e) => e.word === 'word0x')).toBe(false); // the oldest went first
    for (let i = 0; i < 350; i++) state = answerOffer(state, `name${i.toString(36)}x`, 'never', 400 + i);
    expect(state.never).toHaveLength(300);
  });
});
