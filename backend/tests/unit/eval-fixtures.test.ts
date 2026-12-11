/**
 * The grammar eval (`npm run eval`, tests/eval/grammar-eval.test.ts) imports
 * tests/eval/grammar-cases.json. backend/.gitignore ignores `*.json` (to keep
 * Firebase service-account keys out of git), so the fixture was never
 * committed and the eval could not run from a clean checkout. This test runs
 * in CI (tests/unit) and fails if the fixture is missing or malformed again.
 */
import fs from 'fs';
import path from 'path';

const FIXTURE = path.join(__dirname, '..', 'eval', 'grammar-cases.json');

describe('grammar eval fixture', () => {
  it('is present in the checkout', () => {
    expect(fs.existsSync(FIXTURE)).toBe(true);
  });

  it('has labelled English and Tibetan cases with unique ids', () => {
    const data = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')) as {
      cases: Array<{ id: string; language: string; input: string; corrected: string; expected: unknown[] }>;
    };
    expect(Array.isArray(data.cases)).toBe(true);
    const ids = data.cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(data.cases.some((c) => c.language === 'en')).toBe(true);
    expect(data.cases.some((c) => c.language === 'bo')).toBe(true);
    for (const c of data.cases) {
      expect(typeof c.input).toBe('string');
      expect(typeof c.corrected).toBe('string');
      expect(Array.isArray(c.expected)).toBe(true);
    }
  });
});
