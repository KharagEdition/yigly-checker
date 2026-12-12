/**
 * Dashboard screens (plan §7): `GET /v1/admin/analytics/<screen>`. Mounted by
 * analytics-admin.router.ts behind staffAuth. Response shapes are in ./contract.ts.
 *
 * Each screen reads its pre-computed agg_* table with one fixed query. URL filters are checked by
 * Zod (unknown parameters → 422) and reach BigQuery only as @parameters, or filter rows in
 * TypeScript. Answers are cached in memory for CACHE_TTL_MS: the tables change hourly, and the
 * cache keeps BigQuery reads low.
 *
 *   GET /overview?days=                                    KPIs + attention list
 *   GET /funnel?days=&platform=&country=&source=&week=    people per step
 *   GET /retention?platform=&country=&source=&week=       weekly sign-up cohorts
 *   GET /health?limit=                                     explainable churn risk, lowest score first
 *   GET /rules-vs-ai?days=&language=                       rule quality vs the AI
 *   GET /who-where?days=                                   stated vs IP country, demographics, latency
 *   GET /bots?limit=                                       bot / abuse flags (owner/admin only)
 *   GET /usage?days=                                       usage, estimated cost, users near their limit
 *   GET /errors?days=                                      client errors, AI failures, 5xx
 *   GET /payments?days=                                    payment client events (no billing yet)
 *   GET /visit-sources?days=&channel=                      website visits by channel, source, landing page
 *   GET /speed?days=&by=                                   server and AI speed, providers, hedging, streaming
 *   GET /after-slow?days=                                  what people do after slow or failed answers
 */
import { Router, type Request } from 'express';
import { z } from 'zod';
import { AppError } from '../../middleware/error.middleware';
import { requireStaffRole } from '../../middleware/staff-auth.middleware';
import { TEXT_READER_ROLES } from '../../domain/access';
import type { ParamType, ParamValue, Warehouse } from '../../analytics/warehouse/warehouse';
import { calculateCostUsd } from '../../providers/ai/ai.pricing';
import {
  botsFrom,
  errorsFrom,
  funnelFrom,
  healthFrom,
  overviewFrom,
  paymentsFrom,
  retentionFrom,
  rulesVsAiFrom,
  usageFrom,
  visitSourcesFrom,
  whoWhereFrom,
} from '../../analytics/agg/screens';
import { VISIT_CHANNELS } from '../../analytics/agg/visit-sources';
import { afterSlowFrom, speedFrom, SPEED_DIMS } from '../../analytics/agg/speed';
import logger from '../../utils/logger';
import type { SpeedDim, VisitChannel } from './contract';

export const CACHE_TTL_MS = 5 * 60_000;
/** Most distinct filter sets kept; the oldest goes first. */
export const CACHE_MAX_ENTRIES = 200;

const days = z.coerce
  .number()
  .int()
  .refine((d) => d === 7 || d === 28 || d === 90, 'days must be 7, 28 or 90')
  .default(28);
const code = (re: RegExp, msg: string) => z.string().regex(re, msg).optional();
const platform = z.enum(['web', 'android', 'ios', 'desktop', 'extension', 'server']).optional();
const country = code(/^[A-Z]{2}$/, 'Country is a 2-letter code');
const source = code(/^[A-Za-z0-9_.:-]{1,64}$/, 'Unknown source');
const week = code(/^\d{4}-\d{2}-\d{2}$/, 'Week is YYYY-MM-DD (Monday)');
const language = code(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/, 'Unknown language');
const limit = z.coerce.number().int().min(1).max(200).default(100);
const channel = z.enum(VISIT_CHANNELS as [string, ...string[]]).optional();
const by = z.enum(SPEED_DIMS as [string, ...string[]]).default('task');

export const QUERY_SCHEMAS = {
  overview: z.object({ days }).strict(),
  funnel: z.object({ days, platform, country, source, week }).strict(),
  retention: z.object({ platform, country, source, week }).strict(),
  health: z.object({ limit }).strict(),
  rulesVsAi: z.object({ days, language }).strict(),
  whoWhere: z.object({ days }).strict(),
  bots: z.object({ limit }).strict(),
  usage: z.object({ days }).strict(),
  errors: z.object({ days }).strict(),
  payments: z.object({ days }).strict(),
  visitSources: z.object({ days, channel }).strict(),
  speed: z.object({ days, by }).strict(),
  afterSlow: z.object({ days }).strict(),
};

