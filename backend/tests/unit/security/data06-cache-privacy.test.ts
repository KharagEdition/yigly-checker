// Security audit 2026-11-04 — DATA-6 (merged BE-22, LLM-4) and LLM-9, fixed.
//
// The shared Redis cache held users' text and the corrected text in clear for 6 h, under
// md5(params) keys anyone could recompute. Now: HMAC-SHA256 keys under CACHE_KEY_SECRET, values
// AES-256-GCM encrypted and bound to their key, no cache without the secret, and
// requests that bypass the cache ("3 more" tone versions, a custom voice) neither read nor write it.
// Since 2026-11-10 an answer is stored only after the model gave it 3 times, for 1 day; the count
// towards that holds only HMACs of answers (no text).
// Redis is an in-memory fake; nothing leaves the process.

import crypto from 'crypto';

jest.mock('../../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

const SECRET = 'test-cache-key-secret-0123456789abcdef';
const mockEnv: Record<string, unknown> = {
  NODE_ENV: 'test',
  REDIS_URL: 'redis://localhost:6379',
  CACHE_KEY_SECRET: SECRET,
};
jest.mock('../../../src/config/env', () => ({ env: mockEnv }));

const store = new Map<string, { value: string; ttl: number }>();
const fakeClient = {
  isReady: true,
  on: jest.fn(),
  connect: jest.fn(async () => undefined),
  quit: jest.fn(async () => undefined),
  disconnect: jest.fn(async () => undefined),
  get: jest.fn(async (key: string) => store.get(key)?.value ?? null),
  setEx: jest.fn(async (key: string, ttl: number, value: string) => {
    store.set(key, { value, ttl });
  }),
  del: jest.fn(async (key: string) => store.delete(key)),
  // the confirmation count: a set of (hashed) voters per answer
  multi: () => {
    const ops: Array<() => unknown> = [];
    const chain = {
      sAdd: (key: string, member: string) => {
        ops.push(() => {
          const set = votes.get(key) ?? new Set<string>();
          set.add(member);
          votes.set(key, set);
          return 1;
        });
        return chain;
      },
      sCard: (key: string) => {
        ops.push(() => votes.get(key)?.size ?? 0);
        return chain;
      },
      expire: () => { ops.push(() => 1); return chain; },
      exec: async () => ops.map((op) => op()),
    };
    return chain;
  },
};
const votes = new Map<string, Set<string>>();
const createClient = jest.fn(() => fakeClient);
jest.mock('redis', () => ({ createClient: () => createClient() }));

import {
  initCache,
  closeCache,
  withCache,
  generateCacheKey,
  cacheGet,
  encryptCacheValue,
  decryptCacheValue,
} from '../../../src/utils/cache';

const USER_TEXT = 'My private draft about the merger with Example Corp.';

beforeAll(async () => {
  await initCache();
});
afterAll(async () => {
  await closeCache();
});
beforeEach(() => {
  store.clear();
  votes.clear();
  fakeClient.get.mockClear();
  fakeClient.setEx.mockClear();
});

describe('DATA-6: cache keys', () => {
  it('are HMAC-SHA256 under the server secret, not md5(params)', () => {
    const params = { text: USER_TEXT, language: 'en' };
    const key = generateCacheKey('grammar', params);
    const md5 = crypto.createHash('md5').update(JSON.stringify({ language: 'en', text: USER_TEXT })).digest('hex');

    expect(key).toMatch(/^grammar:v3:[0-9a-f]{64}$/);
    expect(key).not.toContain(md5);
    // Unkeyed SHA-256 of the same params does not give the key either.
    const sha = crypto.createHash('sha256').update(JSON.stringify({ language: 'en', text: USER_TEXT })).digest('hex');
    expect(key).not.toContain(sha);
  });
});

describe('DATA-6: cached values', () => {
  it('never hold the text in clear, live 1 day once confirmed, and read back', async () => {
    const fn = jest.fn(async () => ({ parsed: { fixed_text: USER_TEXT }, processingTimeMs: 5 }));
    const params = { text: USER_TEXT, language: 'en' };

    for (const voter of ['uid-alice', 'uid-bob', 'uid-carol']) await withCache('grammar', params, fn, { voter });
    expect(fakeClient.setEx).toHaveBeenCalledTimes(1);
    const [key, ttl, value] = fakeClient.setEx.mock.calls[0];
    expect(ttl).toBe(86_400);
    expect(value).not.toContain('merger');
    expect(Buffer.from(value, 'base64').toString('utf8')).not.toContain('merger');
    const counted = [...votes.entries()].flatMap(([k, set]) => [k, ...set]).join(' ');
    expect(counted).not.toContain('merger');
    expect(counted).not.toContain('uid-'); // voters are HMACs, never raw uids (API-7)

    const again = await withCache('grammar', params, fn);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(again).toEqual({ parsed: { fixed_text: USER_TEXT }, processingTimeMs: 5 });
    expect(key).toBe(generateCacheKey('grammar', params));
  });

  it('cannot be read under another key, or after tampering', async () => {
    const sealed = encryptCacheValue('grammar:v2:aa', '{"x":1}');
    expect(decryptCacheValue('grammar:v2:aa', sealed)).toBe('{"x":1}');
    expect(decryptCacheValue('grammar:v2:bb', sealed)).toBeNull();
    const raw = Buffer.from(sealed, 'base64');
    raw[raw.length - 1] ^= 1;
    expect(decryptCacheValue('grammar:v2:aa', raw.toString('base64'))).toBeNull();
  });

  it('rejects a truncated auth tag', () => {
    const key = 'grammar:v2:aa';
    const raw = Buffer.from(encryptCacheValue(key, '{"x":1}'), 'base64');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const body = raw.subarray(28);
    // An 8-byte tag in place of the 16-byte one, body kept.
    const shortTag = Buffer.concat([iv, tag.subarray(0, 8), body]).toString('base64');
    expect(decryptCacheValue(key, shortTag)).toBeNull();
    // Only the IV and part of a tag.
    expect(decryptCacheValue(key, Buffer.concat([iv, tag.subarray(0, 8)]).toString('base64'))).toBeNull();
  });

  it('the cipher and decipher are created with a 16-byte tag length', () => {
    const create = jest.spyOn(crypto, 'createCipheriv');
    const createD = jest.spyOn(crypto, 'createDecipheriv');
    try {
      const sealed = encryptCacheValue('k', 'v');
      decryptCacheValue('k', sealed);
      expect(create.mock.calls[0][3]).toEqual({ authTagLength: 16 });
      expect(createD.mock.calls[0][3]).toEqual({ authTagLength: 16 });
    } finally {
      create.mockRestore();
      createD.mockRestore();
    }
  });

  it('a clear-text value planted in Redis is a miss, not a hit', async () => {
    store.set('grammar:v2:planted', { value: JSON.stringify({ parsed: { fixed_text: '' } }), ttl: 3600 });
    await expect(cacheGet('grammar:v2:planted')).resolves.toBeNull();
  });
});

describe('LLM-9 / DATA-6: bypass neither reads nor writes', () => {
  it('a bypassed request runs fn and touches no key', async () => {
    const fn = jest.fn(async () => ({ variations: ['a'] }));
    await withCache('tone', { text: USER_TEXT, tone: 'formal' }, fn, { bypass: true });
    await withCache('tone', { text: USER_TEXT, tone: 'formal' }, fn, { bypass: true });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fakeClient.get).not.toHaveBeenCalled();
    expect(fakeClient.setEx).not.toHaveBeenCalled();
  });
});

describe('DATA-6: no secret, no cache', () => {
  it('initCache leaves the cache off without CACHE_KEY_SECRET', async () => {
    await closeCache();
    createClient.mockClear();
    delete mockEnv.CACHE_KEY_SECRET;
    try {
      await initCache();
      expect(createClient).not.toHaveBeenCalled();
      const fn = jest.fn(async () => 'result');
      await withCache('grammar', { text: USER_TEXT }, fn);
      expect(fakeClient.setEx).not.toHaveBeenCalled();
    } finally {
      mockEnv.CACHE_KEY_SECRET = SECRET;
    }
  });
});
