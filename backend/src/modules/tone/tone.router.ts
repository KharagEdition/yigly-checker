import { Router } from 'express';
import { toneController } from './tone.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { wordQuota } from '../../middleware/word-quota.middleware';
import { toneAdjustSchema } from './tone.schema';
import { requirePaidTier } from '../../middleware/tier.middleware';
import { requireActionLanguage } from '../../middleware/action-language.middleware';
import { customToneRunSchema, type CustomToneRunDto } from '../assist/ai-preferences.schema';
import { customService } from '../assist/custom.service';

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

// My tones (A4, Premium): Rewrite in one of the user's saved tones. Counts like Rewrite.
router.post(
  '/custom',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(customToneRunSchema),
  requirePaidTier('My tones'),
  requireActionLanguage('My tones'),
  wordQuota('tone'),
  async (req, res, next) => {
    try {
      const data = await customService.runTone(req.user!.uid, req.body as CustomToneRunDto, req.id || 'unknown');
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
