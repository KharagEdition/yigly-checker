import { detectGibberish } from '../../src/utils/gibberish-detector';

describe('detectGibberish', () => {
  it.each([
    'ab',
    'aaaaaa',
    'qwerty',
    '12345 !!!',
    'asdkjh qwpoei zxmnbv',
    'zxmnbv',
    'hmmmm bcdfgh',
  ])('flags %p', (text) => {
    expect(detectGibberish(text)).toBe(true);
  });

  it.each([
    'She go to school every day.',
    'The strengths of this approach are clear.',
    'Eight months later, the rhythms returned.',
    'I watched the match at lunch.',
    'NASA and the FBI said so.',
    'བཀྲ་ཤིས་བདེ་ལེགས།',
    'Hello བཀྲ་ཤིས་བདེ་ལེགས། world',
    'Their worst fears were realised.',
  ])('accepts %p', (text) => {
    expect(detectGibberish(text)).toBe(false);
  });
});
