// Timeout plan Step 1: the check-and-charge transaction (wordUsageRepository.reserve) used to have no
// time limit, so a stuck Firestore call held the request until the phone gave up.

const mockRunTransaction = jest.fn();
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {
    collection: () => ({ doc: () => ({}) }),
    runTransaction: (...a: unknown[]) => mockRunTransaction(...a),
  },
  firebaseAuth: {},
  firebaseMessaging: {},
}));

import { wordUsageRepository, RESERVE_TIMEOUT_MS } from '../../src/repositories/word-usage.repository';

afterEach(() => jest.useRealTimers());

it(`gives up after ${RESERVE_TIMEOUT_MS} ms with DATABASE_TIMEOUT`, async () => {
  jest.useFakeTimers();
  mockRunTransaction.mockReturnValue(new Promise(() => undefined));
  const result = wordUsageRepository.reserve('u1', 3, false, () => null);
  const assertion = expect(result).rejects.toMatchObject({ code: 'DATABASE_TIMEOUT' });
  await jest.advanceTimersByTimeAsync(RESERVE_TIMEOUT_MS);
  await assertion;
});

it('a quick transaction answers as before', async () => {
  mockRunTransaction.mockResolvedValue({ reservation: { uid: 'u1', words: 3 } });
  await expect(wordUsageRepository.reserve('u1', 3, false, () => null)).resolves.toMatchObject({ reservation: { uid: 'u1' } });
});
