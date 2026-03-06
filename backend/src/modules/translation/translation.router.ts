import { Router } from 'express';
import { translationController } from './translation.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { translationTokenQuota } from '../../middleware/token-quota.middleware';
import { translationSchema } from './translation.schema';

const router = Router();

router.post(
  '/translate',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(translationSchema),
  translationTokenQuota(),
  translationController.translate,
);

export default router;
