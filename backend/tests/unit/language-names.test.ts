import { languageName } from '../../src/utils/language-names';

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
