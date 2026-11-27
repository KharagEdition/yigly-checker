/**
 * GET / POST /v1/user/dictionary: the real router, schema, repository and list operations, with
 * Firestore in memory (path → doc). No network.
 */

const store = new Map<string, Record<string, unknown>>();
const writes: string[] = [];

function mockRef(path: string): unknown {
  return {
    path,
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    set: async (v: Record<string, unknown>) => {
      writes.push(path);
      store.set(path, v);
    },
    collection: (c: string) => ({ doc: (id: string) => mockRef(`${path}/${c}/${id}`) }),
  };
}

jest.mock('../../src/config/firebase', () => ({
  firebaseAuth: {},
  firebaseMessaging: {},
  firestoreDb: {
    collection: (c: string) => ({ doc: (id: string) => mockRef(`${c}/${id}`) }),
    runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      type R = { get: () => Promise<unknown>; set: (v: unknown) => Promise<void> };
      const pending: Array<() => Promise<void>> = [];
      const out = await fn({
        get: (ref: R) => ref.get(),
        set: (ref: R, v: unknown) => void pending.push(() => ref.set(v)),
      });
      for (const p of pending) await p();
      return out;
    },
  },
}));
const mockIsBlocked = jest.fn();
jest.mock('../../src/repositories/blocklist.repository', () => ({
  blocklistRepository: { isBlocked: (...a: unknown[]) => mockIsBlocked(...a), blockUser: jest.fn() },
}));
jest.mock('../../src/services/access.service', () => ({ accessService: { invalidate: jest.fn(), getAccess: jest.fn() } }));
jest.mock('../../src/analytics/analytics.service', () => ({
  analytics: { eraseUser: jest.fn(), enabled: () => false, track: () => undefined },
}));

import express from 'express';
import request from 'supertest';
import userRouter from '../../src/modules/user/user.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { createTokenPair } from '../../src/utils/jwt';
import { DICTIONARY_LIMITS } from '../../src/utils/basic-check/dictionary';

