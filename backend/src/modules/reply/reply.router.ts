import { Router } from 'express';
import { replyController } from './reply.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { wordQuota } from '../../middleware/word-quota.middleware';
import { requireActionLanguage } from '../../middleware/action-language.middleware';
import { replySchema } from './reply.schema';

const router = Router();

// Every plan; counts against the extra-tools words (words.extras) like Rewrite. Tibetan is refused
// before any words are charged until its prompt is reviewed (AI_ACTIONS_TIBETAN_ENABLED).
router.post(
  '/',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(replySchema),
  requireActionLanguage('Reply'),
  wordQuota('reply'),
  replyController.reply,
);

export default router;
