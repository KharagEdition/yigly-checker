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
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { validate } from '../../middleware/validate.middleware';
import { dailyCaps, maxBodyBytes } from '../../middleware/write-caps.middleware';
import { SharedCounterStore } from '../../utils/shared-counter';
import { optionalUid } from '../../utils/optional-uid';
import { analytics } from '../../analytics/analytics.service';
import { userFields } from '../../analytics/user-context';
import { eventContextFields } from '../../safety/request-context';
import { eventBatchSchema, type EventBatch } from './events.schema';

const router = Router();

const MAX_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

const eventsLimiter = rateLimit({
  windowMs: 60_000,
  store: new SharedCounterStore('events'),
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many event batches.' } },
});

/** Keep the client's time unless it is more than a day off (bad device clocks). */
function clampTs(ts: string | undefined, now: number): string {
  if (!ts) return new Date(now).toISOString();
  const t = Date.parse(ts);
  return Math.abs(t - now) > MAX_CLOCK_SKEW_MS ? new Date(now).toISOString() : new Date(t).toISOString();
}

/**
 * Sign-in is optional, so cap what one address or account can send (security audit 2026-11-04,
 * BE-7). A full batch of 50 events is well under 64 KB.
 */
const EVENTS_MAX_BODY_BYTES = 64 * 1024;
const eventsDailyCaps = dailyCaps({
  name: 'events',
  perIp: 20_000,
  perUser: 5_000,
  global: 1_000_000,
  code: 'RATE_LIMITED',
  message: 'Too many event batches today.',
});

router.post('/', maxBodyBytes(EVENTS_MAX_BODY_BYTES), eventsLimiter, validate(eventBatchSchema), eventsDailyCaps, async (req, res, next) => {
  try {
    const batch = req.body as EventBatch;
    if (analytics.enabled()) {
      const user = await userFields(optionalUid(req));
      const now = Date.now();
      const context = eventContextFields(req, batch.clientTz);
      for (const e of batch.events) {
        analytics.track({
          ...user,
          ...context,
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
