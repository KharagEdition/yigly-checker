/**
 * QUICK_ENGLISH_ENABLED (owner decision 2026-12-02): the server's English rules are on by default, so
 * the iOS app and keyboard (no room for Harper on the device) can read English through
 * /v1/grammar/quick. The switch still turns them off. env.ts is read fresh for each case.
 */

function quickEnglish(value: string | undefined): boolean {
  const saved = process.env.QUICK_ENGLISH_ENABLED;
  if (value === undefined) delete process.env.QUICK_ENGLISH_ENABLED;
  else process.env.QUICK_ENGLISH_ENABLED = value;
  try {
    let on = false;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      on = (require('../../src/config/env') as typeof import('../../src/config/env')).env.QUICK_ENGLISH_ENABLED;
    });
    return on;
  } finally {
    if (saved === undefined) delete process.env.QUICK_ENGLISH_ENABLED;
    else process.env.QUICK_ENGLISH_ENABLED = saved;
  }
}

describe('QUICK_ENGLISH_ENABLED', () => {
  it('is on when not set', () => {
    expect(quickEnglish(undefined)).toBe(true);
  });

  it("'false' turns it off; 'true' keeps it on", () => {
    expect(quickEnglish('false')).toBe(false);
    expect(quickEnglish('true')).toBe(true);
  });
});
