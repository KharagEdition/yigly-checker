import { Router } from 'express';
import { toneController } from './tone.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { wordQuota } from '../../middleware/word-quota.middleware';
import { toneAdjustSchema } from './tone.schema';

const router = Router();

router.post(
  '/adjust',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(toneAdjustSchema),
  wordQuota('tone'),
  toneController.adjust,
);

export default router;
