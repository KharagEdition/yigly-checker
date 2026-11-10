/**
 * The AI cache reuses an answer only after the model gave the same answer CONFIRMATIONS_NEEDED (3) times,
 * keeps it 1 day, and caches only grammar and translation (a rewrite must come out fresh).
 * Redis is replaced by an in-memory fake with the commands the cache uses.
 */

const store = new Map<string, string>();
const hashes = new Map<string, Map<string, number>>();
const ttls = new Map<string, number>();
const fakeClient = {
  isReady: true,
  on: jest.fn(),
  connect: jest.fn(async () => undefined),
  quit: jest.fn(async () => undefined),
  disconnect: jest.fn(async () => undefined),
  get: jest.fn(async (k: string) => store.get(k) ?? null),
  setEx: jest.fn(async (k: string, ttl: number, v: string) => { store.set(k, v); ttls.set(k, ttl); }),
  del: jest.fn(async (k: string) => { store.delete(k); hashes.delete(k); }),
  multi: () => {
    const ops: Array<() => unknown> = [];
    const chain = {
      hIncrBy: (k: string, f: string, by: number) => {
        ops.push(() => {
          const h = hashes.get(k) ?? new Map<string, number>();
          h.set(f, (h.get(f) ?? 0) + by);
          hashes.set(k, h);
          return h.get(f);
        });
        return chain;
      },
      expire: (k: string, ttl: number) => { ops.push(() => { ttls.set(k, ttl); return 1; }); return chain; },
      exec: async () => ops.map((op) => op()),
    };
    return chain;
  },
};
jest.mock('redis', () => ({ createClient: () => fakeClient }));
jest.mock('../../src/config/env', () => ({
  env: { NODE_ENV: 'test', REDIS_URL: 'redis://fake:6379', CACHE_KEY_SECRET: 'test-cache-secret-at-least-32-characters' },
}));

import { initCache, withCache, CONFIRMATIONS_NEEDED, CONFIRMED_TTL_SECONDS, cacheVersion } from '../../src/utils/cache';

beforeAll(async () => {
  await initCache();
});
beforeEach(() => {
  store.clear();
  hashes.clear();
  ttls.clear();
});

const answer = (text: string, ms = 5) => ({ parsed: { fixed_text: text }, processingTimeMs: ms });

describe('confirmed-only AI cache', () => {
  it('needs 3 answers', () => {
    expect(CONFIRMATIONS_NEEDED).toBe(3);
    expect(CONFIRMED_TTL_SECONDS).toBe(86_400);
  });

  it('calls the model until it gave the same answer 3 times, then reuses it for 1 day', async () => {
    const fn = jest.fn();
    // timings differ each time; answerOf compares only the text
    fn.mockResolvedValueOnce(answer('A', 1)).mockResolvedValueOnce(answer('A', 2)).mockResolvedValueOnce(answer('A', 3));
    const opts = { answerOf: (r: ReturnType<typeof answer>) => r.parsed };
    for (let i = 0; i < 3; i++) await withCache('grammar', { text: 'x' }, fn, opts);
    expect(fn).toHaveBeenCalledTimes(3);

    const hit = jest.fn();
    const again = jest.fn();
    await expect(withCache('grammar', { text: 'x' }, again, { ...opts, onHit: hit })).resolves.toEqual(answer('A', 3));
    expect(again).not.toHaveBeenCalled();
    expect(hit).toHaveBeenCalledTimes(1);
    expect([...ttls.values()]).toContain(86_400);
  });

  it('does not reuse an answer the model gave only twice', async () => {
    const fn = jest.fn()
      .mockResolvedValueOnce(answer('A'))
      .mockResolvedValueOnce(answer('B'))
      .mockResolvedValueOnce(answer('A'))
      .mockResolvedValueOnce(answer('B'));
    const opts = { answerOf: (r: ReturnType<typeof answer>) => r.parsed };
    for (let i = 0; i < 4; i++) await withCache('grammar', { text: 'y' }, fn, opts);
    const next = jest.fn().mockResolvedValue(answer('C'));
    await expect(withCache('grammar', { text: 'y' }, next, opts)).resolves.toEqual(answer('C'));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('stores no text in the count', async () => {
    const fn = jest.fn().mockResolvedValue(answer('secret words'));
    await withCache('grammar', { text: 'z' }, fn);
    const fields = [...hashes.values()].flatMap((h) => [...h.keys()]);
    expect(fields.join(' ')).not.toContain('secret');
    expect(store.size).toBe(0); // not confirmed yet: nothing stored
  });

  it('never caches a rewrite (tone, humanize)', async () => {
    for (const service of ['tone', 'humanize']) {
      const fn = jest.fn().mockResolvedValue(answer('same'));
      for (let i = 0; i < 4; i++) await withCache(service, { text: 'w' }, fn);
      expect(fn).toHaveBeenCalledTimes(4);
    }
    expect(store.size).toBe(0);
    expect(hashes.size).toBe(0);
  });

  it('keeps answers under a different prompt or model apart', () => {
    expect(cacheVersion('prompt one', 'model-a')).not.toBe(cacheVersion('prompt two', 'model-a'));
    expect(cacheVersion('prompt one', 'model-a')).not.toBe(cacheVersion('prompt one', 'model-b'));
    expect(cacheVersion('prompt one', 'model-a')).toBe(cacheVersion('prompt one', 'model-a'));
  });
});
