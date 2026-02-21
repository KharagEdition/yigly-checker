import { Router } from 'express';
import { contentController } from './content.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { sseRateLimiter } from '../../middleware/rateLimit.middleware';
import { contentGenerateSchema } from './content.schema';

const router = Router();

router.post(
  '/generate',
  sseRateLimiter,
  authMiddleware,
  validate(contentGenerateSchema),
  contentController.generate,
);

export default router;
