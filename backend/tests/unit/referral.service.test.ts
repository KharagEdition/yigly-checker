/**
 * Referral service: codes, claims, rewards and caps, with Firestore in memory. No network.
 */
jest.mock('../../src/config/firebase', () => require('../helpers/memory-firestore').firebaseModule());

import { memoryFirestore } from '../helpers/memory-firestore';
import { createReferralService, inviteLink, REFERRAL_GRANT_KEY, toDate } from '../../src/modules/referral/referral.service';
import { DEFAULT_REFERRAL_LIMITS } from '../../src/domain/referral';
import type { PremiumGrants } from '../../src/domain/premium-grants';

let NOW = new Date('2026-12-07T12:00:00.000Z');
const PKG = 'com.kharagedition.yiglychecker';
const DEVICE = 'a'.repeat(64);
const blocked = new Set<string>();
const changed: string[] = [];
let codes: string[] = [];
const service = createReferralService({
  limits: DEFAULT_REFERRAL_LIMITS,
  packageName: PKG,
  hashDevice: (d) => `h-${d.slice(0, 6)}`,
  hashPerson: (k) => `p-${k}`,
  isBlocked: async (u) => blocked.has(u),
  isVerified: async (_u, user) => user.emailVerified === true,
  onUserChanged: (u) => changed.push(u),
  now: () => NOW,
  newCode: () => codes.shift() ?? 'ZZZZZZZZ',
});

const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const user = (uid: string, created: string, extra: Record<string, unknown> = {}) =>
  memoryFirestore.put(`users/${uid}`, { uid, email: `${uid}@example.org`, tier: 'free', emailVerified: true, createdAt: created, ...extra });
const grants = (uid: string) => (memoryFirestore.data(`users/${uid}`)?.premiumGrants ?? {}) as PremiumGrants;
const dev = (n: number) => String(n).padStart(6, '0') + 'b'.repeat(58);

beforeEach(async () => {
  NOW = new Date('2026-12-07T12:00:00.000Z');
  memoryFirestore.clear();
  blocked.clear();
  changed.length = 0;
  codes = ['FRNDS234'];
  user('inviter', daysAgo(200));
  user('new', daysAgo(1));
  await service.get('inviter');
});

