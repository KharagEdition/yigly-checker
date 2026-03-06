import { Router } from 'express';
import { contentController } from './content.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { sseRateLimiter, userRateLimiter } from '../../middleware/rateLimit.middleware';
import { contentTokenQuota } from '../../middleware/token-quota.middleware';
import { contentGenerateSchema } from './content.schema';

const router = Router();

router.post(
  '/generate',
  sseRateLimiter,
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(contentGenerateSchema),
  contentTokenQuota(),
  contentController.generate,
);

export default router;
