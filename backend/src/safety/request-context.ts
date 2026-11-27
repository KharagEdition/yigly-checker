/**
 * Where a request comes from: raw IP (Express `req.ip`, which with `trust proxy 1` is the client
 * address Heroku's router puts in X-Forwarded-For), its keyed hash, location and network, the
 * User-Agent and what the client says about itself (platform, app version, time zone).
 *
 * Clients may send (all optional, validated, ignored when malformed):
 *   X-Client-Platform  web | android | ios | desktop | extension
 *   X-Client-Version   app version, e.g. 1.4.0
 *   X-Client-TZ        IANA time zone, e.g. Asia/Kolkata
 *
 * Two views of it:
 *   - requestContext(req): everything, for the locked-down `safety` dataset only.
 *   - eventContextFields(req): the coarse columns of `analytics.events` (no IP, no ASN, no full
 *     User-Agent); analytics.track drops region and city when the user has no analytics consent.
 */
import type { Request } from 'express';
import { env } from '../config/env';
import { PLATFORMS, type Platform } from '../analytics/event-names';
import { geo, normalizeIp, type IpGeo } from './geo';
import { safetyHash } from './hash';
import { userAgentFamily } from './user-agent';

export interface RequestContext extends IpGeo {
  ip: string | null;
  ip_hash: string | null;
  user_agent: string | null;
  user_agent_family: string | null;
  platform: Platform | null;
  app_version: string | null;
  client_tz: string | null;
  server_region: string;
}

/** The columns added to analytics.events (plan §4.3). */
export interface EventContextFields {
  ip_country: string | null;
  ip_region: string | null;
  ip_city: string | null;
  client_tz: string | null;
  server_region: string | null;
  user_agent_family: string | null;
}

const MAX_UA = 512;
const VERSION = /^[A-Za-z0-9_.+-]{1,30}$/;
/** IANA names: Area/Location[/Sub], plus UTC and Etc/GMT+5 style names. */
const TZ = /^[A-Za-z][A-Za-z0-9_+-]{0,30}(\/[A-Za-z0-9_+-]{1,30}){0,2}$/;
const CLIENT_PLATFORMS = new Set<string>(PLATFORMS.filter((p) => p !== 'server'));

export function validTimeZone(v: unknown): string | null {
  return typeof v === 'string' && v.length <= 64 && TZ.test(v) ? v : null;
}

function header(req: Request, name: string): string | undefined {
  const v = req.headers[name];
  return typeof v === 'string' ? v.trim() : undefined;
}

const cache = new WeakMap<Request, RequestContext>();

export function requestContext(req: Request): RequestContext {
  const hit = cache.get(req);
  if (hit) return hit;
  const ip = normalizeIp(req.ip);
  const ua = header(req, 'user-agent');
  const platform = header(req, 'x-client-platform');
  const version = header(req, 'x-client-version');
  const ctx: RequestContext = {
    ip,
    ip_hash: ip ? safetyHash('ip', ip) : null,
    ...geo.lookup(ip),
    user_agent: ua ? ua.slice(0, MAX_UA) : null,
    user_agent_family: userAgentFamily(ua),
    platform: platform && CLIENT_PLATFORMS.has(platform) ? (platform as Platform) : null,
    app_version: version && VERSION.test(version) ? version : null,
    client_tz: validTimeZone(header(req, 'x-client-tz')),
    server_region: env.SERVER_REGION,
  };
  cache.set(req, ctx);
  return ctx;
}

/** The analytics.events columns for this request. `clientTz` from an event batch wins over the header. */
export function eventContextFields(req: Request, clientTz?: string | null): EventContextFields {
  const ctx = requestContext(req);
  return {
    ip_country: ctx.ip_country,
    ip_region: ctx.ip_region,
    ip_city: ctx.ip_city,
    client_tz: validTimeZone(clientTz) ?? ctx.client_tz,
    server_region: ctx.server_region,
    user_agent_family: ctx.user_agent_family,
  };
}