/** The fixed SQL of each screen. Values only as @parameters; tables only as {{placeholders}}. */
export const SCREEN_SQL = {
  overviewKpis: `SELECT day, metric, value, computed_at, sql_version FROM {{agg_kpis_daily}}
WHERE day >= DATE_SUB(DATE(@now), INTERVAL @span DAY)`,
  overviewAttention: `SELECT item, rank, computed_at, sql_version FROM {{agg_attention}} ORDER BY rank`,
  funnel: `SELECT * FROM {{agg_funnel}} WHERE week >= DATE_SUB(DATE(@now), INTERVAL @days DAY)`,
  retention: `SELECT * FROM {{agg_retention}}`,
  health: `SELECT * FROM {{agg_health}} ORDER BY score ASC, uid LIMIT @limit`,
  rulesVsAi: `SELECT * FROM {{agg_rules_vs_ai}}
WHERE day >= DATE_SUB(DATE(@now), INTERVAL @days DAY)
  AND (@language IS NULL OR language = @language)`,
  whoWhere: `SELECT * FROM {{agg_who_where}} WHERE window_days = @days`,
  bots: `SELECT * FROM {{safety_agg_risk}} ORDER BY score DESC, subject LIMIT @limit`,
  usage: `SELECT * FROM {{agg_usage}}
WHERE kind IN ('heavy', 'plan_users') OR day >= DATE_SUB(DATE(@now), INTERVAL @days DAY)`,
  errors: `SELECT * FROM {{agg_errors}}
WHERE window_days = @days OR (kind = 'daily' AND day >= DATE_SUB(DATE(@now), INTERVAL @days DAY))`,
  payments: `SELECT * FROM {{agg_usage}}
WHERE kind = 'payment' AND day >= DATE_SUB(DATE(@now), INTERVAL @days DAY)`,
  visitSources: `SELECT * FROM {{agg_visit_sources}} WHERE day >= DATE_SUB(DATE(@now), INTERVAL @days DAY)`,
  // Daily rows of the chosen breakdown only (and "all"): the table also holds every other one.
  speed: `SELECT * FROM {{agg_speed}}
WHERE (kind = 'daily' AND day >= DATE_SUB(DATE(@now), INTERVAL @days DAY) AND dim IN ('all', @by))
   OR (kind != 'daily' AND window_days = @days)`,
  afterSlow: `SELECT * FROM {{agg_after_slow}} WHERE window_days = @days`,
} as const;

/** Types BigQuery cannot infer from a null value. */
const NULLABLE: Record<string, ParamType> = { language: 'STRING' };

/** Cost estimate from the price list: input ≈ output tokens. Null for models without a price. */
export function estimateCostUsd(model: string, tokens: number): number | null {
  const cost = calculateCostUsd(model, tokens, tokens);
  return cost > 0 ? Math.round(cost * 100) / 100 : null;
}

type Rows = Record<string, unknown>[];

export function isMissingTable(err: unknown): boolean {
  const e = err as { code?: number; message?: string };
  return e.code === 404 || /Not found: Table/i.test(e.message ?? '');
}

export interface ScreensDeps {
  getWarehouse: () => Warehouse | null;
  /** Whether an account is suspended (bots screen); IPs are never in the blocklist. */
  isBlocked: (uid: string) => Promise<boolean>;
  clock?: () => Date;
}

