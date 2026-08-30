import { Router } from 'express';
import { grammarController } from './grammar.controller';
import { grammarV2Controller } from './grammar-v2.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { grammarTokenQuota } from '../../middleware/token-quota.middleware';
import { grammarCheckSchema } from './grammar.schema';

const router = Router();

router.post(
  '/check',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(grammarCheckSchema),
  grammarTokenQuota(),
  grammarController.check,
);

// Experimental v2 "analyze" endpoint — richer response (engine + summary +
// groups), same request contract. Isolated from /check so quality iteration
// cannot break the production endpoint.
router.post(
  '/check-v2',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(grammarCheckSchema),
  grammarTokenQuota(),
  grammarV2Controller.analyze,
);

export default router;
