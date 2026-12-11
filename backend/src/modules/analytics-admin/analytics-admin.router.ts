/**
 * Analytics dashboard API — `/v1/admin/analytics/*` (plan §7, §10 steps 11–12).
 *
 * Signed in with a staff Firebase ID token (staffAuth: role analyst, admin or owner); never the
 * X-Admin-Key. Response shapes: ./contract.ts (imported by the dashboard in Analytics/).
 *
 *   GET  /me                          — who is signed in and what they may do
 *   POST /users/search, GET /users/:uid, GET /users/:uid/timeline — one user's drill-down (users.router.ts)
 *   POST /users/:uid/texts/:requestId/reveal — one user's decrypted text; owner/admin, reason required, audited
 *   GET  /overview, /funnel, /retention, /health, /rules-vs-ai, /who-where, /bots, /usage, /errors,
 *        /payments, /visit-sources — the dashboard screens (screens.router.ts)
 *
 * Limits (on top of the /v1 per-IP limit): 10 bad tokens (401) per minute per IP, 60 requests per
 * minute per staff account, 20 text reads per hour per staff account. Counted in Redis when it is
 * connected (utils/shared-counter.ts).
 */
import { Router, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { SharedCounterStore } from '../../utils/shared-counter';
import { canReadUserText, TEXT_READER_ROLES } from '../../domain/access';
import { requireStaffRole, staffAuth as defaultStaffAuth } from '../../middleware/staff-auth.middleware';
import { validate } from '../../middleware/validate.middleware';
import { AppError } from '../../middleware/error.middleware';
import { auditRepository } from '../../repositories/audit.repository';
import logger from '../../utils/logger';
import type { RevealTextRequest, StaffMe } from './contract';
import { readSafetyText } from './text-reader';
import { createScreensRouter, type ScreensDeps } from './screens.router';
import { createUsersRouter, type UsersDeps } from './users.router';
import { getWarehouse } from '../../analytics/warehouse/bigquery-port';

export const ANALYTICS_FAILED_AUTH_PER_MINUTE = 10;
export const ANALYTICS_REQUESTS_PER_MINUTE = 60;
export const ANALYTICS_TEXT_READS_PER_HOUR = 20;

function limitMessage(message: string) {
  return { success: false, error: { code: 'RATE_LIMIT_EXCEEDED', message, statusCode: 429 } };
}

const staffKey = (req: Request): string => req.staff?.uid ?? req.ip ?? 'unknown';

/** Request ids are UUIDs or similar short tokens, Firebase uids 1–128 safe characters; nothing else reaches the text store. */
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
const UID = /^[A-Za-z0-9_-]{1,128}$/;

export const textReadSchema = z
  .object({ reason: z.string().trim().min(10, 'Give a reason of at least 10 characters.').max(500) })
  .strict();

type Handler = (req: Request, res: Response, next: NextFunction) => void | Promise<void>;

/** Built by a function so tests can pass a staffAuth that never calls Firebase. */
const defaultScreensDeps: ScreensDeps = {
  getWarehouse,
  async isBlocked(uid) {
    const { blocklistRepository } = await import('../../repositories/blocklist.repository');
    return blocklistRepository.isBlocked(uid);
  },
};

const defaultUsersDeps: UsersDeps = {
  getWarehouse,
  directory: {
    async getMany(uids) {
      const { firestoreUserDirectory } = await import('./user-directory');
      return firestoreUserDirectory.getMany(uids);
    },
    async searchEmailPrefix(prefix, limit) {
      const { firestoreUserDirectory } = await import('./user-directory');
      return firestoreUserDirectory.searchEmailPrefix(prefix, limit);
    },
    async consentingNow(uids) {
      const { firestoreUserDirectory } = await import('./user-directory');
      return firestoreUserDirectory.consentingNow(uids);
    },
  },
};

export function createAnalyticsAdminRouter(
  staffAuth: Handler = defaultStaffAuth,
  screensDeps: ScreensDeps = defaultScreensDeps,
  usersDeps: UsersDeps = defaultUsersDeps,
): Router {
  const router = Router();

  router.use(
    rateLimit({
      windowMs: 60_000,
      max: ANALYTICS_FAILED_AUTH_PER_MINUTE,
      store: new SharedCounterStore('analytics-auth'),
      skipSuccessfulRequests: true,
      // Only bad tokens count: a 403 (wrong role, analyst on a text read) is not a guess.
      requestWasSuccessful: (_req, res) => res.statusCode !== 401,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: limitMessage('Too many failed sign-ins. Try again in a minute.'),
    }),
  );
  router.use(staffAuth);
  router.use(
    rateLimit({
      windowMs: 60_000,
      max: ANALYTICS_REQUESTS_PER_MINUTE,
      store: new SharedCounterStore('analytics'),
      keyGenerator: staffKey,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: limitMessage(`Too many analytics requests. Limit: ${ANALYTICS_REQUESTS_PER_MINUTE} per minute.`),
    }),
  );
  // Dashboard data is about people: never cached by a browser or proxy.
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/me', (req, res) => {
    const staff = req.staff!;
    const me: StaffMe = {
      uid: staff.uid,
      email: staff.email,
      role: staff.role,
      canRevealText: canReadUserText(staff.role),
    };
    res.status(200).json({ success: true, data: me });
  });

  router.post(
    '/users/:uid/texts/:requestId/reveal',
    requireStaffRole(TEXT_READER_ROLES),
    rateLimit({
      windowMs: 3_600_000,
      max: ANALYTICS_TEXT_READS_PER_HOUR,
      store: new SharedCounterStore('analytics-text'),
      keyGenerator: staffKey,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: limitMessage(`Too many text reads. Limit: ${ANALYTICS_TEXT_READS_PER_HOUR} per hour.`),
    }),
    validate(textReadSchema),
    async (req, res, next) => {
      try {
        const requestId = String(req.params.requestId);
        const uid = String(req.params.uid);
        if (!REQUEST_ID.test(requestId) || !UID.test(uid)) throw new AppError('VALIDATION_ERROR', 'Invalid user or request id.', 422);
        const { reason } = req.body as RevealTextRequest;
        const staff = req.staff!;

        // The audit entry is written before the text is read; if it cannot be written, no read.
        try {
          await auditRepository.recordOrThrow({
            actor: staff.uid,
            action: 'safety_text.read',
            targetType: 'safety_text',
            targetId: requestId,
            reason,
            after: { role: staff.role, uid },
          });
        } catch (err) {
          logger.error('Text read refused: audit log write failed', { err: (err as Error).message });
          throw new AppError('AUDIT_UNAVAILABLE', 'Could not record the read in the audit log; nothing was read.', 503);
        }

        const text = await readSafetyText({ uid, requestId, actorUid: staff.uid, reason });
        if (!text) throw new AppError('NOT_FOUND', 'No stored text for this request.', 404);
        res.status(200).json({ success: true, data: text });
      } catch (err) {
        next(err);
      }
    },
  );

  router.use(createUsersRouter(usersDeps));
  router.use(createScreensRouter(screensDeps));

  return router;
}

export default createAnalyticsAdminRouter();
