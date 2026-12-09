import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isKnownLanguage, languageName } from '../../src/utils/language-names';

describe('languageName', () => {
  it.each([
    ['bo', 'Tibetan'],
    ['bod', 'Tibetan'],
    ['tibetan', 'Tibetan'],
    ['Tibetan', 'Tibetan'],
    ['en', 'English'],
    ['english', 'English'],
    ['zh-TW', 'Chinese (Traditional)'],
  ])('maps %p to %p', (input, expected) => {
    expect(languageName(input)).toBe(expected);
  });

  it('title-cases values it does not know', () => {
    expect(languageName('swahili')).toBe('Swahili');
    expect(languageName('Chinese (Traditional)')).toBe('Chinese (Traditional)');
  });
});

// The translation pickers (website, extension, desktop, Android) offer the languages in
// shared/languages/languages.json: the server must accept every one of them, under the same name.
describe('shared translation languages', () => {
  const shared = JSON.parse(readFileSync(path.join(__dirname, '../../../shared/languages/languages.json'), 'utf8')) as {
    suggested: string[];
    languages: { code: string; name: string; nativeName: string; rtl?: boolean }[];
  };

  it('lists 95 languages with distinct codes and native names', () => {
    expect(shared.languages).toHaveLength(95);
    expect(new Set(shared.languages.map((l) => l.code)).size).toBe(95);
    for (const l of shared.languages) {
      expect(l.code).toBe(l.name.toLowerCase());
      expect(l.nativeName.trim()).not.toBe('');
    }
  });

  it('is accepted by the server, and the server names every language as the list does', () => {
    for (const l of shared.languages) {
      expect(isKnownLanguage(l.code)).toBe(true);
      expect(languageName(l.code)).toBe(l.name);
    }
  });

  it('suggests only languages on the list', () => {
    const codes = new Set(shared.languages.map((l) => l.code));
    expect(shared.suggested.length).toBeGreaterThan(0);
    for (const c of shared.suggested) expect(codes.has(c)).toBe(true);
  });
});
