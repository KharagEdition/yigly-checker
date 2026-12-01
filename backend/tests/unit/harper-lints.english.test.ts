/**
 * looksEnglish: a typo-heavy English line is told from other text in Latin letters by Harper's
 * suggestions (owner report: no underline at all on a line of misspellings). The spans and
 * suggestions here are the real Harper's (checked with the real one in
 * Extension/tests/unit/bg/basic-spelling.test.ts).
 */

import { looksEnglish, type LintLike } from '../../src/utils/basic-check/harper-lints';

const lints = (text: string, unknown: Record<string, string[]>): LintLike[] =>
  Object.entries(unknown).map(([word, options]) => ({
    lint_kind: () => 'Spelling',
    span: () => ({ start: text.indexOf(word), end: text.indexOf(word) + word.length }),
    message: () => '',
    suggestions: () => options.map((o) => ({ kind: () => 0, get_replacement_text: () => o })),
  }));

describe('looksEnglish with half or more of the words unknown', () => {
  it('is English when most of them are a slip in an English word', () => {
    const text = 'so whcih speeling chekcing appd';
    expect(looksEnglish(text, lints(text, { whcih: ['which'], speeling: ['speeding', 'spelling'], chekcing: ['checking'], appd: ['app'] }))).toBe(true);
  });

  it.each<[string, Record<string, string[]>]>([
    // Short words one letter from some English one, and names, are not typos.
    ['aap kaise naam kya', { kaise: ['kaiser', 'raise'], naam: ['naan'], kya: ['ya'] }],
    ['kerang debo yinpe', { kerang: ['Berang'], debo: ['deb'], yinpe: ['yipe'] }],
    // A final vowel added to an English word: another language.
    ['problema importante urgente', { problema: ['problem'], importante: ['important'], urgente: ['urgent'] }],
    // A split into two words is not a slip.
    ['shis meinst', { shis: ['sh is'], meinst: ['me inst'] }],
  ])('is not English: %s', (text, unknown) => {
    expect(looksEnglish(`${text} la`, lints(`${text} la`, unknown))).toBe(false);
  });
});
