/**
 * Referral routes (plan item B3, docs/billing/REFERRAL.md). Both need sign-in.
 *
 *   GET  /v1/referral        → { code, link, days, rewarded, daysEarned, maxRewards, limitReached, claimed, canClaim }
 *   POST /v1/referral/claim  { code, device } → { days, premiumUntil, plan }
 *
 * `device` is a one-way hash the app makes from the phone's Android ID (64 hex characters); the
 * server hashes it again with its own key before storing it.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authMiddleware } from '../../middleware/auth.middleware';
import { validate } from '../../middleware/validate.middleware';
import { AppError } from '../../middleware/error.middleware';
import { SharedCounterStore } from '../../utils/shared-counter';
import { env } from '../../config/env';
import { firebaseAuth } from '../../config/firebase';
import { normalizeCode } from '../../domain/referral';
import { safetyHash } from '../../safety/hash';
import { blocklistRepository } from '../../repositories/blocklist.repository';
import { accessService } from '../../services/access.service';
import logger from '../../utils/logger';
import { createReferralService, type ReferralService } from './referral.service';

/** Guessing codes costs a claim each: 10 an hour per account is plenty for a person typing one. */
export const claimRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  store: new SharedCounterStore('referral-claim'),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.uid ?? req.ip ?? 'unknown',
  message: {
    success: false,
    error: { code: 'USER_RATE_LIMIT_EXCEEDED', message: 'Too many tries. Please try again later.', statusCode: 429 },
  },
});

export const claimSchema = z.object({
  code: z.string().min(1).max(32),
  device: z.string().regex(/^[0-9a-f]{64}$/, 'device must be 64 lowercase hex characters'),
});

export function createReferralRouter(service: ReferralService, enabled: boolean): Router {
  const router = Router();

  router.use((_req, _res, next) => {
    if (!enabled) return next(new AppError('REFERRAL_OFF', 'Invites are not available right now.', 503));
    next();
  });

  router.get('/', authMiddleware, async (req, res, next) => {
    try {
      res.status(200).json({ success: true, data: await service.get(req.user!.uid) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/claim', authMiddleware, claimRateLimiter, validate(claimSchema), async (req, res, next) => {
    try {
      const uid = req.user!.uid;
      const body = req.body as { code: string; device: string };
      const code = normalizeCode(body.code);
      if (!code) throw new AppError('REFERRAL_CODE_NOT_FOUND', 'This invite code was not found. Check it and try again.', 404);
      const result = await service.claim(uid, code, body.device);
      // The days are given; a failure to read the plan must not turn that into an error.
      const plan = await accessService.getAccess(uid).then((a) => a.plan, () => null);
      res.status(200).json({ success: true, data: { ...result, plan } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

/**
 * Verified: the user doc says so (written at sign-in from Firebase's token; Google sign-in is
 * verified). A user who verified after signing in is checked again with Firebase Auth.
 */
async function isVerified(uid: string, user: Record<string, unknown>): Promise<boolean> {
  if (user.emailVerified === true) return true;
  try {
    return (await firebaseAuth.getUser(uid)).emailVerified === true;
  } catch (err) {
    logger.warn('Referral: could not read the account from Firebase Auth', { err: (err as Error).message });
    return false;
  }
}

/** The blocklist fails open elsewhere; a referral fails closed (no reward when it cannot tell). */
async function isBlocked(uid: string): Promise<boolean> {
  try {
    return await blocklistRepository.isBlocked(uid);
  } catch {
    return true;
  }
}

function defaultService(): ReferralService {
  return createReferralService({
    limits: {
      days: env.REFERRAL_DAYS,
      maxAccountAgeDays: env.REFERRAL_MAX_ACCOUNT_AGE_DAYS,
      maxRewards: env.REFERRAL_MAX_REWARDS,
      maxRewardsPerDay: env.REFERRAL_MAX_REWARDS_PER_DAY,
    },
    packageName: env.GOOGLE_PLAY_PACKAGE_NAME,
    hashDevice: (device) => safetyHash('device', device),
    hashPerson: (key) => safetyHash('email', key),
    isBlocked,
    isVerified,
    onUserChanged: (uid) => accessService.invalidate(uid),
  });
}

export default createReferralRouter(defaultService(), env.REFERRAL_ENABLED);
