// Security audit 2026-11-04, BE-20: a token-quota middleware and a "legacy" user-quota middleware sat
// in the tree, never mounted, so the code read as if token limits were enforced when only the word
// quota was. They were removed. This keeps it that way: the word quota is the one quota, and every
// AI router mounts it.

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

const src = join(__dirname, '../../../src');

describe('BE-20: one enforced quota', () => {
  it('the dead token-quota and user-quota middleware are gone', () => {
    expect(existsSync(join(src, 'middleware/token-quota.middleware.ts'))).toBe(false);
    expect(existsSync(join(src, 'middleware/user-quota.middleware.ts'))).toBe(false);
  });

  it.each(['grammar', 'tone', 'translation', 'humanize', 'content'])('the %s router mounts wordQuota', (name) => {
    const router = readFileSync(join(src, `modules/${name}/${name}.router.ts`), 'utf8');
    expect(router).toMatch(/wordQuota\('/);
  });
});
