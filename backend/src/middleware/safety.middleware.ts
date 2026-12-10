/**
 * Writes one `safety.requests` row per API call to the AI features, the free try, sign-in and
 * event ingest (plan §4.2), after the response is sent — including refused calls (401, 429), which
 * is what abuse review needs. Mounted before the rate limiter for that reason.
 *
 * Keeps the raw IP, its network and location, the User-Agent and a keyed hash of the text — never
 * the text itself in `requests`. No-op unless SAFETY_SINK=bigquery.
 *
 * For the AI features (TEXT_FEATURES) that answered (status < 400), it also writes one
 * `safety.texts` row: the request body and the answer, AES-256-GCM encrypted (safety/text-crypto),
 * with research_ok / under_18 from the profile at that moment. Off when SAFETY_TEXT_KEY is unset.
 * Streamed content sets res.locals.safetyOutput to the full text (content.controller).
 *
 * Only the final text of a draft is kept (owner decision 2026-11-30). Clients check while the user
 * types (the rules on every pause, the AI grammar check after a longer pause), so one sentence
 * arrives as "i", "i wnat", "i wnat to go", …. Rows that carry such text go through `safety.hold`
 * (safety.service): per source, a newer version of the same draft replaces the waiting row, and only
 * the last is written (with `superseded` = how many it replaced). That covers:
 * - `safety.texts` of grammar checks (TYPING_TEXT_FEATURES; the text itself, encrypted);
 * - `safety.requests` of the rules-only quick check that answered (its `text_hash`; the call count
 *   stays visible in `superseded`). Refused quick calls (401, 429) are still one row each.
 * The other AI requests rows (billed model calls: words, model, abuse review) stay one per call; they
 * carry a hash and a length, never text.
 */
import { randomUUID } from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { safety, type SafetyRequestRow, type SafetyTextRow } from '../safety/safety.service';
import { requestContext } from '../safety/request-context';
import { safetyHash } from '../safety/hash';
import { safetyUserSnapshot, type SafetyUserSnapshot } from '../safety/user-snapshot';
import { textCrypto } from '../safety/text-crypto';
import logger from '../utils/logger';
import { optionalUid } from '../utils/optional-uid';
import { PLATFORMS, type Platform } from '../analytics/event-names';

export const SAFETY_TRACKED = /^\/v1\/(grammar|tone|translation|humanize|content|reply|assist|try|auth|events|rules|device-ai)(\/|$)/;

const VERSION = /^[A-Za-z0-9_.+-]{1,30}$/;

/**
 * AI calls whose text goes to the encrypted store. Not the rules-only quick check (/v1/grammar/quick,
 * many calls per minute while typing) and not the public free try (/v1/try, no account).
 */
export const TEXT_FEATURES = /^\/v1\/(grammar\/check(-v2)?|tone\/adjust|translation\/translate|humanize|content\/generate|reply|assist\/[a-z_]+)\/?$/;

/** AI checks that clients run on a typing pause: their text rows keep only the final draft. */
export const TYPING_TEXT_FEATURES = /^\/v1\/grammar\/check(-v2)?\/?$/;

/** The rules-only quick check (no model, called on every typing pause). */
export const QUICK_CHECK = /^\/v1\/grammar\/quick\/?$/;

/** Who is typing: the account, else the anonymous id, else the hashed IP. */
function sourceOf(uid: string | null, anonId: string | null, ipHash: string | null): string {
  return uid ? `u:${uid}` : anonId ? `a:${anonId}` : `ip:${ipHash ?? 'unknown'}`;
}

function featureOf(path: string): string {
  return path.split('/')[2] ?? 'unknown';
}

/** The answer to keep: the streamed text, else the `data` of the JSON response. */
function outputOf(res: Response, body: unknown): string | null {
  if (typeof res.locals.safetyOutput === 'string') return res.locals.safetyOutput;
  if (body === undefined) return null;
  const data = (body as { data?: unknown } | null)?.data;
  return JSON.stringify(data === undefined ? body : data);
}

function recordText(req: Request, res: Response, responseBody: unknown, requestId: string, ts: string, uid: string | null, snap: SafetyUserSnapshot, source: string): void {
  try {
    const version = textCrypto.keyVersion();
    if (!version) return; // SAFETY_TEXT_KEY missing or invalid: logged once by text-crypto
    const path = req.originalUrl.split('?')[0];
    const body = req.body as Record<string, unknown> | undefined;
    const text = requestText(body);
    const row: SafetyTextRow = {
      request_id: requestId,
      ts,
      uid,
      feature: featureOf(path),
      language: str(body?.language),
      input_enc: textCrypto.encrypt(JSON.stringify(req.body ?? null), requestId, 'input_enc'),
      output_enc: textCrypto.encrypt(outputOf(res, responseBody), requestId, 'output_enc'),
      rules_enc: null,
      ai_enc: null,
      key_version: version,
      research_ok: snap.research_ok,
      under_18: snap.under_18,
    };
    // A grammar check on a typing pause: only the final version of the draft is kept.
    if (text && TYPING_TEXT_FEATURES.test(path)) safety.hold('texts', `texts|${source}|${str(body?.mode) ?? 'grammar'}`, text, row);
    else safety.record('texts', row);
  } catch (err) {
    logger.error('Safety text record failed', { err: (err as Error).message });
  }
}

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
    const requestId = req.id ?? randomUUID();
    const keepText = req.method === 'POST' && res.statusCode < 400 && TEXT_FEATURES.test(path);

    const anonId = str(body.anonId, 64);
    const source = sourceOf(uid, anonId, ctx.ip_hash);

    void safetyUserSnapshot(uid).then((snap) => {
      if (keepText) recordText(req, res, responseBody, requestId, ts, uid, snap, source);
      const row: SafetyRequestRow = {
        request_id: requestId,
        ts,
        uid,
        anon_id: anonId,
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
      };
      // A quick check that answered: one row per draft, not per typing pause (see the note at the top).
      if (text && res.statusCode < 400 && QUICK_CHECK.test(path)) safety.hold('requests', `quick|${source}`, text, row);
      else safety.record('requests', row);
    });
  });
  next();
}
