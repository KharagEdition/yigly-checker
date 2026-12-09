/**
 * GET / POST /v1/user/dictionary: the real router, schema, repository and list operations, with
 * Firestore in memory (tests/helpers/memory-firestore.ts). No network. The repository's sharding,
 * migration and concurrency are in dictionary.repository.test.ts.
 */

jest.mock('../../src/config/firebase', () => require('../helpers/memory-firestore').firebaseModule());
const mockIsBlocked = jest.fn();
jest.mock('../../src/repositories/blocklist.repository', () => ({
  blocklistRepository: { isBlocked: (...a: unknown[]) => mockIsBlocked(...a), blockUser: jest.fn() },
}));
const mockGetAccess = jest.fn();
jest.mock('../../src/services/access.service', () => ({
  accessService: { invalidate: jest.fn(), getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));
jest.mock('../../src/analytics/analytics.service', () => ({
  analytics: { eraseUser: jest.fn(), enabled: () => false, track: () => undefined },
}));

import express from 'express';
import request from 'supertest';
import userRouter from '../../src/modules/user/user.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { createTokenPair } from '../../src/utils/jwt';
import { dictionaryRepository } from '../../src/repositories/dictionary.repository';
import { memoryFirestore } from '../helpers/memory-firestore';

const writes = memoryFirestore.writes;
type PlanName = 'free' | 'starter' | 'premium';
let plan: PlanName = 'premium';
const LIMIT: Record<PlanName, number> = { free: 100, starter: 5_000, premium: 50_000 };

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
const get = (uid: string, query = '') => request(app()).get(`/v1/user/dictionary${query}`).set('Authorization', bearer(U(uid)));
const post = (uid: string, body: unknown) =>
  request(app()).post('/v1/user/dictionary').set('Authorization', bearer(U(uid))).send(body as object);
const DOC = (uid: string) => `users/${U(uid)}/settings/dictionary`;

/** Fills a user's list straight through the repository (the route's rate limit would stop a test). */
async function fill(uid: string, words: string[]) {
  for (let i = 0; i < words.length; i += 100) {
    await dictionaryRepository.update(U(uid), { add: words.slice(i, i + 100) }, { limit: LIMIT.premium });
  }
}

const full = (words: string[], version: number, extra: Record<string, unknown> = {}) => ({
  full: true,
  words,
  version,
  count: words.length,
  limit: LIMIT[plan],
  ...extra,
});

beforeEach(() => {
  testNo += 1;
  memoryFirestore.clear();
  mockIsBlocked.mockResolvedValue(false);
  plan = 'premium';
  mockGetAccess.mockImplementation(async () => ({ plan }));
});

describe('GET /v1/user/dictionary', () => {
  it('returns an empty list at version 0 when the user has none, with the plan limit', async () => {
    const res = await get('u1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: full([], 0) });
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

  it.each([
    ['free', 100],
    ['starter', 5_000],
    ['premium', 50_000],
  ] as const)('says the limit of the %s plan: %d', async (p, n) => {
    plan = p;
    expect((await get('u1')).body.data.limit).toBe(n);
    expect((await post('u1', { add: ['Samye'] })).body.data.limit).toBe(n);
  });

  it('with since, sends only what changed since that version', async () => {
    await post('u1', { add: ['Samye', 'momo'] }); // v1
    await post('u1', { add: ['Lhasa'], remove: ['momo'] }); // v2
    let res = await get('u1', '?since=1');
    expect(res.body.data).toEqual({ full: false, version: 2, count: 2, limit: LIMIT.premium, changes: { add: ['Lhasa'], remove: ['momo'] } });
    res = await get('u1', '?since=2');
    expect(res.body.data).toEqual({ full: false, version: 2, count: 2, limit: LIMIT.premium, changes: { add: [], remove: [] } });
    // A version the server does not know (newer than the list): the whole list.
    res = await get('u1', '?since=9');
    expect(res.body.data).toEqual(full(['Samye', 'Lhasa'], 2));
  });

  it('is rate limited per user (a whole 50,000-word list is up to 11 document reads)', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) statuses.push((await get('u1')).status);
    expect(statuses).toContain(429);
    expect(statuses[0]).toBe(200);
  });

  it.each(['-1', '1.5', 'abc', '1e3'])('returns 422 for since=%s', async (since) => {
    expect((await get('u1', `?since=${since}`)).status).toBe(422);
  });
});

describe('POST /v1/user/dictionary', () => {
  it('adds and removes words, stored under users/{uid}', async () => {
    let res = await post('u1', { add: ['Samye', 'momo', 'བསམ་ཡས'] });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: full(['Samye', 'momo', 'བསམ་ཡས'], 1, { rejected: [] }) });
    expect(memoryFirestore.data(DOC('u1'))).toMatchObject({ format: 2, version: 1, count: 3, shards: 1 });
    expect(memoryFirestore.data(`${DOC('u1')}/shards/0`)).toEqual({ words: ['Samye', 'momo', 'བསམ་ཡས'] });
    expect(typeof memoryFirestore.data(DOC('u1'))!.updatedAt).toBe('string');

    res = await post('u1', { remove: ['momo'] });
    expect(res.body.data).toEqual(full(['Samye', 'བསམ་ཡས'], 2, { rejected: [] }));

    res = await get('u1');
    expect(res.body.data).toEqual(full(['Samye', 'བསམ་ཡས'], 2));
  });

  it('with since, answers with the changes only', async () => {
    await post('u1', { add: ['Samye'] }); // v1
    const res = await post('u1', { add: ['momo', 'two words'], since: 1 });
    expect(res.body.data).toEqual({
      full: false,
      version: 2,
      count: 2,
      limit: LIMIT.premium,
      changes: { add: ['momo'], remove: [] },
      rejected: [{ word: 'two words', problem: 'has_space' }],
    });
  });

  it('normalises words (trim, trailing tsheg) before storing', async () => {
    const res = await post('u1', { add: ['  Lhasa ', 'བསམ་ཡས་'] });
    expect(res.body.data.words).toEqual(['Lhasa', 'བསམ་ཡས']);
  });

  it('ignores duplicates, in the request and against the list', async () => {
    await post('u1', { add: ['Samye'] });
    const res = await post('u1', { add: ['Samye', 'Thimphu', 'Thimphu'] });
    expect(res.body.data).toEqual(full(['Samye', 'Thimphu'], 2, { rejected: [] }));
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

  it.each([
    ['free', 100],
    ['starter', 5_000],
    ['premium', 50_000],
  ] as const)('on %s, stops at %d words and reports list_full', async (p, n) => {
    plan = p;
    const words = Array.from({ length: n }, (_, i) => `word${i.toString(36)}`);
    await fill('u1', words);
    let res = await post('u1', { add: ['Samye'], since: n / 100 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ count: n, limit: n, rejected: [{ word: 'Samye', problem: 'list_full' }] });

    // Removing one makes room in the same call.
    res = await post('u1', { remove: [words[0]], add: ['Samye'], since: n / 100 });
    expect(res.body.data).toMatchObject({ count: n, rejected: [], changes: { add: ['Samye'], remove: [words[0]] } });
  }, 60_000);

  it('a downgrade keeps every word, and refuses adds until the list is under the new limit', async () => {
    const words = Array.from({ length: 120 }, (_, i) => `word${i}`);
    await fill('u1', words); // on Starter
    plan = 'free'; // 100
    let res = await get('u1');
    expect(res.body.data).toMatchObject({ count: 120, limit: 100 });
    expect(res.body.data.words).toEqual(words);

    res = await post('u1', { add: ['Samye'] });
    expect(res.body.data.rejected).toEqual([{ word: 'Samye', problem: 'list_full' }]);
    expect(res.body.data.count).toBe(120);

    // Removing 10 leaves 110: still full, and the removal is kept.
    res = await post('u1', { remove: words.slice(0, 10), add: ['Samye'] });
    expect(res.body.data.rejected).toEqual([{ word: 'Samye', problem: 'list_full' }]);
    expect(res.body.data.count).toBe(110);

    // Under 100: adds work again, up to the limit.
    res = await post('u1', { remove: words.slice(10, 21), add: ['Samye', 'Lhasa'] });
    expect(res.body.data.count).toBe(100);
    expect(res.body.data.words).toContain('Samye');
    expect(res.body.data.rejected).toEqual([{ word: 'Lhasa', problem: 'list_full' }]);
  });

  it.each([
    ['an unknown field', { add: ['Samye'], uid: 'u2' }],
    ['an empty body', {}],
    ['empty lists only', { add: [], remove: [] }],
    ['since alone', { since: 1 }],
    ['a negative since', { add: ['Samye'], since: -1 }],
    ['a fractional since', { add: ['Samye'], since: 1.5 }],
    ['a string since', { add: ['Samye'], since: '1' }],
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
    expect((await get('u1')).body.data).toEqual(full(['Samye'], 1));
    expect((await get('u2')).body.data).toEqual(full(['Lhasa'], 1));
    const paths = [...memoryFirestore.docs.keys()];
    expect(paths.every((k) => k.startsWith(`users/${U('u1')}/`) || k.startsWith(`users/${U('u2')}/`))).toBe(true);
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
    memoryFirestore.put(DOC('u1'), { words: 'oops', version: 'x' });
    expect((await get('u1')).body.data).toEqual(full([], 0));
  });
});
