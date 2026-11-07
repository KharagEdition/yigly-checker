// Security audit 2026-11-04 — BE-10 and BE-19 regressions.
// BE-10: /v1/user/stats uses aggregation queries (no document bodies), the list leaves out
//        richContent and is bounded, and a user can keep at most MAX_DOCUMENTS_PER_USER documents.
// BE-19: a document id that is not a plain id (an encoded '/', '..') is a 400 and never reaches Firestore.

const calls: string[] = [];
const mockDocGet = jest.fn();
const mockSet = jest.fn();
let docCount = 0;
let listDocs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
const mockSelect = jest.fn();
const mockAggregate = jest.fn();

function documentsRef() {
  const q = {
    select: (...fields: string[]) => (mockSelect(...fields), q),
    orderBy: () => q,
    limit: (n: number) => (calls.push(`limit:${n}`), q),
    get: async () => {
      calls.push('list.get');
      return { docs: listDocs };
    },
    count: () => ({ get: async () => ({ data: () => ({ count: docCount }) }) }),
    aggregate: (spec: unknown) => {
      mockAggregate(spec);
      return { get: async () => ({ data: () => ({ documentCount: 2, totalWords: 30, totalCorrections: 4 }) }) };
    },
    doc: (id?: string) => {
      calls.push(`doc:${id ?? '(new)'}`);
      return { id: id ?? 'new-id', get: mockDocGet, set: mockSet, update: jest.fn(), delete: jest.fn() };
    },
  };
  return q;
}

jest.mock('../../../src/config/firebase', () => ({
  firebaseAuth: {},
  firebaseMessaging: {},
  firestoreDb: { collection: () => ({ doc: () => ({ collection: () => documentsRef() }) }) },
}));
jest.mock('../../../src/repositories/blocklist.repository', () => ({ blocklistRepository: { isBlocked: async () => false } }));
jest.mock('../../../src/analytics/analytics.service', () => ({ analytics: { enabled: () => false, track: () => undefined } }));

import express from 'express';
import request from 'supertest';
import documentRouter from '../../../src/modules/document/document.router';
import userRouter from '../../../src/modules/user/user.router';
import { errorMiddleware } from '../../../src/middleware/error.middleware';
import { createTokenPair } from '../../../src/utils/jwt';
import { MAX_DOCUMENTS_PER_USER, wordCountOf } from '../../../src/repositories/document.repository';

function app() {
  const a = express();
  a.use(express.json());
  a.use('/v1/documents', documentRouter);
  a.use('/v1/user', userRouter);
  a.use(errorMiddleware);
  return a;
}
const auth = `Bearer ${createTokenPair({ uid: 'u1', email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;

beforeEach(() => {
  jest.clearAllMocks();
  calls.length = 0;
  docCount = 0;
  listDocs = [];
  mockDocGet.mockResolvedValue({ exists: true, id: 'abc', data: () => ({ title: 'A' }) });
});

describe('BE-10: stats and list do not load every document body', () => {
  it('stats come from one aggregation query', async () => {
    const res = await request(app()).get('/v1/user/stats').set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(res.body.data.stats).toEqual({ documentCount: 2, totalWords: 30, totalCorrections: 4 });
    expect(mockAggregate).toHaveBeenCalledTimes(1);
    expect(calls).not.toContain('list.get');
  });

  it('the list selects fields without richContent and is bounded', async () => {
    listDocs = [{ id: 'd1', data: () => ({ title: 'A', content: 'x' }) }];
    const res = await request(app()).get('/v1/documents').set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(res.body.data.documents).toEqual([{ id: 'd1', title: 'A', content: 'x' }]);
    expect(mockSelect.mock.calls[0]).not.toContain('richContent');
    expect(calls).toContain(`limit:${MAX_DOCUMENTS_PER_USER}`);
  });

  it(`refuses a new document past ${MAX_DOCUMENTS_PER_USER}`, async () => {
    docCount = MAX_DOCUMENTS_PER_USER;
    const res = await request(app()).post('/v1/documents').set('Authorization', auth).send({ title: 'A', content: 'x' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DOCUMENT_LIMIT');
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('stores a word count on create so stats can sum it', async () => {
    docCount = 3;
    const res = await request(app()).post('/v1/documents').set('Authorization', auth).send({ title: 'A', content: ' one two  three ' });
    expect(res.status).toBe(201);
    expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ wordCount: 3 }));
    expect(wordCountOf('   ')).toBe(0);
  });
});

describe('BE-19: document id validation', () => {
  it.each(['a%2Fb', 'a%2Fb%2Fc', 'a.b', '__name__', 'x'.repeat(129), 'bad%20id'])('rejects %s with 400', async (id) => {
    const res = await request(app()).get(`/v1/documents/${id}`).set('Authorization', auth);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ID');
    expect(calls.filter((c) => c.startsWith('doc:'))).toEqual([]);
  });

  it.each([
    ['patch', (r: request.SuperTest<request.Test>) => r.patch('/v1/documents/a%2Fb').send({ title: 'x' })],
    ['delete', (r: request.SuperTest<request.Test>) => r.delete('/v1/documents/a%2Fb')],
    ['corrections', (r: request.SuperTest<request.Test>) => r.post('/v1/documents/a%2Fb/corrections').send({ count: 1 })],
  ])('rejects a bad id on %s too', async (_name, send) => {
    const res = await send(request(app()) as unknown as request.SuperTest<request.Test>).set('Authorization', auth);
    expect(res.status).toBe(400);
    expect(calls.filter((c) => c.startsWith('doc:'))).toEqual([]);
  });

  it('accepts a Firestore-style id', async () => {
    const res = await request(app()).get('/v1/documents/Ab3_x-9ZqWm1').set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(calls).toContain('doc:Ab3_x-9ZqWm1');
  });
});
