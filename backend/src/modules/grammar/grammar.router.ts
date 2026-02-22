import { Router } from 'express';
import { grammarController } from './grammar.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { userQuotaMiddleware } from '../../middleware/user-quota.middleware';
import { grammarCheckSchema } from './grammar.schema';

const router = Router();

router.post(
  '/check',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(grammarCheckSchema),
  userQuotaMiddleware,
  grammarController.check,
);

export default router;