export function createScreensRouter(deps: ScreensDeps): Router {
  const router = Router();
  const clock = deps.clock ?? (() => new Date());
  const cache = new Map<string, { at: number; body: unknown }>();

  /** Runs one screen query. A table the job has not created yet reads as no rows. */
  async function rows(w: Warehouse, sql: string, params: Record<string, ParamValue>): Promise<Rows> {
    const types = Object.fromEntries(Object.keys(params).filter((k) => k in NULLABLE).map((k) => [k, NULLABLE[k]]));
    try {
      return await w.query({ sql, params, types });
    } catch (err) {
      if (isMissingTable(err)) return [];
      throw err;
    }
  }

  function screen<S extends z.ZodTypeAny>(path: string, schema: S, build: (w: Warehouse, q: z.infer<S>, now: Date) => Promise<unknown>) {
    router.get(path, async (req: Request, res, next) => {
      try {
        const parsed = schema.safeParse(req.query);
        if (!parsed.success) {
          const msg = parsed.error.errors.map((e) => `${e.path.join('.') || 'query'}: ${e.message}`).join('; ');
          throw new AppError('VALIDATION_ERROR', msg, 422);
        }
        const w = deps.getWarehouse();
        if (!w) throw new AppError('ANALYTICS_UNAVAILABLE', 'BigQuery is not configured on this backend.', 503);
        const key = `${path}?${JSON.stringify(parsed.data)}`;
        const hit = cache.get(key);
        if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
          res.status(200).json({ success: true, data: hit.body });
          return;
        }
        const body = await build(w, parsed.data, clock());
        cache.delete(key);
        cache.set(key, { at: Date.now(), body });
        while (cache.size > CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
        res.status(200).json({ success: true, data: body });
      } catch (err) {
        if (!(err instanceof AppError)) logger.error('Analytics screen failed', { path, err: (err as Error).message });
        next(err);
      }
    });
  }

  screen('/overview', QUERY_SCHEMAS.overview, async (w, q, now) => {
    const [kpis, attention] = await Promise.all([
      // Two windows: the KPI window and the one before it (its baseline).
      rows(w, SCREEN_SQL.overviewKpis, { now, span: q.days * 2 + 2 }),
      rows(w, SCREEN_SQL.overviewAttention, {}),
    ]);
    return overviewFrom(kpis, attention, q.days, now);
  });

  screen('/funnel', QUERY_SCHEMAS.funnel, async (w, q, now) => funnelFrom(await rows(w, SCREEN_SQL.funnel, { now, days: q.days }), q, q.days, now));

  screen('/retention', QUERY_SCHEMAS.retention, async (w, q, now) => retentionFrom(await rows(w, SCREEN_SQL.retention, {}), q, now));

  screen('/health', QUERY_SCHEMAS.health, async (w, q, now) => healthFrom(await rows(w, SCREEN_SQL.health, { limit: q.limit }), now));

  screen('/rules-vs-ai', QUERY_SCHEMAS.rulesVsAi, async (w, q, now) =>
    rulesVsAiFrom(await rows(w, SCREEN_SQL.rulesVsAi, { now, days: q.days, language: q.language ?? null }), q.days, now),
  );

  screen('/who-where', QUERY_SCHEMAS.whoWhere, async (w, q, now) => whoWhereFrom(await rows(w, SCREEN_SQL.whoWhere, { days: q.days }), q.days, now));

  // Bots name accounts without analytics consent (safety layer): owner/admin only.
  router.use('/bots', requireStaffRole(TEXT_READER_ROLES));
  screen('/bots', QUERY_SCHEMAS.bots, async (w, q, now) => {
    const subjects = await rows(w, SCREEN_SQL.bots, { limit: q.limit });
    const blocked = new Set<string>();
    for (const r of subjects) {
      const id = String((r.subject as string | undefined) ?? '');
      if (r.kind === 'account' && id && (await deps.isBlocked(id))) blocked.add(id);
    }
    return botsFrom(subjects, (kind, id) => kind === 'account' && blocked.has(id), now);
  });

  screen('/usage', QUERY_SCHEMAS.usage, async (w, q, now) => usageFrom(await rows(w, SCREEN_SQL.usage, { now, days: q.days }), q.days, estimateCostUsd, now));

  screen('/errors', QUERY_SCHEMAS.errors, async (w, q, now) => errorsFrom(await rows(w, SCREEN_SQL.errors, { now, days: q.days }), q.days, now));

  screen('/payments', QUERY_SCHEMAS.payments, async (w, q, now) => paymentsFrom(await rows(w, SCREEN_SQL.payments, { now, days: q.days }), q.days, now));

  // Counts only: the channel filter is applied in TypeScript, so one query serves every channel.
  screen('/visit-sources', QUERY_SCHEMAS.visitSources, async (w, q, now) =>
    visitSourcesFrom(await rows(w, SCREEN_SQL.visitSources, { now, days: q.days }), { days: q.days, channel: q.channel as VisitChannel | undefined }, now),
  );

  screen('/speed', QUERY_SCHEMAS.speed, async (w, q, now) =>
    speedFrom(await rows(w, SCREEN_SQL.speed, { now, days: q.days, by: q.by }), q.days, q.by as SpeedDim, now),
  );

  screen('/after-slow', QUERY_SCHEMAS.afterSlow, async (w, q, now) => afterSlowFrom(await rows(w, SCREEN_SQL.afterSlow, { days: q.days }), q.days, now));

  return router;
}