function app() {
  const a = express();
  a.use(express.json());
  a.use('/v1/user', userRouter);
  a.use(errorMiddleware);
  return a;
}
const bearer = (uid: string) =>
  `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;
// The real per-user rate limiter (20/min) runs here, so each test gets its own uids.
let testNo = 0;
const U = (uid: string) => `${uid}-t${testNo}`;
const get = (uid: string) => request(app()).get('/v1/user/dictionary').set('Authorization', bearer(U(uid)));
const post = (uid: string, body: unknown) =>
  request(app()).post('/v1/user/dictionary').set('Authorization', bearer(U(uid))).send(body as object);
const DOC = (uid: string) => `users/${U(uid)}/settings/dictionary`;

beforeEach(() => {
  testNo += 1;
  store.clear();
  writes.length = 0;
  mockIsBlocked.mockResolvedValue(false);
});

describe('GET /v1/user/dictionary', () => {
  it('returns an empty list at version 0 when the user has none', async () => {
    const res = await get('u1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { words: [], version: 0 } });
  });

  it('needs an access token', async () => {
    expect((await request(app()).get('/v1/user/dictionary')).status).toBe(401);
    expect((await request(app()).post('/v1/user/dictionary').send({ add: ['Samye'] })).status).toBe(401);
  });

  it('refuses a suspended account', async () => {
    mockIsBlocked.mockResolvedValue(true);
    expect((await get('u1')).status).toBe(403);
    expect((await post('u1', { add: ['Samye'] })).status).toBe(403);
    expect(writes).toEqual([]);
  });
});

describe('POST /v1/user/dictionary', () => {
  it('adds and removes words, stored under users/{uid}', async () => {
    let res = await post('u1', { add: ['Samye', 'momo', 'བསམ་ཡས'] });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { words: ['Samye', 'momo', 'བསམ་ཡས'], version: 1, rejected: [] } });
    expect(store.get(DOC('u1'))).toMatchObject({ words: ['Samye', 'momo', 'བསམ་ཡས'], version: 1 });
    expect(typeof store.get(DOC('u1'))!.updatedAt).toBe('string');

    res = await post('u1', { remove: ['momo'] });
    expect(res.body.data).toEqual({ words: ['Samye', 'བསམ་ཡས'], version: 2, rejected: [] });

    res = await get('u1');
    expect(res.body.data).toEqual({ words: ['Samye', 'བསམ་ཡས'], version: 2 });
  });

  it('normalises words (trim, trailing tsheg) before storing', async () => {
    const res = await post('u1', { add: ['  Lhasa ', 'བསམ་ཡས་'] });
    expect(res.body.data.words).toEqual(['Lhasa', 'བསམ་ཡས']);
  });

  it('ignores duplicates, in the request and against the list', async () => {
    await post('u1', { add: ['Samye'] });
    const res = await post('u1', { add: ['Samye', 'Thimphu', 'Thimphu'] });
    expect(res.body.data).toEqual({ words: ['Samye', 'Thimphu'], version: 2, rejected: [] });
  });

  it('rejects invalid words with the problem and still applies the valid ones', async () => {
    const res = await post('u1', { add: ['two words', 'x'.repeat(41), 'Samye', 'Samyeབསམ', ''] });
    expect(res.status).toBe(200);
    expect(res.body.data.words).toEqual(['Samye']);
    const problems = res.body.data.rejected.map((r: { problem: string }) => r.problem);
    expect(res.body.data.rejected).toHaveLength(4);
    expect(problems).toEqual(expect.arrayContaining(['too_long']));
    expect(res.body.data.rejected[0].word).toBe('two words');
  });

  it('bumps the version only when the list changes, and writes nothing otherwise', async () => {
    await post('u1', { add: ['Samye'] });
    writes.length = 0;
    let res = await post('u1', { add: ['Samye'] });
    expect(res.body.data.version).toBe(1);
    res = await post('u1', { remove: ['not-there'] });
    expect(res.body.data.version).toBe(1);
    res = await post('u1', { add: ['bad word'] });
    expect(res.body.data).toMatchObject({ words: ['Samye'], version: 1 });
    res = await post('u1', { remove: ['Samye'], add: ['Samye'] });
    expect(res.body.data.version).toBe(1);
    expect(writes).toEqual([]);
  });

  it(`stops at ${DICTIONARY_LIMITS.maxWords} words and reports list_full`, async () => {
    const full = Array.from({ length: DICTIONARY_LIMITS.maxWords }, (_, i) => `word${i}`);
    store.set(DOC('u1'), { words: full, version: 7, updatedAt: '2026-11-27T00:00:00.000Z' });
    let res = await post('u1', { add: ['Samye'] });
    expect(res.status).toBe(200);
    expect(res.body.data.rejected).toEqual([{ word: 'Samye', problem: 'list_full' }]);
    expect(res.body.data.words).toHaveLength(DICTIONARY_LIMITS.maxWords);
    expect(res.body.data.version).toBe(7);

    // Removing one makes room in the same call.
    res = await post('u1', { remove: ['word0'], add: ['Samye'] });
    expect(res.body.data.words).toHaveLength(DICTIONARY_LIMITS.maxWords);
    expect(res.body.data.words).toContain('Samye');
    expect(res.body.data.version).toBe(8);
  });

  it.each([
    ['an unknown field', { add: ['Samye'], uid: 'u2' }],
    ['an empty body', {}],
    ['empty lists only', { add: [], remove: [] }],
    ['more than 100 adds', { add: Array.from({ length: 101 }, (_, i) => `w${i}`) }],
    ['more than 100 removes', { remove: Array.from({ length: 101 }, (_, i) => `w${i}`) }],
    ['a word over 200 characters', { add: ['a'.repeat(201)] }],
    ['a non-string word', { add: [42] }],
    ['a string instead of a list', { add: 'Samye' }],
  ])('returns 422 for %s', async (_name, body) => {
    const res = await post('u1', body);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(writes).toEqual([]);
  });

  it('accepts 100 adds and 100 removes in one call', async () => {
    const add = Array.from({ length: 100 }, (_, i) => `w${i}`);
    const res = await post('u1', { add, remove: add });
    expect(res.status).toBe(200);
    expect(res.body.data.words).toHaveLength(100);
  });

  it("keeps users apart: one user's words never reach another", async () => {
    await post('u1', { add: ['Samye'] });
    await post('u2', { add: ['Lhasa'] });
    await post('u2', { remove: ['Samye'] });
    expect((await get('u1')).body.data).toEqual({ words: ['Samye'], version: 1 });
    expect((await get('u2')).body.data).toEqual({ words: ['Lhasa'], version: 1 });
    expect([...store.keys()].sort()).toEqual([DOC('u1'), DOC('u2')]);
  });

  it('is rate limited per user', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) statuses.push((await post('u1', { add: [`w${i}`] })).status);
    expect(statuses).toContain(429);
    expect(statuses.indexOf(429)).toBeGreaterThan(0);
    // Another user still gets through.
    expect((await post('u2', { add: ['Samye'] })).status).toBe(200);
  });

  it('reads a malformed stored doc as an empty list', async () => {
    store.set(DOC('u1'), { words: 'oops', version: 'x' });
    expect((await get('u1')).body.data).toEqual({ words: [], version: 0 });
  });
});