describe('get', () => {
  it('makes a code once, with a Play link carrying it', async () => {
    const s = await service.get('inviter');
    expect(s).toMatchObject({ code: 'FRNDS234', rewarded: 0, days: 7, maxRewards: 10, limitReached: false, claimed: false, canClaim: false });
    expect(s.link).toBe(`https://play.google.com/store/apps/details?id=${PKG}&referrer=ref%3DFRNDS234`);
    expect(memoryFirestore.data('referral_codes/FRNDS234')).toMatchObject({ uid: 'inviter' });
  });

  it('tries another code when one is taken, and says a new account can still claim', async () => {
    codes = ['FRNDS234', 'SECND333'];
    const s = await service.get('new');
    expect(s).toMatchObject({ code: 'SECND333', canClaim: true });
  });

  it('makes no code for an account deleted while the call ran', async () => {
    memoryFirestore.remove('users/new');
    await expect(service.get('new')).rejects.toMatchObject({ statusCode: 404 });
    expect(memoryFirestore.data('referral_stats/new')).toBeUndefined();
  });

  it('refuses an unknown account', async () => {
    await expect(service.get('ghost')).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('claim', () => {
  it('gives both people 7 days, records the claim, the phone and the counts', async () => {
    const r = await service.claim('new', 'FRNDS234', DEVICE);
    expect(r).toEqual({ days: 7, premiumUntil: '2026-12-14T12:00:00.000Z' });
    expect(grants('new')[REFERRAL_GRANT_KEY]).toMatchObject({ source: 'referral', until: '2026-12-14T12:00:00.000Z' });
    expect(grants('inviter')[REFERRAL_GRANT_KEY]).toMatchObject({ until: '2026-12-14T12:00:00.000Z' });
    expect(memoryFirestore.data('referral_claims/new')).toMatchObject({ inviterUid: 'inviter', deviceHash: 'h-aaaaaa', days: 7 });
    expect(memoryFirestore.data('referral_devices/h-aaaaaa')).toMatchObject({ claimantUid: 'new' });
    expect(memoryFirestore.data('referral_stats/inviter')).toMatchObject({ rewarded: 1, daysEarned: 7, recent: [NOW.toISOString()] });
    expect(changed.sort()).toEqual(['inviter', 'new']);
    expect((await service.get('new')).claimed).toBe(true);
  });

  it('adds days after referral days still running, and keeps other grants', async () => {
    const play = { source: 'play', until: '2027-01-01T00:00:00.000Z', updatedAt: daysAgo(1) };
    user('inviter', daysAgo(200), { premiumGrants: { [REFERRAL_GRANT_KEY]: { source: 'referral', until: '2026-12-10T12:00:00.000Z', updatedAt: daysAgo(1) }, 'play:x': play } });
    await service.claim('new', 'FRNDS234', DEVICE);
    expect(grants('inviter')[REFERRAL_GRANT_KEY].until).toBe('2026-12-17T12:00:00.000Z');
    expect(grants('inviter')['play:x']).toEqual(play);
  });

  it('refuses without writing: unknown code, own code, old account, unverified, blocked', async () => {
    user('old', daysAgo(30));
    user('unverified', daysAgo(1), { emailVerified: false });
    const before = memoryFirestore.writes.length;
    await expect(service.claim('new', 'NOPE2345', DEVICE)).rejects.toMatchObject({ code: 'REFERRAL_CODE_NOT_FOUND', statusCode: 404 });
    await expect(service.claim('inviter', 'FRNDS234', DEVICE)).rejects.toMatchObject({ code: 'REFERRAL_OWN_CODE' });
    await expect(service.claim('old', 'FRNDS234', DEVICE)).rejects.toMatchObject({ code: 'REFERRAL_ACCOUNT_TOO_OLD' });
    await expect(service.claim('unverified', 'FRNDS234', DEVICE)).rejects.toMatchObject({ code: 'REFERRAL_NOT_VERIFIED', statusCode: 403 });
    blocked.add('inviter');
    await expect(service.claim('new', 'FRNDS234', DEVICE)).rejects.toMatchObject({ code: 'REFERRAL_BLOCKED' });
    expect(memoryFirestore.writes.slice(before)).toEqual([]);
    expect(changed).toEqual([]);
  });

  it('one claim per account, and one per phone even from another new account', async () => {
    user('second', daysAgo(2));
    await service.claim('new', 'FRNDS234', DEVICE);
    await expect(service.claim('new', 'FRNDS234', dev(1))).rejects.toMatchObject({ code: 'REFERRAL_ALREADY_CLAIMED' });
    await expect(service.claim('second', 'FRNDS234', DEVICE)).rejects.toMatchObject({ code: 'REFERRAL_DEVICE_USED' });
  });

  it('stops the inviter at 3 a day and 10 in all', async () => {
    for (let i = 0; i < 12; i++) user(`n${i}`, daysAgo(0));
    for (let i = 0; i < 3; i++) await service.claim(`n${i}`, 'FRNDS234', dev(i));
    await expect(service.claim('n3', 'FRNDS234', dev(3))).rejects.toMatchObject({ code: 'REFERRAL_INVITER_LIMIT' });

    let i = 3;
    while (i < 10) {
      NOW = new Date(NOW.getTime() + 86_400_001);
      for (let k = 0; k < 3 && i < 10; k++, i++) {
        user(`n${i}`, NOW.toISOString());
        await service.claim(`n${i}`, 'FRNDS234', dev(i));
      }
    }
    expect(memoryFirestore.data('referral_stats/inviter')).toMatchObject({ rewarded: 10, daysEarned: 70 });
    expect((memoryFirestore.data('referral_stats/inviter')!.recent as string[]).length).toBeLessThanOrEqual(3);
    NOW = new Date(NOW.getTime() + 2 * 86_400_000);
    user('n10', NOW.toISOString());
    await expect(service.claim('n10', 'FRNDS234', dev(10))).rejects.toMatchObject({ code: 'REFERRAL_INVITER_LIMIT' });
    expect((await service.get('inviter')).limitReached).toBe(true);
  });

  it('two claims racing for the last daily place: only one wins', async () => {
    user('a', daysAgo(0));
    user('b', daysAgo(0));
    user('c', daysAgo(0));
    user('d', daysAgo(0));
    await service.claim('a', 'FRNDS234', dev(1));
    await service.claim('b', 'FRNDS234', dev(2));
    const results = await Promise.allSettled([service.claim('c', 'FRNDS234', dev(3)), service.claim('d', 'FRNDS234', dev(4))]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(memoryFirestore.data('referral_stats/inviter')).toMatchObject({ rewarded: 3 });
  });

  it('keeps the caps per person: a re-created account with the same email cannot claim again', async () => {
    await service.claim('new', 'FRNDS234', DEVICE);
    expect(memoryFirestore.data('referral_people/p-new@example.org')).toMatchObject({ claimed: true });
    // "new" deletes the account and signs up again: new uid, same email (a Gmail alias of it here).
    user('again', daysAgo(0), { email: 'NEW+2@example.org' });
    await expect(service.claim('again', 'FRNDS234', dev(9))).rejects.toMatchObject({ code: 'REFERRAL_ALREADY_CLAIMED' });
  });

  it('keeps the inviter limit per person across re-created accounts', async () => {
    memoryFirestore.put('referral_people/p-inviter@example.org', { claimed: false, rewarded: 10, recent: [] });
    await expect(service.claim('new', 'FRNDS234', DEVICE)).rejects.toMatchObject({ code: 'REFERRAL_INVITER_LIMIT' });
    memoryFirestore.put('referral_people/p-inviter@example.org', { claimed: false, rewarded: 2, recent: [daysAgo(0.1), daysAgo(0.2), daysAgo(0.3)] });
    await expect(service.claim('new', 'FRNDS234', DEVICE)).rejects.toMatchObject({ code: 'REFERRAL_INVITER_LIMIT' });
  });

  it('a second account of the inviter (same Gmail, dots) is their own code', async () => {
    user('inviter', daysAgo(200), { email: 'in.viter@gmail.com' });
    user('alt', daysAgo(0), { email: 'inviter@googlemail.com' });
    await expect(service.claim('alt', 'FRNDS234', DEVICE)).rejects.toMatchObject({ code: 'REFERRAL_OWN_CODE' });
  });

  it('counts the inviter as a person after a reward', async () => {
    await service.claim('new', 'FRNDS234', DEVICE);
    expect(memoryFirestore.data('referral_people/p-inviter@example.org')).toMatchObject({ claimed: false, rewarded: 1, recent: [NOW.toISOString()] });
  });

  it('a code whose owner deleted the account is not found', async () => {
    memoryFirestore.put('referral_codes/FRNDS234', { uid: null, ownerDeleted: true });
    await expect(service.claim('new', 'FRNDS234', DEVICE)).rejects.toMatchObject({ code: 'REFERRAL_CODE_NOT_FOUND' });
  });
});

describe('helpers', () => {
  it('toDate reads Timestamps, Dates and ISO strings', () => {
    expect(toDate({ toDate: () => new Date(5) })?.getTime()).toBe(5);
    expect(toDate(new Date(6))?.getTime()).toBe(6);
    expect(toDate('2026-01-01T00:00:00Z')?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(toDate('nope')).toBeNull();
    expect(toDate(undefined)).toBeNull();
  });

  it('inviteLink escapes the referrer', () => {
    expect(inviteLink('a.b', 'X')).toBe('https://play.google.com/store/apps/details?id=a.b&referrer=ref%3DX');
  });
});
