/**
 * The daily analytics snapshot (jobs/analytics-snapshot.ts, plan §10 step 10):
 *   1. every account → analytics.users_daily (today's partition, replaced on re-run);
 *   2. anon_id ↔ user_id pairs from recent events → analytics.identities (MERGE).
 *
 * Firestore is read in pages of PAGE_SIZE users, each page's profiles and word counters with one
 * getAll each, so a run costs about three reads per user.
 */
import type { Warehouse } from '../warehouse/warehouse';
import { ANALYTICS_RETENTION_DAYS, PARTITION_EXPIRATION_MS } from '../bigquery.sink';
import { periodKey, type WordLimitsConfig } from '../../domain/plans';
import type { ProfileDoc } from '../../domain/profile';
import type { UsageCounts } from '../../repositories/word-usage.repository';
import { toUsersDailyRow, USERS_DAILY_SCHEMA, USERS_DAILY_TABLE, type SnapshotUser, type UsersDailyRow } from './users-daily';
import { IDENTITIES_CREATE_SQL, IDENTITIES_MERGE_SQL, IDENTITIES_VERSION } from './identities.sql';

export const PAGE_SIZE = 300;
/** Days of events the identity merge reads each day: a few days of slack for missed runs. */
export const IDENTITY_LOOKBACK_DAYS = 3;

/** One page of accounts with their profile and word counter docs (null when missing). */
export interface UserPage {
  users: SnapshotUser[];
  profiles: Array<ProfileDoc | null>;
  usage: Array<Record<string, unknown> | null>;
}

/** Reads accounts page by page; injectable so tests never touch Firestore. */
export interface UserSource {
  pages(pageSize: number): AsyncIterable<UserPage>;
  defaultTier(): Promise<string>;
  wordLimits(): Promise<WordLimitsConfig>;
  /** uids of accounts deleted (tombstoned) at or after this time. */
  deletedSince(since: Date): Promise<string[]>;
}

export function usageCounts(doc: Record<string, unknown> | null, now: Date): UsageCounts {
  const day = periodKey('day', now);
  const month = periodKey('month', now);
  const num = (m: unknown, k: string) => {
    const v = (m as Record<string, unknown> | undefined)?.[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  };
  return {
    today: num(doc?.days, day),
    thisMonth: num(doc?.months, month),
    extrasToday: num(doc?.extrasDays, day),
    extrasThisMonth: num(doc?.extrasMonths, month),
    // Fair-use hour buckets are not part of the daily snapshot.
    hours: {},
  };
}

/** A row with the account id it came from (kept out of the table when consent is off). */
export interface BuiltRow {
  uid: string;
  row: UsersDailyRow;
}

export async function buildUsersDailyRows(source: UserSource, now: Date): Promise<BuiltRow[]> {
  const [defaultTier, wordLimits] = await Promise.all([source.defaultTier(), source.wordLimits()]);
  const rows: BuiltRow[] = [];
  for await (const page of source.pages(PAGE_SIZE)) {
    page.users.forEach((user, i) => {
      rows.push({
        uid: user.uid,
        row: toUsersDailyRow({
          user,
          profile: page.profiles[i] ?? null,
          usage: usageCounts(page.usage[i] ?? null, now),
          defaultTier,
          wordLimits,
          now,
        }),
      });
    });
  }
  return rows;
}

export interface SnapshotResult {
  ok: boolean;
  day: string;
  usersDaily: { rows: number; droppedDeleted: number; cleanedAfterLoad: number } | { error: string };
  identities: { ok: true; version: string; erased: number } | { error: string };
}

const DELETE_DAY_ROWS_SQL = `DELETE FROM {{users_daily}} WHERE day = @day AND uid IN UNNEST(@uids)`;
const DELETE_IDENTITIES_SQL = `DELETE FROM {{identities}} WHERE user_id IN UNNEST(@uids)`;
/** Pairs not seen for as long as events are kept go too (their events have expired). */
const EXPIRE_IDENTITIES_SQL = `DELETE FROM {{identities}} WHERE last_seen < TIMESTAMP_SUB(@now, INTERVAL @days DAY)`;
/** Tombstones are checked from a little before the run, for clock skew between servers. */
const DELETION_SLACK_MS = 10 * 60_000;

export async function runAnalyticsSnapshot(warehouse: Warehouse, source: UserSource, now = new Date()): Promise<SnapshotResult> {
  const day = now.toISOString().slice(0, 10);
  const runStart = new Date(Date.now() - DELETION_SLACK_MS);
  const result: SnapshotResult = {
    ok: true,
    day,
    usersDaily: { rows: 0, droppedDeleted: 0, cleanedAfterLoad: 0 },
    identities: { ok: true, version: IDENTITIES_VERSION, erased: 0 },
  };

  try {
    const built = await buildUsersDailyRows(source, now);
    // An account deleted while the pages were read must not come back with the load.
    const deletedBefore = new Set(await source.deletedSince(runStart));
    const kept = built.filter((b) => !deletedBefore.has(b.uid));
    const n = await warehouse.replaceRows(USERS_DAILY_TABLE, USERS_DAILY_SCHEMA, kept.map((b) => b.row) as unknown as Record<string, unknown>[], {
      partitionDay: day,
      partitionField: 'day',
      clustering: ['plan', 'role', 'uid'],
      expirationMs: PARTITION_EXPIRATION_MS,
      description: 'One row per account per day from Firestore (plan §4.1). uid only with analytics consent.',
    });
    // …and one deleted between that check and the end of the load is removed again.
    const loadedUids = new Set(kept.map((b) => b.row.uid).filter((u): u is string => u !== null));
    const lateDeleted = (await source.deletedSince(runStart)).filter((u) => loadedUids.has(u));
    if (lateDeleted.length) {
      await warehouse.query({ sql: DELETE_DAY_ROWS_SQL, params: { day, uids: lateDeleted }, types: { day: 'DATE', uids: ['STRING'] } });
    }
    result.usersDaily = { rows: n, droppedDeleted: built.length - kept.length, cleanedAfterLoad: lateDeleted.length };
  } catch (err) {
    result.ok = false;
    result.usersDaily = { error: (err as Error).message };
  }

  try {
    await warehouse.query({ sql: IDENTITIES_CREATE_SQL, params: {} });
    await warehouse.query({ sql: IDENTITIES_MERGE_SQL, params: { now, lookback_days: IDENTITY_LOOKBACK_DAYS } });
    // The merge may have read events of an account deleted during the run (its events not yet erased).
    const recentlyDeleted = await source.deletedSince(new Date(now.getTime() - IDENTITY_LOOKBACK_DAYS * 86_400_000 - DELETION_SLACK_MS));
    if (recentlyDeleted.length) {
      await warehouse.query({ sql: DELETE_IDENTITIES_SQL, params: { uids: recentlyDeleted }, types: { uids: ['STRING'] } });
    }
    await warehouse.query({ sql: EXPIRE_IDENTITIES_SQL, params: { now, days: ANALYTICS_RETENTION_DAYS } });
    result.identities = { ok: true, version: IDENTITIES_VERSION, erased: recentlyDeleted.length };
  } catch (err) {
    result.ok = false;
    result.identities = { error: (err as Error).message };
  }
  return result;
}
