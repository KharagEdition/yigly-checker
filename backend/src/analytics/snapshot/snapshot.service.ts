/**
 * The daily analytics snapshot (jobs/analytics-snapshot.ts, plan §10 step 10):
 *   1. every account → analytics.users_daily (today's partition, replaced on re-run);
 *   2. anon_id ↔ user_id pairs from recent events → analytics.identities (MERGE).
 *
 * Firestore is read in pages of PAGE_SIZE users, each page's profiles and word counters with one
 * getAll each, so a run costs about three reads per user.
 */
import type { Warehouse } from '../warehouse/warehouse';
import { PARTITION_EXPIRATION_MS } from '../bigquery.sink';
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
  };
}

export async function buildUsersDailyRows(source: UserSource, now: Date): Promise<UsersDailyRow[]> {
  const [defaultTier, wordLimits] = await Promise.all([source.defaultTier(), source.wordLimits()]);
  const rows: UsersDailyRow[] = [];
  for await (const page of source.pages(PAGE_SIZE)) {
    page.users.forEach((user, i) => {
      rows.push(
        toUsersDailyRow({
          user,
          profile: page.profiles[i] ?? null,
          usage: usageCounts(page.usage[i] ?? null, now),
          defaultTier,
          wordLimits,
          now,
        }),
      );
    });
  }
  return rows;
}

export interface SnapshotResult {
  ok: boolean;
  day: string;
  usersDaily: { rows: number } | { error: string };
  identities: { ok: true; version: string } | { error: string };
}

export async function runAnalyticsSnapshot(warehouse: Warehouse, source: UserSource, now = new Date()): Promise<SnapshotResult> {
  const day = now.toISOString().slice(0, 10);
  const result: SnapshotResult = { ok: true, day, usersDaily: { rows: 0 }, identities: { ok: true, version: IDENTITIES_VERSION } };

  try {
    const rows = await buildUsersDailyRows(source, now);
    const n = await warehouse.replaceRows(USERS_DAILY_TABLE, USERS_DAILY_SCHEMA, rows as unknown as Record<string, unknown>[], {
      partitionDay: day,
      partitionField: 'day',
      clustering: ['plan', 'role', 'uid'],
      expirationMs: PARTITION_EXPIRATION_MS,
      description: 'One row per account per day from Firestore (plan §4.1). uid only with analytics consent.',
    });
    result.usersDaily = { rows: n };
  } catch (err) {
    result.ok = false;
    result.usersDaily = { error: (err as Error).message };
  }

  try {
    await warehouse.query({ sql: IDENTITIES_CREATE_SQL, params: {} });
    await warehouse.query({ sql: IDENTITIES_MERGE_SQL, params: { now, lookback_days: IDENTITY_LOOKBACK_DAYS } });
  } catch (err) {
    result.ok = false;
    result.identities = { error: (err as Error).message };
  }
  return result;
}
