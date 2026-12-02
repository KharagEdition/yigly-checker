/**
 * User drill-down (plan §7, §10 step 14), mounted by analytics-admin.router.ts behind staffAuth:
 *
 *   POST /users/search            { q }   consenting users by email prefix or uid; empty q = most recently active
 *   GET  /users/:uid                       one user: plan, words, checks, health, profile, IPs (owner/admin), flags, feedback
 *   GET  /users/:uid/timeline?cursor=      their events, newest first, 50 a page
 *
 * Consent (D3): every route starts from the newest users_daily snapshot, where only consenting
 * adults have a uid. Anyone else is "not found", even when older rows still carry their id.
 * Search is a POST body because a query is usually an email and URLs end up in router logs.
 * Raw IPs are read only for owner/admin; an analyst gets `ipHistory: []` and `ipHistoryRedacted`.
 * Nothing here returns text: event props are filtered to short codes, feedback to its codes.
 */
import { Router, type Request } from 'express';
import { z } from 'zod';
import { AppError } from '../../middleware/error.middleware';
import { validate } from '../../middleware/validate.middleware';
import { canReadUserText } from '../../domain/access';
import { meta } from '../../analytics/agg/screens';
import type { ParamType, ParamValue, Warehouse } from '../../analytics/warehouse/warehouse';
import logger from '../../utils/logger';
import type { AnalyticsResponse, UserDetail, UserSearch, UserSearchRequest, UserTimeline } from './contract';
import { isMissingTable } from './screens.router';
import {
  CHECK_PARAMS,
  EMAIL_CANDIDATES,
  CHECKS_SQL,
  DRILL_DAYS,
  FEEDBACK_LIMIT,
  FEEDBACK_SQL,
  HEALTH_SQL,
  IP_HISTORY_LIMIT,
  IP_HISTORY_SQL,
  RISK_COUNT_SQL,
  SEARCH_LIMIT,
  TIMELINE_PAGE,
  TIMELINE_SQL,
  USERS_SQL,
} from './users.sql';
import { decodeCursor, detailFrom, hitsFrom, parseSearch, timelinePage, UID_RE, type DirectoryEntry } from './users.mapping';

type Rows = Record<string, unknown>[];

/** Firestore `users/{uid}`: names and emails live only there. */
export interface UserDirectory {
  getMany(uids: string[]): Promise<Map<string, DirectoryEntry & { role: string | null }>>;
  /** Uids whose email starts with `prefix` (as typed or lower-case), at most `limit`. */
  searchEmailPrefix(prefix: string, limit: number): Promise<string[]>;
  /**
   * Of `uids`, those whose account exists and whose profile allows analytics right now (live
   * Firestore, D3). The daily snapshot can lag a day; this closes the gap after an opt-out or deletion.
   */
  consentingNow(uids: string[]): Promise<Set<string>>;
}

export interface UsersDeps {
  getWarehouse: () => Warehouse | null;
  directory: UserDirectory;
  clock?: () => Date;
}

export const searchSchema = z.object({ q: z.string().max(200) }).strict();
const noQuery = z.object({}).strict();
const timelineQuery = z.object({ cursor: z.string().max(400).optional() }).strict();

const TYPES: Record<string, ParamType> = { uids: ['STRING'], cursor_ts: 'TIMESTAMP', cursor_id: 'STRING' };

function badQuery(err: z.ZodError): AppError {
  return new AppError('VALIDATION_ERROR', err.errors.map((e) => `${e.path.join('.') || 'query'}: ${e.message}`).join('; '), 422);
}

