/**
 * Firestore lookups of the user drill-down: names/emails/roles, email prefix search (lower-case and
 * as typed, deduplicated, capped) and the live consent check (account exists + allowsPersonalData).
 */
const getAll = jest.fn();
const queryGet = jest.fn();
const where = jest.fn();
jest.mock('../../../src/config/firebase', () => {
  const query = { where: (...a: unknown[]) => (where(...a), query), limit: () => query, select: () => query, get: () => queryGet() };
  return {
    firestoreDb: {
      getAll: (...a: unknown[]) => getAll(...a),
      collection: (name: string) => ({ ...query, doc: (id: string) => ({ collection: name, id }) }),
    },
  };
});

import { firestoreUserDirectory } from '../../../src/modules/analytics-admin/user-directory';

const snap = (id: string, data: Record<string, unknown> | null) => ({ id, exists: data !== null, data: () => data });

beforeEach(() => jest.clearAllMocks());

describe('firestoreUserDirectory', () => {
  it('getMany: email, name and role; missing docs left out; empty strings become null', async () => {
    getAll.mockResolvedValueOnce([snap('u1', { email: 'a@x.org', name: '', role: 'user' }), snap('u2', null)]);
    const m = await firestoreUserDirectory.getMany(['u1', 'u2', 'u1']);
    expect([...m.values()]).toEqual([{ uid: 'u1', email: 'a@x.org', name: null, role: 'user' }]);
    expect(getAll.mock.calls[0]).toHaveLength(3); // 2 unique refs + options
    expect(getAll.mock.calls[0][2]).toEqual({ fieldMask: ['email', 'name', 'role'] });
  });

  it('email prefix: lower-case then as typed, results merged without duplicates', async () => {
    queryGet.mockResolvedValueOnce({ docs: [{ id: 'u1' }, { id: 'u2' }] }).mockResolvedValueOnce({ docs: [{ id: 'u2' }, { id: 'u9' }] });
    expect(await firestoreUserDirectory.searchEmailPrefix(' Pema ', 100)).toEqual(['u1', 'u2', 'u9']);
    expect(where.mock.calls).toEqual([
      ['email', '>=', 'pema'],
      ['email', '<', 'pema\uf8ff'],
      ['email', '>=', 'Pema'],
      ['email', '<', 'Pema\uf8ff'],
    ]);
    expect(await firestoreUserDirectory.searchEmailPrefix('   ', 100)).toEqual([]);
  });

  it('consentingNow: account must exist and the profile must allow analytics (adult, not off)', async () => {
    getAll
      .mockResolvedValueOnce([snap('a', { role: 'user' }), snap('b', { role: 'user' }), snap('c', { role: 'user' }), snap('gone', null), snap('np', { role: 'user' })])
      .mockResolvedValueOnce([
        snap('a', { ageGroup: '25_34', consent: { analytics: true } }),
        snap('b', { ageGroup: '25_34', consent: { analytics: false } }),
        snap('c', { ageGroup: 'under_18', consent: { analytics: true } }),
        snap('gone', { ageGroup: '25_34', consent: { analytics: true } }),
        snap('np', null),
      ]);
    expect([...(await firestoreUserDirectory.consentingNow(['a', 'b', 'c', 'gone', 'np']))]).toEqual(['a']);
    expect(await firestoreUserDirectory.consentingNow([])).toEqual(new Set());
  });
});
