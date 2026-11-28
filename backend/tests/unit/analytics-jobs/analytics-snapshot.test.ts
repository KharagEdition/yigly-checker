/**
 * Daily snapshot (plan §10 step 10): users_daily rows follow the consent rule D3; the job replaces
 * today's partition and merges identities from recent events only. No Firestore, no BigQuery.
 */
import { toUsersDailyRow, wordBucket, type UsersDailyInput } from '../../../src/analytics/snapshot/users-daily';
import { runAnalyticsSnapshot, usageCounts, type UserSource } from '../../../src/analytics/snapshot/snapshot.service';
import { IDENTITIES_MERGE_SQL } from '../../../src/analytics/snapshot/identities.sql';
import { Warehouse } from '../../../src/analytics/warehouse/warehouse';
import { DEFAULT_WORD_LIMITS } from '../../../src/domain/plans';
import type { ProfileDoc } from '../../../src/domain/profile';
import { CFG, fakePort } from './fake-warehouse';

const NOW = new Date('2026-11-27T00:30:00Z');

function profile(over: Partial<ProfileDoc> = {}): ProfileDoc {
  return {
    userId: 'u1',
    ageGroup: '25_34',
    gender: 'female',
    country: 'IN',
    region: 'Himachal Pradesh',
    occupation: 'teacher',
    tibetanLevel: 'native',
    writesFor: ['school', 'work'],
    heardFrom: 'friend',
    consent: { analytics: true, marketing: false, research: true, consentedAt: '2026-01-01' },
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    schemaVersion: 1,
    ...over,
  };
}

function input(over: Partial<UsersDailyInput> = {}): UsersDailyInput {
  return {
    user: {
      uid: 'u1',
      createdAt: '2026-10-01T08:15:00Z',
      lastSeenAt: '2026-11-26T20:00:00Z',
      tier: 'starter',
      role: 'user',
      signInProvider: 'google.com',
      signupPlatform: 'android',
      signupIpCountry: 'IN',
    },
    profile: profile(),
    usage: { today: 120, thisMonth: 3400, extrasToday: 0, extrasThisMonth: 0, hours: {} },
    defaultTier: 'free',
    wordLimits: DEFAULT_WORD_LIMITS,
    now: NOW,
    ...over,
  };
}

describe('toUsersDailyRow', () => {
  it('a consenting adult: uid, profile answers, sign-up context, words and limit', () => {
    const row = toUsersDailyRow(input());
    expect(row).toMatchObject({
      day: '2026-11-27',
      uid: 'u1',
      consent_ok: true,
      created_day: '2026-10-01',
      created_at: '2026-10-01T08:15:00.000Z',
      tier: 'starter',
      plan: 'starter',
      age_group: '25_34',
      country_stated: 'IN',
      writes_for: ['school', 'work'],
      consent_research: true,
      signup_platform: 'android',
      signup_ip_country: 'IN',
      words_today: 120,
      words_month: 3400,
      word_period: 'month',
      word_limit: 200_000,
    });
  });

  it.each([
    ['under 18', { profile: profile({ ageGroup: 'under_18' }) }],
    ['analytics consent off', { profile: profile({ consent: { analytics: false, marketing: false, research: false, consentedAt: 'x' } }) }],
    ['no profile yet', { profile: null }],
  ])('%s: counted, but nothing that could single the person out (also across days)', (_name, over) => {
    const base = input(over as Partial<UsersDailyInput>);
    const row = toUsersDailyRow({ ...base, user: { ...base.user, role: 'admin', groupId: 'beta-schools' } });
    expect(row.uid).toBeNull();
    expect(row.consent_ok).toBe(false);
    for (const k of [
      'created_day', 'created_at', 'last_seen_day', 'last_seen_at', 'group_id', 'sign_in_provider',
      'age_group', 'gender', 'country_stated', 'region_stated', 'occupation', 'tibetan_level', 'heard_from',
      'signup_platform', 'signup_ip_country',
    ] as const) {
      expect(row[k]).toBeNull();
    }
    expect(row.writes_for).toEqual([]);
    expect(row.role).toBe('staff'); // admin, owner, tester, … are few: only user | staff
    // Totals still work: plan kept, words as a bucket (3 400 → 1 000, 120 → 100).
    expect(row.plan).toBe('premium');
    expect(row.words_month).toBe(1000);
    expect(row.words_today).toBe(100);
  });

  it('word buckets', () => {
    expect([0, 1, 99, 100, 999, 1000, 54_321, 250_000].map(wordBucket)).toEqual([0, 1, 1, 100, 100, 1000, 10_000, 100_000]);
  });

  it('an expired temporary tier falls back to the default tier', () => {
    const row = toUsersDailyRow(input({ user: { uid: 'u1', tier: 'premium', tierExpiresAt: '2026-11-01T00:00:00Z' } }));
    expect(row.tier).toBe('free');
    expect(row.plan).toBe('free');
    expect(row.word_limit).toBe(5000);
  });

  it('testers get premium, admins and owners have no word limit', () => {
    expect(toUsersDailyRow(input({ user: { uid: 'u1', role: 'tester' } })).plan).toBe('premium');
    expect(toUsersDailyRow(input({ user: { uid: 'u1', role: 'owner', tier: 'free' } })).word_limit).toBeNull();
  });

  it('drops long or odd values instead of copying them', () => {
    const row = toUsersDailyRow(input({ profile: profile({ heardFrom: 'x'.repeat(500) }), user: { uid: 'u1', signupIpCountry: 'India' } }));
    expect(row.heard_from).toBeNull();
    expect(row.signup_ip_country).toBeNull();
  });
});

