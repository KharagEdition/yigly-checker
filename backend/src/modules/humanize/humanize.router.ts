import { Router } from 'express';
import { humanizeController } from './humanize.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { requirePaidTier } from '../../middleware/tier.middleware';
import { humanizeTokenQuota } from '../../middleware/token-quota.middleware';
import { humanizeSchema } from './humanize.schema';

const router = Router();

// Premium-only: the tier check runs before the quota reservation so free users
// are refused without spending tokens.
router.post(
  '/',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(humanizeSchema),
  requirePaidTier('The Humanizer'),
  humanizeTokenQuota(),
  humanizeController.humanize,
);

export default router;