export function createUsersRouter(deps: UsersDeps): Router {
  const router = Router();
  const clock = deps.clock ?? (() => new Date());

  function warehouse(): Warehouse {
    const w = deps.getWarehouse();
    if (!w) throw new AppError('ANALYTICS_UNAVAILABLE', 'BigQuery is not configured on this backend.', 503);
    return w;
  }

  /** One query; a table no job has created yet reads as no rows. */
  async function rows(w: Warehouse, sql: string, params: Record<string, ParamValue>): Promise<Rows> {
    const types = Object.fromEntries(Object.keys(params).filter((k) => k in TYPES).map((k) => [k, TYPES[k]]));
    try {
      return await w.query({ sql, params, types });
    } catch (err) {
      if (isMissingTable(err)) return [];
      throw err;
    }
  }

  /** The user's newest snapshot row, only if they are a consenting adult in the snapshot and now; otherwise 404. */
  async function consentingUser(w: Warehouse, uid: string, now: Date): Promise<Rows[number]> {
    const [row] = await rows(w, USERS_SQL, { now, uids: [uid], limit: 1 });
    if (!row || !(await deps.directory.consentingNow([uid])).has(uid)) {
      throw new AppError('NOT_FOUND', 'No such user, or the user has analytics turned off.', 404);
    }
    return row;
  }

  function uidParam(req: Request): string {
    const uid = String(req.params.uid);
    if (!UID_RE.test(uid)) throw new AppError('VALIDATION_ERROR', 'Invalid user id.', 422);
    return uid;
  }

  router.post('/users/search', validate(searchSchema), async (req, res, next) => {
    try {
      const w = warehouse();
      const now = clock();
      const { q } = req.body as UserSearchRequest;
      const found: Rows = [];
      const seen = new Set<string>();
      const add = (rs: Rows) => {
        for (const r of rs) {
          const uid = String(r.uid);
          if (!seen.has(uid) && found.length < SEARCH_LIMIT) {
            seen.add(uid);
            found.push(r);
          }
        }
      };
      for (const s of parseSearch(q)) {
        // An email search keeps the prefix as typed too: older accounts stored mixed-case emails.
        if (s.kind === 'recent') add(await rows(w, USERS_SQL, { now, uids: [], limit: SEARCH_LIMIT }));
        if (s.kind === 'uid') add(await rows(w, USERS_SQL, { now, uids: [s.uid], limit: 1 }));
        if (s.kind === 'email') {
          // More candidates than we show: the consent filter below drops some.
          const uids = await deps.directory.searchEmailPrefix(s.prefix, EMAIL_CANDIDATES);
          // The snapshot decides who may be shown: only consenting users come back.
          if (uids.length) add(await rows(w, USERS_SQL, { now, uids, limit: SEARCH_LIMIT }));
        }
      }
      const live = found.length ? await deps.directory.consentingNow(found.map((r) => String(r.uid))) : new Set<string>();
      const shown = found.filter((r) => live.has(String(r.uid)));
      found.length = 0;
      found.push(...shown);
      const uids = found.map((r) => String(r.uid));
      const [directory, risk] = uids.length
        ? await Promise.all([deps.directory.getMany(uids), rows(w, RISK_COUNT_SQL, { uids })])
        : [new Map<string, DirectoryEntry>(), [] as Rows];
      const body: AnalyticsResponse<UserSearch> = { meta: meta(found, now, 'users_daily', null), data: { users: hitsFrom(found, directory, risk) } };
      res.status(200).json({ success: true, data: body });
    } catch (err) {
      if (!(err instanceof AppError)) logger.error('Analytics user search failed', { err: (err as Error).message });
      next(err);
    }
  });

  router.get('/users/:uid', async (req, res, next) => {
    try {
      const parsed = noQuery.safeParse(req.query);
      if (!parsed.success) throw badQuery(parsed.error);
      const uid = uidParam(req);
      const w = warehouse();
      const now = clock();
      const user = await consentingUser(w, uid, now);
      const seesIps = canReadUserText(req.staff!.role);
      const [directory, checks, health, ipRows, risk, feedback] = await Promise.all([
        deps.directory.getMany([uid]),
        rows(w, CHECKS_SQL, { now, uid, ...CHECK_PARAMS }),
        rows(w, HEALTH_SQL, { uid }),
        seesIps ? rows(w, IP_HISTORY_SQL, { now, uid, days: DRILL_DAYS, limit: IP_HISTORY_LIMIT }) : Promise.resolve(null),
        rows(w, RISK_COUNT_SQL, { uids: [uid] }),
        rows(w, FEEDBACK_SQL, { now, uid, days: DRILL_DAYS, limit: FEEDBACK_LIMIT }),
      ]);
      const entry = directory.get(uid);
      const detail = detailFrom({
        uid,
        user,
        directory: entry,
        role: entry?.role ?? null,
        checks: checks[0],
        health: health[0],
        ipRows,
        riskRows: risk,
        feedbackRows: feedback,
      });
      const body: AnalyticsResponse<UserDetail> = { meta: meta([user], now, 'users_daily + events + safety.requests', DRILL_DAYS), data: detail };
      res.status(200).json({ success: true, data: body });
    } catch (err) {
      if (!(err instanceof AppError)) logger.error('Analytics user detail failed', { err: (err as Error).message });
      next(err);
    }
  });

  router.get('/users/:uid/timeline', async (req, res, next) => {
    try {
      const parsed = timelineQuery.safeParse(req.query);
      if (!parsed.success) throw badQuery(parsed.error);
      const uid = uidParam(req);
      const cursor = parsed.data.cursor === undefined ? null : decodeCursor(parsed.data.cursor);
      if (parsed.data.cursor !== undefined && !cursor) throw new AppError('VALIDATION_ERROR', 'cursor: not a timeline cursor', 422);
      const w = warehouse();
      const now = clock();
      await consentingUser(w, uid, now);
      const page = await rows(w, TIMELINE_SQL, {
        now,
        uid,
        days: DRILL_DAYS,
        limit: TIMELINE_PAGE,
        cursor_ts: cursor?.ts ?? null,
        cursor_id: cursor?.id ?? null,
      });
      const body: AnalyticsResponse<UserTimeline> = {
        meta: { computedAt: now.toISOString(), stale: false, sqlVersion: null, window: { from: new Date(now.getTime() - DRILL_DAYS * 86_400_000).toISOString(), to: now.toISOString() }, source: 'events + safety.texts' },
        data: timelinePage(page, TIMELINE_PAGE),
      };
      res.status(200).json({ success: true, data: body });
    } catch (err) {
      if (!(err instanceof AppError)) logger.error('Analytics user timeline failed', { err: (err as Error).message });
      next(err);
    }
  });

  return router;
}
