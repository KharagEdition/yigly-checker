/**
 * accessService — loads user + group + override, applies the rules, caches, fails safe.
 */

const mockUserGet = jest.fn();
const mockGroupGet = jest.fn();
const mockOverrideGet = jest.fn();

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {
    collection: () => ({ doc: () => ({ get: (...a: unknown[]) => mockUserGet(...a) }) }),
  },
}));
jest.mock('../../src/repositories/config.repository', () => ({
  configRepository: {
    getDefaultTier: async () => 'free',
    getTokenLimitsForTier: async (t: string) =>
      t === 'free'
        ? { dailyTokens: 5000, maxRequestTokens: 5000 }
        : { dailyTokens: 999999999, maxRequestTokens: 65536 },
    getWordLimits: async () => jest.requireActual('../../src/domain/plans').DEFAULT_WORD_LIMITS,
  },
}));
jest.mock('../../src/repositories/group.repository', () => ({
  groupRepository: { get: (...a: unknown[]) => mockGroupGet(...a) },
}));
jest.mock('../../src/repositories/limit-override.repository', () => ({
  limitOverrideRepository: { get: (...a: unknown[]) => mockOverrideGet(...a) },
}));

import { accessService } from '../../src/services/access.service';

const user = (data: Record<string, unknown> | undefined) => ({ data: () => data });

describe('accessService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    accessService.invalidateAll();
    mockGroupGet.mockResolvedValue(null);
    mockOverrideGet.mockResolvedValue(null);
  });

  it('treats an unknown user as free', async () => {
    mockUserGet.mockResolvedValue(user(undefined));
    const a = await accessService.getAccess('nobody');
    expect(a).toMatchObject({ role: 'user', tier: 'free' });
    expect(a.limits.dailyTokens).toBe(5000);
  });

  it('treats older accounts without a role field as role "user"', async () => {
    mockUserGet.mockResolvedValue(user({ uid: 'u1', tier: 'paid' }));
    const a = await accessService.getAccess('u1');
    expect(a).toMatchObject({ role: 'user', tier: 'paid' });
  });

  it('ignores an expired temporary paid tier', async () => {
    mockUserGet.mockResolvedValue(user({ tier: 'paid', tierExpiresAt: '2020-01-01T00:00:00.000Z' }));
    expect((await accessService.getAccess('u1')).tier).toBe('free');
  });

  it('gives Premium while a Play or reward grant runs, and drops it after the grant ends', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    mockUserGet.mockResolvedValue(user({ tier: 'free', premiumGrants: { 'play:x': { source: 'play', until: future, updatedAt: '' } } }));
    expect((await accessService.getAccess('u1')).plan).toBe('premium');
    accessService.invalidate('u1');
    mockUserGet.mockResolvedValue(user({ tier: 'free', premiumGrants: { 'play:x': { source: 'play', until: '2020-01-01T00:00:00.000Z', updatedAt: '' } } }));
    expect((await accessService.getAccess('u1')).plan).toBe('free');
  });

  it('an ended grant never lowers Premium the user has from their own tier', async () => {
    mockUserGet.mockResolvedValue(user({ tier: 'premium', premiumGrants: { 'play:x': { source: 'play', until: '2020-01-01T00:00:00.000Z', updatedAt: '' } } }));
    expect((await accessService.getAccess('u1')).plan).toBe('premium');
  });

  it("applies the user's group", async () => {
    mockUserGet.mockResolvedValue(user({ groupId: 'qa-team' }));
    mockGroupGet.mockResolvedValue({ id: 'qa-team', limits: { tokensPerDay: null }, tier: 'paid' });
    const a = await accessService.getAccess('u1');
    expect(mockGroupGet).toHaveBeenCalledWith('qa-team');
    expect(a).toMatchObject({ tier: 'paid', unlimited: true, groupId: 'qa-team' });
  });

  it('caches, and invalidate() makes a change apply at once', async () => {
    mockUserGet.mockResolvedValue(user({ role: 'user' }));
    await accessService.getAccess('u1');
    await accessService.getAccess('u1');
    expect(mockUserGet).toHaveBeenCalledTimes(1);

    mockUserGet.mockResolvedValue(user({ role: 'admin' }));
    accessService.invalidate('u1');
    expect((await accessService.getAccess('u1')).role).toBe('admin');
    expect(mockUserGet).toHaveBeenCalledTimes(2);
  });

  it('fails safe to the free tier when the lookup throws — never grants more', async () => {
    mockUserGet.mockRejectedValue(new Error('firestore down'));
    const a = await accessService.getAccess('u1');
    expect(a).toMatchObject({ tier: 'free', unlimited: false });
  });
});
