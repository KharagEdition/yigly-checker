// Security audit 2026-11-04, BE-6: the word-quota check (getCounts) and the charge (add, after the
// response) were separate, so N parallel requests at `limit - 1` all passed. Regression test for the
// fix: the real wordUsageRepository.reserve checks and charges inside one Firestore transaction, and
// the middleware only uses reserve. The audit's proof test asserted all five passed; this asserts
// only one does.
//
// Firestore is faked: runTransaction runs one transaction at a time (as Firestore's locking does
// for one document) and set() applies FieldValue.increment.

const mockGetAccess = jest.fn();
jest.mock('../../../src/services/access.service', () => ({
  accessService: { getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));

jest.mock('firebase-admin', () => ({
  firestore: { FieldValue: { increment: (n: number) => ({ __increment: n }), delete: () => ({ __delete: true }) } },
}));

type Doc = Record<string, unknown>;
const mockDocs = new Map<string, Doc>();

function mockApply(target: Doc, fields: Doc): void {
  for (const [k, v] of Object.entries(fields)) {
    if (v && typeof v === 'object' && '__delete' in v) {
      delete target[k];
    } else if (v && typeof v === 'object' && '__increment' in v) {
      target[k] = ((target[k] as number) ?? 0) + (v as { __increment: number }).__increment;
    } else if (v && typeof v === 'object') {
      target[k] = target[k] ?? {};
      mockApply(target[k] as Doc, v as Doc);
    } else {
      target[k] = v;
    }
  }
}

jest.mock('../../../src/config/firebase', () => {
  const ref = (id: string) => ({
    id,
    get: async () => ({ data: () => structuredClone(mockDocs.get(id)) }),
    set: async (fields: Doc) => {
      const doc = mockDocs.get(id) ?? {};
      mockApply(doc, fields);
      mockDocs.set(id, doc);
    },
  });
  let queue: Promise<unknown> = Promise.resolve();
  return {
    firebaseAuth: {},
    firebaseMessaging: {},
    firestoreDb: {
      collection: () => ({ doc: ref }),
      runTransaction: <T>(fn: (tx: unknown) => Promise<T>) => {
        const run = queue.then(async () => {
          const writes: Array<() => void> = [];
          const tx = {
            get: async (r: { id: string }) => {
              await new Promise((resolve) => setImmediate(resolve)); // let other requests interleave
              return { data: () => structuredClone(mockDocs.get(r.id)) };
            },
            set: (r: { id: string }, fields: Doc) =>
              writes.push(() => {
                const doc = mockDocs.get(r.id) ?? {};
                mockApply(doc, fields);
                mockDocs.set(r.id, doc);
              }),
          };
          const result = await fn(tx);
          writes.forEach((w) => w()); // commit
          return result;
        });
        queue = run.catch(() => undefined);
        return run;
      },
    },
  };
});

import { EventEmitter } from 'events';
import type { Request, Response } from 'express';
import { DEFAULT_WORD_LIMITS, periodKey } from '../../../src/domain/plans';
import { wordQuota } from '../../../src/middleware/word-quota.middleware';
import { wordUsageRepository } from '../../../src/repositories/word-usage.repository';
import { hourKey } from '../../../src/domain/fair-use';

type FakeRes = Response & { writableFinished: boolean };

function run(body: Record<string, unknown>, task: Parameters<typeof wordQuota>[0] = 'grammar') {
  const next = jest.fn();
  const res = Object.assign(new EventEmitter(), { statusCode: 200, writableFinished: false }) as unknown as FakeRes;
  const req = { user: { uid: 'u1' }, body, id: 'r1' } as unknown as Request;
  return wordQuota(task)(req, res, next).then(() => ({ next, res }));
}

const now = new Date();
const day = periodKey('day', now);
const month = periodKey('month', now);
const limit = DEFAULT_WORD_LIMITS.free.words as number;
const flush = () => new Promise((r) => setImmediate(r));

function usedToday(): number {
  return ((mockDocs.get('u1')?.days as Doc | undefined)?.[day] as number) ?? 0;
}

beforeEach(() => {
  mockDocs.clear();
  mockGetAccess.mockReset().mockResolvedValue({ plan: 'free', words: DEFAULT_WORD_LIMITS.free });
});

describe('BE-6: check and charge are atomic', () => {
  it('5 concurrent requests at today = limit - 1: one passes, four get 429', async () => {
    mockDocs.set('u1', { days: { [day]: limit - 1 }, months: { [month]: limit - 1 } });

    const results = await Promise.all(
      Array.from({ length: 5 }, () => run({ text: 'one two three four five six seven eight nine ten' })),
    );

    const passed = results.filter(({ next }) => next.mock.calls[0].length === 0);
    const refused = results.filter(({ next }) => next.mock.calls[0][0]?.code === 'WORD_LIMIT_REACHED');
    expect(passed).toHaveLength(1);
    expect(refused).toHaveLength(4);
    // The one that passed was charged before it ran (the last request may go over the limit).
    expect(usedToday()).toBe(limit - 1 + 10);
  });

  it('two concurrent requests for the last Free extras words: one passes, one gets 429', async () => {
    const extras = DEFAULT_WORD_LIMITS.free.extrasWords as number;
    mockDocs.set('u1', { extrasDays: { [day]: extras - 1 }, days: { [day]: extras - 1 } });

    const [a, b] = await Promise.all([run({ text: 'hello there' }, 'tone'), run({ text: 'hello there' }, 'tone')]);

    const outcomes = [a, b].map(({ next }) => (next.mock.calls[0].length === 0 ? 'pass' : next.mock.calls[0][0].code));
    expect(outcomes.sort()).toEqual(['WORD_LIMIT_REACHED', 'pass']);
  });

  it('refunds a failed request, so its words are free again', async () => {
    const { next, res } = await run({ text: 'one two three' });
    expect(next).toHaveBeenCalledWith();
    expect(usedToday()).toBe(3);

    res.statusCode = 502;
    res.emit('finish');
    res.writableFinished = true;
    res.emit('close');
    await flush();

    expect(usedToday()).toBe(0);
  });

  it('keeps the charge when the client disconnects first (BE-3)', async () => {
    const { res } = await run({ text: 'one two three' });
    res.emit('close');
    await flush();
    expect(usedToday()).toBe(3);
  });
});

describe('fair use: check and charge are atomic too', () => {
  it('5 concurrent Premium Rewrite requests just under the 5-hour cap: one runs on the AI, four are paused', async () => {
    mockGetAccess.mockResolvedValue({ plan: 'premium', words: DEFAULT_WORD_LIMITS.premium });
    const cap = DEFAULT_WORD_LIMITS.premium.fairUse!.aiWordsPerWindow;
    mockDocs.set('u1', { hours: { [hourKey(new Date())]: cap - 1 } });

    const results = await Promise.all(Array.from({ length: 5 }, () => run({ text: 'one two three' }, 'tone')));

    const passed = results.filter(({ next }) => next.mock.calls[0].length === 0);
    const paused = results.filter(({ next }) => next.mock.calls[0][0]?.details?.scope === 'fair-use');
    expect(passed).toHaveLength(1);
    expect(paused).toHaveLength(4);
  });
});

describe('wordUsageRepository.reserve', () => {
  it('charges nothing when refused', async () => {
    const r = await wordUsageRepository.reserve('u1', 5, false, () => 'no', now);
    expect(r).toEqual({ refused: 'no' });
    expect(mockDocs.get('u1')).toBeUndefined();
  });

  it('counts words in the hour bucket and deletes buckets older than 24 hours in the same write', async () => {
    const old = hourKey(new Date(now.getTime() - 25 * 3_600_000));
    const recent = hourKey(new Date(now.getTime() - 2 * 3_600_000));
    mockDocs.set('u1', { hours: { [old]: 900, [recent]: 40 } });
    const r = await wordUsageRepository.reserve('u1', 5, false, () => null, now);
    if (!('reservation' in r)) throw new Error('expected a reservation');
    expect(r.reservation.hour).toBe(hourKey(now));
    expect(mockDocs.get('u1')?.hours).toEqual({ [recent]: 40, [hourKey(now)]: 5 });

    await wordUsageRepository.release(r.reservation, new Date(now.getTime() + 3_600_000));
    expect((mockDocs.get('u1')?.hours as Doc)[hourKey(now)]).toBe(0);
  });

  it('release takes back the words in the periods they were reserved in', async () => {
    const r = await wordUsageRepository.reserve('u1', 5, true, () => null, now);
    if (!('reservation' in r)) throw new Error('expected a reservation');
    expect(mockDocs.get('u1')).toMatchObject({ days: { [day]: 5 }, extrasMonths: { [month]: 5 } });

    await wordUsageRepository.release(r.reservation, new Date(now.getTime() + 2 * 86_400_000));
    expect(mockDocs.get('u1')).toMatchObject({
      days: { [day]: 0 },
      months: { [month]: 0 },
      extrasDays: { [day]: 0 },
      extrasMonths: { [month]: 0 },
    });
  });
});
