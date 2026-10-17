/**
 * Regression: an unreachable REDIS_URL must not hang AI requests.
 * (Before the fix, the client retried forever and every cache GET sat in the
 * offline queue, so each AI call waited until the HTTP client gave up.)
 */

jest.mock('../../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    // A non-routable address: the connection attempt never completes.
    REDIS_URL: 'redis://10.255.255.1:6379',
  },
}));

import { initCache, closeCache, withCache, isCacheAvailable } from '../../src/utils/cache';

describe('cache with an unreachable Redis', () => {
  afterAll(async () => {
    await closeCache();
  });

  it('gives up at startup within the connect timeout and disables the cache', async () => {
    const start = Date.now();
    await initCache();
    expect(Date.now() - start).toBeLessThan(8_000);
    expect(isCacheAvailable()).toBe(false);
  }, 15_000);

  it('runs the wrapped call immediately instead of waiting on Redis', async () => {
    const fn = jest.fn().mockResolvedValue({ ok: true });
    const start = Date.now();
    await expect(withCache('grammar', { text: 'hello' }, fn)).resolves.toEqual({ ok: true });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(Date.now() - start).toBeLessThan(500);
  });
});