describe('usageCounts', () => {
  it("reads today's and this month's counters and ignores junk", () => {
    expect(usageCounts({ days: { '2026-11-27': 5, '2026-11-26': 9 }, months: { '2026-11': 50 } }, NOW)).toEqual({
      today: 5,
      thisMonth: 50,
      extrasToday: 0,
      extrasThisMonth: 0,
      hours: {},
    });
    expect(usageCounts({ days: { '2026-11-27': 'x' } }, NOW).today).toBe(0);
    expect(usageCounts(null, NOW).thisMonth).toBe(0);
  });
});

function source(pages: number, deleted: string[][] = []): UserSource {
  let call = 0;
  return {
    deletedSince: jest.fn(async () => deleted[Math.min(call++, deleted.length - 1)] ?? []),
    async *pages() {
      for (let p = 0; p < pages; p++) {
        yield {
          users: [{ uid: `a${p}` }, { uid: `b${p}` }],
          profiles: [profile({ userId: `a${p}` }), null],
          usage: [null, { days: { '2026-11-27': 7 } }],
        };
      }
    },
    defaultTier: async () => 'free',
    wordLimits: async () => DEFAULT_WORD_LIMITS,
  };
}

describe('runAnalyticsSnapshot', () => {
  it("replaces today's users_daily partition and merges identities from the last 3 days", async () => {
    const { port, calls } = fakePort();
    const result = await runAnalyticsSnapshot(new Warehouse(port, CFG), source(2), NOW);
    expect(result).toMatchObject({ ok: true, day: '2026-11-27', usersDaily: { rows: 4 } });
    expect(calls.load[0].target).toEqual({ dataset: 'analytics', table: 'users_daily$20261127' });
    const lines = calls.load[0].content.trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.map((r) => r.uid)).toEqual(['a0', null, 'a1', null]);

    const merge = calls.query.find((q) => q.query.startsWith('\nMERGE'))!;
    expect(merge.query).toContain('`yigly-checker.analytics.identities`');
    expect(merge.params).toEqual({ now: NOW, lookback_days: 3 });
    // Pairs older than the events they came from expire.
    const expire = calls.query.find((q) => q.query.includes('last_seen < TIMESTAMP_SUB'))!;
    expect(expire.params).toEqual({ now: NOW, days: 400 });
  });

  it('an account deleted while the job reads Firestore is not loaded', async () => {
    const { port, calls } = fakePort();
    const result = await runAnalyticsSnapshot(new Warehouse(port, CFG), source(2, [['a1', 'b0']]), NOW);
    const uids = calls.load[0].content.trim().split('\n').map((l) => JSON.parse(l).uid);
    expect(uids).toEqual(['a0', null]); // a1 and b0 (no consent: no uid in its row) are both dropped
    expect(result.usersDaily).toMatchObject({ rows: 2, droppedDeleted: 2, cleanedAfterLoad: 0 });
  });

  it('an account deleted during the load is deleted again, with a parameter, and its identities too', async () => {
    const { port, calls } = fakePort();
    const result = await runAnalyticsSnapshot(new Warehouse(port, CFG), source(1, [[], ['a0'], ['a0']]), NOW);
    const cleanup = calls.query.find((q) => q.query.startsWith('DELETE FROM `yigly-checker.analytics.users_daily`'))!;
    expect(cleanup.query).toBe('DELETE FROM `yigly-checker.analytics.users_daily` WHERE day = @day AND uid IN UNNEST(@uids)');
    expect(cleanup.params).toEqual({ day: '2026-11-27', uids: ['a0'] });
    const ids = calls.query.find((q) => q.query.startsWith('DELETE FROM `yigly-checker.analytics.identities` WHERE user_id'))!;
    expect(ids.params).toEqual({ uids: ['a0'] });
    expect(result).toMatchObject({ ok: true, usersDaily: { cleanedAfterLoad: 1 }, identities: { erased: 1 } });
  });

  it('one part failing does not stop the other, and the run reports not ok', async () => {
    const { port } = fakePort();
    (port.load as jest.Mock).mockRejectedValueOnce(new Error('quota'));
    const result = await runAnalyticsSnapshot(new Warehouse(port, CFG), source(1), NOW);
    expect(result.ok).toBe(false);
    expect(result.usersDaily).toEqual({ error: 'quota' });
    expect(result.identities).toMatchObject({ ok: true });
  });

  it('the identity merge reads only recent partitions and only rows with both ids', () => {
    expect(IDENTITIES_MERGE_SQL).toMatch(/WHERE ts >= TIMESTAMP_SUB\(@now, INTERVAL @lookback_days DAY\)/);
    expect(IDENTITIES_MERGE_SQL).toMatch(/anon_id IS NOT NULL\s+AND user_id IS NOT NULL/);
  });
});
