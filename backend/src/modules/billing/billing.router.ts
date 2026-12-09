/**
 * Billing routes — Google Play subscriptions (docs/billing/PLAY-BILLING-POLICY.md).
 *
 *   POST /v1/billing/play/verify  (signed in)  { purchaseToken }  → check with Google, set Premium
 *   POST /v1/billing/play/rtdn?token=<GOOGLE_PLAY_RTDN_TOKEN>      Pub/Sub push of Google's
 *        Real-time Developer Notifications (renewal, cancel, grace period, hold, refund)
 *
 * The notification route trusts nothing in the message: it only names a purchase, which is then
 * looked up with Google. The secret in the push URL stops strangers from making us call Google.
 *
 * Off by default: app.ts mounts this router only when PLAY_BILLING_ENABLED is 'true'.
 */
import { Router, type Request } from 'express';
import { timingSafeEqual, createHash } from 'crypto';
import { z } from 'zod';
import { authMiddleware } from '../../middleware/auth.middleware';
import rateLimit from 'express-rate-limit';
import { SharedCounterStore } from '../../utils/shared-counter';
import { validate } from '../../middleware/validate.middleware';
import { AppError } from '../../middleware/error.middleware';
import { env } from '../../config/env';
import { parseDeveloperNotification } from '../../domain/play-subscription';
import { createPlayApi, parseServiceAccountKey } from '../../providers/google-play/play-api';
import { accessService } from '../../services/access.service';
import logger from '../../utils/logger';
import { createPlayBillingService, type PlayBillingService } from './play-billing.service';

/**
 * Each verify asks Google, so it gets its own small budget per account: enough for buying, Restore and
 * the check on start, not enough to spend the shared Play API quota.
 */
export const verifyRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  store: new SharedCounterStore('billing-verify'),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.uid ?? req.ip ?? 'unknown',
  message: {
    success: false,
    error: { code: 'USER_RATE_LIMIT_EXCEEDED', message: 'Too many purchase checks. Please try again later.', statusCode: 429 },
  },
});

export const verifyPurchaseSchema = z.object({
  // Play tokens are long opaque strings of letters, digits and . _ -; nothing else is accepted.
  purchaseToken: z.string().min(10).max(1000).regex(/^[A-Za-z0-9._-]+$/, 'not a Play purchase token'),
});

/** Constant-time comparison of the push URL's secret (hashing first makes the lengths equal). */
export function sameSecret(given: unknown, expected: string): boolean {
  if (typeof given !== 'string' || !given) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export function createBillingRouter(service: PlayBillingService, rtdnToken: string | undefined): Router {
  const router = Router();

  router.post('/play/verify', authMiddleware, verifyRateLimiter, validate(verifyPurchaseSchema), async (req, res, next) => {
    try {
      const uid = req.user!.uid;
      const result = await service.verify(uid, (req.body as { purchaseToken: string }).purchaseToken);
      const access = await accessService.getAccess(uid);
      res.status(200).json({ success: true, data: { ...result, plan: access.plan } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/play/rtdn', async (req: Request, res, next) => {
    try {
      // Not set up, or the wrong secret: answer as if the route did not exist.
      if (!rtdnToken || !sameSecret(req.query.token, rtdnToken)) {
        throw new AppError('NOT_FOUND', `Route ${req.method} ${req.path} not found.`, 404);
      }
      const data = (req.body as { message?: { data?: unknown } } | undefined)?.message?.data;
      const notification = parseDeveloperNotification(data);
      if (!notification) {
        // Acknowledge what we cannot read, so Pub/Sub does not resend it forever.
        logger.warn('Play notification not understood; acknowledged');
        res.status(204).end();
        return;
      }
      const outcome = await service.handleNotification(notification);
      logger.info('Play notification', { outcome, type: notification.notificationType });
      res.status(204).end();
    } catch (err) {
      if (err instanceof AppError) return next(err);
      // Anything else (Firestore busy, a bug) becomes a plain 503 so Pub/Sub retries, and so the
      // error logger never sees this request: its query string holds the push secret.
      logger.error('Play notification failed', { err: (err as Error).message });
      next(new AppError('BILLING_UNAVAILABLE', 'Try again later.', 503));
    }
  });

  return router;
}

function defaultService(): PlayBillingService {
  const key = parseServiceAccountKey(env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
  if (env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON && !key) {
    logger.error('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is set but is not a service-account key; Play billing is off');
  }
  return createPlayBillingService({
    api: key ? createPlayApi({ packageName: env.GOOGLE_PLAY_PACKAGE_NAME, key }) : null,
    packageName: env.GOOGLE_PLAY_PACKAGE_NAME,
    productIds: env.GOOGLE_PLAY_PREMIUM_PRODUCT_IDS.split(',').map((s) => s.trim()).filter(Boolean),
    allowTestPurchases: env.GOOGLE_PLAY_ALLOW_TEST_PURCHASES,
    onUserChanged: (uid) => accessService.invalidate(uid),
  });
}

export default createBillingRouter(defaultService(), env.GOOGLE_PLAY_RTDN_TOKEN);
