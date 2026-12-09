/**
 * The AI cache reuses an answer only after the model gave the same answer CONFIRMATIONS_NEEDED (3) times,
 * keeps it 1 day, and caches only grammar and translation (a rewrite must come out fresh).
 * Redis is replaced by an in-memory fake with the commands the cache uses.
 */

const store = new Map<string, string>();
const sets = new Map<string, Set<string>>();
const ttls = new Map<string, number>();
const fakeClient = {
  isReady: true,
  on: jest.fn(),
  connect: jest.fn(async () => undefined),
  quit: jest.fn(async () => undefined),
  disconnect: jest.fn(async () => undefined),
  get: jest.fn(async (k: string) => store.get(k) ?? null),
  setEx: jest.fn(async (k: string, ttl: number, v: string) => { store.set(k, v); ttls.set(k, ttl); }),
  del: jest.fn(async (k: string) => { store.delete(k); sets.delete(k); }),
  multi: () => {
    const ops: Array<() => unknown> = [];
    const chain = {
      sAdd: (k: string, m: string) => {
        ops.push(() => {
          const set = sets.get(k) ?? new Set<string>();
          const added = set.has(m) ? 0 : 1;
          set.add(m);
          sets.set(k, set);
          return added;
        });
        return chain;
      },
      sCard: (k: string) => {
        ops.push(() => sets.get(k)?.size ?? 0);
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
  sets.clear();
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
    for (const voter of ['u1', 'u2', 'u3']) await withCache('grammar', { text: 'x' }, fn, { ...opts, voter });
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
    for (const voter of ['u1', 'u2', 'u3', 'u4']) await withCache('grammar', { text: 'y' }, fn, { ...opts, voter });
    const next = jest.fn().mockResolvedValue(answer('C'));
    await expect(withCache('grammar', { text: 'y' }, next, opts)).resolves.toEqual(answer('C'));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('stores no text in the count', async () => {
    const fn = jest.fn().mockResolvedValue(answer('secret words'));
    await withCache('grammar', { text: 'z' }, fn, { voter: 'uid-123' });
    const counted = [...sets.entries()].flatMap(([k, set]) => [k, ...set]).join(' ');
    expect(counted).not.toContain('secret');
    expect(counted).not.toContain('uid-123'); // voters are stored as HMACs (API-7)
    expect(store.size).toBe(0); // not confirmed yet: nothing stored
  });

  it('never caches a rewrite (tone, humanize)', async () => {
    for (const service of ['tone', 'humanize']) {
      const fn = jest.fn().mockResolvedValue(answer('same'));
      for (const voter of ['u1', 'u2', 'u3', 'u4']) await withCache(service, { text: 'w' }, fn, { voter });
      expect(fn).toHaveBeenCalledTimes(4);
    }
    expect(store.size).toBe(0);
    expect(sets.size).toBe(0);
  });

  // Audit 2026-11-17, API-7: one user could confirm an answer alone by sending the same text 3 times,
  // and so decide what every other user is shown for that text.
  it('one user asking 3 times does not confirm an answer (one vote per user per answer)', async () => {
    const fn = jest.fn().mockResolvedValue(answer('A'));
    const opts = { answerOf: (r: ReturnType<typeof answer>) => r.parsed };
    for (let i = 0; i < 5; i++) await withCache('grammar', { text: 'solo' }, fn, { ...opts, voter: 'same-user' });
    expect(fn).toHaveBeenCalledTimes(5);
    expect(store.size).toBe(0);
    // Two more users make three different voters: now it is confirmed.
    for (const voter of ['other-1', 'other-2']) await withCache('grammar', { text: 'solo' }, fn, { ...opts, voter });
    expect(store.size).toBe(1);
  });

  it('requests without a user (free try) read confirmed answers but never vote', async () => {
    const fn = jest.fn().mockResolvedValue(answer('A'));
    for (let i = 0; i < 4; i++) await withCache('grammar', { text: 'anon' }, fn);
    expect(sets.size).toBe(0);
    expect(store.size).toBe(0);
    for (const voter of ['u1', 'u2', 'u3']) await withCache('grammar', { text: 'anon' }, fn, { voter });
    const again = jest.fn();
    await withCache('grammar', { text: 'anon' }, again);
    expect(again).not.toHaveBeenCalled();
  });

  it('keeps answers under a different prompt or model apart', () => {
    expect(cacheVersion('prompt one', 'model-a')).not.toBe(cacheVersion('prompt two', 'model-a'));
    expect(cacheVersion('prompt one', 'model-a')).not.toBe(cacheVersion('prompt one', 'model-b'));
    expect(cacheVersion('prompt one', 'model-a')).toBe(cacheVersion('prompt one', 'model-a'));
  });
});
