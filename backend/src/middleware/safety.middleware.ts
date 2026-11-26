/**
 * Writes one `safety.requests` row per API call to the AI features, the free try, sign-in and
 * event ingest (plan §4.2), after the response is sent — including refused calls (401, 429), which
 * is what abuse review needs. Mounted before the rate limiter for that reason.
 *
 * Keeps the raw IP, its network and location, the User-Agent and a keyed hash of the text — never
 * the text itself (the encrypted text store is separate). No-op unless SAFETY_SINK=bigquery.
 */
import { randomUUID } from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { safety } from '../safety/safety.service';
import { requestContext } from '../safety/request-context';
import { safetyHash } from '../safety/hash';
import { safetyUserSnapshot } from '../safety/user-snapshot';
import { optionalUid } from '../utils/optional-uid';
import { PLATFORMS, type Platform } from '../analytics/event-names';

export const SAFETY_TRACKED = /^\/v1\/(grammar|tone|translation|humanize|content|try|auth|events)(\/|$)/;

const VERSION = /^[A-Za-z0-9_.+-]{1,30}$/;

function str(v: unknown, max = 40): string | null {
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : null;
}

/** The text the user sent, under the field name the feature uses. */
export function requestText(body: unknown): string | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const t = b.text ?? b.prompt ?? b.content;
  return typeof t === 'string' ? t : null;
}

function aiMeta(res: Response, body: unknown): { model: string | null; provider: string | null; fallback: string | null } {
  const data = (body as { data?: { meta?: { model?: unknown; provider?: unknown }; fallback?: unknown } } | undefined)?.data;
  const meta = (res.locals.aiMeta as { model?: unknown; provider?: unknown } | undefined) ?? data?.meta;
  return { model: str(meta?.model), provider: str(meta?.provider), fallback: str(data?.fallback) };
}

export function safetyRequests(req: Request, res: Response, next: NextFunction): void {
  const path = req.originalUrl.split('?')[0];
  if (req.method === 'OPTIONS' || !SAFETY_TRACKED.test(path) || !safety.enabled()) return next();

  const started = Date.now();
  const ts = new Date(started).toISOString();
  let responseBody: unknown;
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    responseBody = body;
    return json(body);
  };

  res.on('finish', () => {
    const ctx = requestContext(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = requestText(body);
    const uid = req.user?.uid ?? (res.locals.safetyUid as string | undefined) ?? optionalUid(req) ?? null;
    const bodyPlatform = str(body.platform, 20);
    const platform: Platform | null =
      ctx.platform ?? (bodyPlatform && bodyPlatform !== 'server' && (PLATFORMS as readonly string[]).includes(bodyPlatform) ? (bodyPlatform as Platform) : null);
    const bodyVersion = str(body.appVersion, 30);
    const meta = aiMeta(res, responseBody);
    const latency = Date.now() - started;

    void safetyUserSnapshot(uid).then((snap) =>
      safety.record('requests', {
        request_id: req.id ?? randomUUID(),
        ts,
        uid,
        anon_id: str(body.anonId, 64),
        ip: ctx.ip,
        ip_hash: ctx.ip_hash,
        ip_country: ctx.ip_country,
        ip_region: ctx.ip_region,
        ip_city: ctx.ip_city,
        asn: ctx.asn,
        asn_org: ctx.asn_org,
        is_datacenter: ctx.is_datacenter,
        user_agent: ctx.user_agent,
        platform,
        app_version: ctx.app_version ?? (bodyVersion && VERSION.test(bodyVersion) ? bodyVersion : null),
        client_tz: ctx.client_tz,
        server_region: ctx.server_region,
        method: req.method,
        endpoint: path.slice(0, 120),
        status: res.statusCode,
        latency_ms: latency,
        words_charged: typeof res.locals.wordsCharged === 'number' ? res.locals.wordsCharged : null,
        text_chars: text?.length ?? null,
        text_hash: text ? safetyHash('text', text) : null,
        language: str(body.language),
        model: meta.model,
        provider: meta.provider,
        fallback: meta.fallback,
        consent_analytics: snap.analytics,
        consent_research: snap.research,
        age_group: snap.age_group,
      }),
    );
  });
  next();
}
