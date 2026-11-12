import { detectSuspiciousPatterns, sanitizeForAi } from '../../src/utils/text-sanitizer';

describe('detectSuspiciousPatterns', () => {
  it('does not flag ordinary text as repetitive', () => {
    expect(detectSuspiciousPatterns('She go to school every day with her friends.')).toEqual([]);
  });

  it('flags a long chunk repeated many times', () => {
    expect(detectSuspiciousPatterns('buy cheap now! '.repeat(8))).toContain('excessive_repetition');
  });

  it('flags null bytes', () => {
    expect(detectSuspiciousPatterns('hello\0world')).toContain('null_bytes');
  });
});

describe('sanitizeForAi', () => {
  it('strips control characters but keeps newlines and tabs', () => {
    expect(sanitizeForAi('a\x01b\tc\nd\x7f', 100)).toBe('ab\tc\nd');
  });
});
