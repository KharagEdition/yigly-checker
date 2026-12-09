/**
 * The new plans' per-language counters in user_word_usage (enDays/enMonths, boDays/boMonths): written
 * only when a split is given (NEW_PLANS_ENABLED on), refunded with the words. Fake Firestore.
 */
const mockSet = jest.fn();
const mockTxSet = jest.fn();
let mockDoc: Record<string, unknown> | undefined;

jest.mock('firebase-admin', () => ({
  firestore: { FieldValue: { increment: (n: number) => ({ inc: n }), delete: () => 'DELETE' } },
}));
jest.mock('../../src/config/firebase', () => {
  const ref = { set: (...a: unknown[]) => mockSet(...a), get: async () => ({ data: () => mockDoc }) };
  return {
    firestoreDb: {
      collection: () => ({ doc: () => ref }),
      runTransaction: async (fn: (tx: unknown) => unknown) =>
        fn({ get: async () => ({ data: () => mockDoc }), set: (...a: unknown[]) => mockTxSet(...a) }),
    },
  };
});

import { wordUsageRepository } from '../../src/repositories/word-usage.repository';

const NOW = new Date('2026-12-09T10:20:00.000Z');

beforeEach(() => {
  mockSet.mockReset();
  mockTxSet.mockReset();
  mockDoc = undefined;
});

it('reads the language counters for today and this month, zero when absent', async () => {
  expect((await wordUsageRepository.getCounts('u', NOW)).lang).toEqual({ enToday: 0, enMonth: 0, boToday: 0, boMonth: 0 });
  mockDoc = { enDays: { '2026-12-09': 5 }, enMonths: { '2026-12': 50 }, boDays: { '2026-12-09': 2, '2026-12-08': 9 }, boMonths: { '2026-12': 20 } };
  expect((await wordUsageRepository.getCounts('u', NOW)).lang).toEqual({ enToday: 5, enMonth: 50, boToday: 2, boMonth: 20 });
});

it('without a split writes exactly what it wrote before', async () => {
  await wordUsageRepository.reserve('u', 5, false, () => null, NOW);
  const fields = mockTxSet.mock.calls[0][1];
  expect(Object.keys(fields).sort()).toEqual(['days', 'hours', 'months', 'updatedAt']);
});

it('with a split also counts English words and Tibetan syllables, and release takes both back', async () => {
  const r = await wordUsageRepository.reserve('u', 5, false, () => null, NOW, { en: 2, bo: 1 });
  const fields = mockTxSet.mock.calls[0][1];
  expect(fields.enDays).toEqual({ '2026-12-09': { inc: 2 } });
  expect(fields.enMonths).toEqual({ '2026-12': { inc: 2 } });
  expect(fields.boDays).toEqual({ '2026-12-09': { inc: 1 } });
  expect(fields.boMonths).toEqual({ '2026-12': { inc: 1 } });
  if (!('reservation' in r)) throw new Error('refused');
  expect(r.reservation.split).toEqual({ en: 2, bo: 1 });

  await wordUsageRepository.release(r.reservation, NOW);
  const back = mockSet.mock.calls[0][0];
  expect(back.days).toEqual({ '2026-12-09': { inc: -5 } });
  expect(back.enDays).toEqual({ '2026-12-09': { inc: -2 } });
  expect(back.boMonths).toEqual({ '2026-12': { inc: -1 } });
});

it('a split with no Tibetan writes no Tibetan counters', async () => {
  await wordUsageRepository.add('u', 3, NOW, true, { en: 3, bo: 0 });
  const fields = mockSet.mock.calls[0][0];
  expect(fields.enDays).toEqual({ '2026-12-09': { inc: 3 } });
  expect(fields).not.toHaveProperty('boDays');
  expect(fields.extrasDays).toEqual({ '2026-12-09': { inc: 3 } });
});
