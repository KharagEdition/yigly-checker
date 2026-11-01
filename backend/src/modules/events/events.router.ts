/**
 * POST /v1/events — product analytics from the website and the apps.
 *
 * Sign-in is optional (the website sends events before sign-in with an anonId). With a valid
 * Bearer token the events get the user's id, role, tier, group, age group and country —
 * unless the user has turned analytics consent off.
 *
 * Always answers 202 quickly; events are written to BigQuery in the background
 * (or dropped when ANALYTICS_SINK=none).
 *
 * Body:
 * {
 *   "platform": "web", "anonId": "…", "sessionId": "…", "appVersion": "1.4.0",
 *   "events": [ { "event": "screen_viewed", "screen": "editor", "ts": "2026-11-01T10:00:00Z" },
 *               { "event": "suggestion_accepted", "props": { "type": "spelling", "language": "bo" } } ]
 * }
 */
import { Router, type Request } from 'express';
import rateLimit from 'express-rate-limit';
import { validate } from '../../middleware/validate.middleware';
import { verifyAccessToken } from '../../utils/jwt';
import { analytics } from '../../analytics/analytics.service';
import { userFields } from '../../analytics/user-context';
import { eventBatchSchema, type EventBatch } from './events.schema';

const router = Router();

const MAX_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

const eventsLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many event batches.' } },
});

/** The signed-in user's uid if a valid token is sent; anonymous otherwise (never an error). */
function optionalUid(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return undefined;
  try {
    return verifyAccessToken(header.slice(7)).uid;
  } catch {
    return undefined;
  }
}

/** Keep the client's time unless it is more than a day off (bad device clocks). */
function clampTs(ts: string | undefined, now: number): string {
  if (!ts) return new Date(now).toISOString();
  const t = Date.parse(ts);
  return Math.abs(t - now) > MAX_CLOCK_SKEW_MS ? new Date(now).toISOString() : new Date(t).toISOString();
}

router.post('/', eventsLimiter, validate(eventBatchSchema), async (req, res, next) => {
  try {
    const batch = req.body as EventBatch;
    if (analytics.enabled()) {
      const user = await userFields(optionalUid(req));
      const now = Date.now();
      for (const e of batch.events) {
        analytics.track({
          ...user,
          event: e.event,
          event_id: e.eventId,
          source: 'client',
          ts: clampTs(e.ts, now),
          anon_id: batch.anonId ?? null,
          session_id: batch.sessionId ?? null,
          platform: batch.platform,
          app_version: batch.appVersion ?? null,
          os_version: batch.osVersion ?? null,
          device_model: batch.deviceModel ?? null,
          locale: batch.locale ?? null,
          screen: e.screen ?? null,
          request_id: req.id ?? null,
          props: e.props ?? null,
        });
      }
    }
    res.status(202).json({ success: true, data: { accepted: batch.events.length } });
  } catch (err) {
    next(err);
  }
});

export default router;
