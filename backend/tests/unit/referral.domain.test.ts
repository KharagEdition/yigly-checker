/** Referral rules (domain/referral.ts): codes, the order of refusals, caps and day maths. */
import {
  CODE_ALPHABET,
  DEFAULT_REFERRAL_LIMITS as L,
  extendReferralUntil,
  newReferralCode,
  normalizeCode,
  personKeyOf,
  recentCount,
  refuseClaim,
  type ClaimFacts,
} from '../../src/domain/referral';

const NOW = new Date('2026-12-07T12:00:00.000Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const ok: ClaimFacts = {
  claimantUid: 'new',
  inviterUid: 'friend',
  claimantCreatedAt: daysAgo(1),
  claimantVerified: true,
  claimantAlreadyClaimed: false,
  deviceAlreadyUsed: false,
  inviterRewarded: 0,
  inviterRecent: [],
  eitherBlocked: false,
};

describe('codes', () => {
  it('are 8 characters with no 0, O, 1 or I', () => {
    for (let i = 0; i < 50; i++) expect(newReferralCode()).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    expect(CODE_ALPHABET).not.toMatch(/[01IO]/);
  });

  it('read what people type: lower case, spaces and dashes', () => {
    expect(normalizeCode(' abcd-2345 ')).toBe('ABCD2345');
    expect(normalizeCode('ABCD 2345')).toBe('ABCD2345');
  });

  it('refuse what cannot be a code', () => {
    for (const bad of ['ABCD234', 'ABCD23456', 'ABCD0345', 'ABCDI345', '', 42, null, 'ABCD234$']) expect(normalizeCode(bad)).toBeNull();
  });
});

describe('refuseClaim', () => {
  it('accepts a new, verified account with a friend\'s code', () => {
    expect(refuseClaim(ok, L, NOW)).toBeNull();
  });

  it.each([
    [{ inviterUid: null }, 'CODE_NOT_FOUND'],
    [{ inviterUid: 'new' }, 'OWN_CODE'],
    [{ eitherBlocked: true }, 'BLOCKED'],
    [{ claimantAlreadyClaimed: true }, 'ALREADY_CLAIMED'],
    [{ claimantCreatedAt: daysAgo(14.01) }, 'ACCOUNT_TOO_OLD'],
    [{ claimantCreatedAt: null }, 'ACCOUNT_TOO_OLD'],
    [{ deviceAlreadyUsed: true }, 'DEVICE_USED'],
    [{ inviterRewarded: 10 }, 'INVITER_LIMIT'],
    [{ inviterRecent: [daysAgo(0.1), daysAgo(0.5), daysAgo(0.9)].map((d) => d.toISOString()) }, 'INVITER_LIMIT'],
    [{ claimantVerified: false }, 'NOT_VERIFIED'],
  ] as Array<[Partial<ClaimFacts>, string]>)('%o → %s', (change, why) => {
    expect(refuseClaim({ ...ok, ...change }, L, NOW)).toBe(why);
  });

  it('counts an account exactly 14 days old as new, and only the last 24 hours against the daily cap', () => {
    expect(refuseClaim({ ...ok, claimantCreatedAt: daysAgo(14) }, L, NOW)).toBeNull();
    const old = [daysAgo(1.1), daysAgo(2), daysAgo(3)].map((d) => d.toISOString());
    expect(refuseClaim({ ...ok, inviterRecent: [...old, daysAgo(0.2).toISOString()], inviterRewarded: 4 }, L, NOW)).toBeNull();
  });

  it('asks to verify only after every rule the claimant cannot fix', () => {
    expect(refuseClaim({ ...ok, claimantVerified: false, deviceAlreadyUsed: true }, L, NOW)).toBe('DEVICE_USED');
  });
});

describe('recentCount and extendReferralUntil', () => {
  it('ignores junk and old times, and counts a time a little ahead (clock of another server)', () => {
    expect(recentCount(['nope', daysAgo(1.5).toISOString(), new Date(NOW.getTime() + 1000).toISOString(), daysAgo(0.5).toISOString()], NOW)).toBe(2);
  });

  it('adds days from now, or after referral days still running', () => {
    expect(extendReferralUntil(null, 7, NOW)).toBe('2026-12-14T12:00:00.000Z');
    expect(extendReferralUntil('2026-12-01T00:00:00.000Z', 7, NOW)).toBe('2026-12-14T12:00:00.000Z');
    expect(extendReferralUntil('2026-12-10T12:00:00.000Z', 7, NOW)).toBe('2026-12-17T12:00:00.000Z');
    expect(extendReferralUntil('garbage', 7, NOW)).toBe('2026-12-14T12:00:00.000Z');
  });
});

describe('personKeyOf', () => {
  it('treats Gmail dots, googlemail, +tags and case as one person', () => {
    expect(personKeyOf(' A.B+promo@GoogleMail.com ')).toBe('ab@gmail.com');
    expect(personKeyOf('ab@gmail.com')).toBe('ab@gmail.com');
    expect(personKeyOf('Ann.Lee+x@example.org')).toBe('ann.lee@example.org');
  });

  it('has no key without a usable email', () => {
    for (const bad of ['', '@x.com', 'nobody', null, undefined, 42, '+tag@x.com']) expect(personKeyOf(bad)).toBeNull();
  });
});
