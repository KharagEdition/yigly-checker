import { Router } from 'express';
import { grammarController } from './grammar.controller';
import { grammarV2Controller } from './grammar-v2.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { wordQuota } from '../../middleware/word-quota.middleware';
import { grammarCheckSchema } from './grammar.schema';

const router = Router();

router.post(
  '/check',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(grammarCheckSchema),
  wordQuota('grammar'),
  grammarController.check,
);

// v2 "analyze" endpoint: same request contract and corrections as /check, plus engine, summary and
// groups. STABLE: every client (web, Android, iOS, Desktop, Extension) uses it, so its response is
// a public contract; change it only in a backwards-compatible way (audit 2026-11-17, API-6).
router.post(
  '/check-v2',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(grammarCheckSchema),
  wordQuota('grammar'),
  grammarV2Controller.analyze,
);

export default router;
