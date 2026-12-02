/**
 * resolveAccess — who gets which limits (pure rules, no database).
 */
import {
  resolveAccess,
  UNLIMITED_REQUEST_TOKENS,
  UNLIMITED_TOKENS,
  type GroupDoc,
  type LimitOverrideDoc,
} from '../../src/domain/access';
import { dictionaryWordLimit } from '../../src/domain/plans';

const tierLimitsFor = (t: 'free' | 'paid') =>
  t === 'free'
    ? { dailyTokens: 5000, maxRequestTokens: 5000 }
    : { dailyTokens: UNLIMITED_TOKENS, maxRequestTokens: 65536 };

const group = (over: Partial<GroupDoc> = {}): GroupDoc => ({
  id: 'qa-team',
  name: 'QA team',
  createdBy: 'admin-key',
  createdAt: '2026-10-30T00:00:00.000Z',
  updatedAt: '2026-10-30T00:00:00.000Z',
  ...over,
});

const override = (over: Partial<LimitOverrideDoc> = {}): LimitOverrideDoc => ({
  userId: 'u1',
  limits: { tokensPerDay: 20000 },
  reason: 'beta tester',
  setBy: 'admin-key',
  createdAt: '2026-10-30T00:00:00.000Z',
  ...over,
});

describe('resolveAccess', () => {
  it('gives a plain free user the free tier limits', () => {
    const a = resolveAccess({ userTier: 'free', tierLimitsFor });
    expect(a).toMatchObject({ role: 'user', tier: 'free', unlimited: false, source: 'tier' });
    expect(a.limits).toEqual({ dailyTokens: 5000, maxRequestTokens: 5000 });
  });

  it('gives a paid user the paid tier limits', () => {
    const a = resolveAccess({ userTier: 'paid', tierLimitsFor });
    expect(a.tier).toBe('paid');
    expect(a.unlimited).toBe(true);
  });

  it('never limits admin and owner', () => {
    for (const role of ['admin', 'owner'] as const) {
      const a = resolveAccess({ role, userTier: 'free', tierLimitsFor, override: override() });
      expect(a).toMatchObject({ tier: 'paid', unlimited: true, source: 'role' });
      expect(a.limits).toEqual({
        dailyTokens: UNLIMITED_TOKENS,
        maxRequestTokens: UNLIMITED_REQUEST_TOKENS,
      });
    }
  });

  it('gives testers paid features but keeps their limits from group or tier', () => {
    const a = resolveAccess({ role: 'tester', userTier: 'free', tierLimitsFor });
    expect(a.tier).toBe('paid');
    expect(a.role).toBe('tester');
  });

  it('does not give support staff paid features', () => {
    expect(resolveAccess({ role: 'support', userTier: 'free', tierLimitsFor }).tier).toBe('free');
  });

  it('applies group limits to members (null = unlimited)', () => {
    const a = resolveAccess({
      userTier: 'free',
      groupId: 'qa-team',
      group: group({ limits: { tokensPerDay: null } }),
      tierLimitsFor,
    });
    expect(a).toMatchObject({ unlimited: true, source: 'group', groupId: 'qa-team' });
    expect(a.limits.dailyTokens).toBe(UNLIMITED_TOKENS);
  });

  it('lets a group grant the paid tier', () => {
    const a = resolveAccess({ userTier: 'free', group: group({ tier: 'paid' }), tierLimitsFor });
    expect(a.tier).toBe('paid');
  });

  it('applies group limits to one field and falls back to the tier for the other', () => {
    const a = resolveAccess({ userTier: 'free', group: group({ limits: { tokensPerDay: 50000 } }), tierLimitsFor });
    expect(a.limits).toEqual({ dailyTokens: 50000, maxRequestTokens: 5000 });
  });

  it('prefers a per-user override over the group', () => {
    const a = resolveAccess({
      userTier: 'free',
      group: group({ limits: { tokensPerDay: 50000 } }),
      override: override({ limits: { tokensPerDay: 20000 } }),
      tierLimitsFor,
    });
    expect(a.limits.dailyTokens).toBe(20000);
    expect(a.source).toBe('override');
  });

  it('ignores an expired override', () => {
    const a = resolveAccess({
      userTier: 'free',
      override: override({ expiresAt: '2026-10-01T00:00:00.000Z' }),
      tierLimitsFor,
      now: new Date('2026-10-30T00:00:00.000Z'),
    });
    expect(a.limits.dailyTokens).toBe(5000);
    expect(a.source).toBe('tier');
  });

  it('uses an override that has not expired yet', () => {
    const a = resolveAccess({
      userTier: 'free',
      override: override({ expiresAt: '2026-12-01T00:00:00.000Z' }),
      tierLimitsFor,
      now: new Date('2026-10-30T00:00:00.000Z'),
    });
    expect(a.limits.dailyTokens).toBe(20000);
  });
});

describe('personal dictionary limit by plan (dictionaryWordLimit)', () => {
  const limitOf = (input: Partial<Parameters<typeof resolveAccess>[0]>) =>
    dictionaryWordLimit(resolveAccess({ userTier: 'free', tierLimitsFor, ...input }).plan);

  it.each([
    ['free', 100],
    ['starter', 5_000],
    ['premium', 50_000],
    ['paid', 50_000], // the old name for Premium
  ] as const)('a %s user may keep %d words', (tier, n) => {
    expect(limitOf({ userTier: tier })).toBe(n);
  });

  it.each(['tester', 'admin', 'owner'] as const)('%s gets Premium, so 50,000', (role) => {
    expect(limitOf({ role })).toBe(50_000);
  });

  it.each(['support', 'analyst'] as const)('%s keeps their own plan', (role) => {
    expect(limitOf({ role })).toBe(100);
  });

  it("a group's higher plan raises it; group and per-user word limits do not change it", () => {
    expect(limitOf({ group: group({ tier: 'starter' }) })).toBe(5_000);
    expect(limitOf({ group: group({ limits: { wordsPerPeriod: null, tokensPerDay: null } }) })).toBe(100);
    expect(limitOf({ override: override({ limits: { wordsPerPeriod: null } }) })).toBe(100);
  });
});
