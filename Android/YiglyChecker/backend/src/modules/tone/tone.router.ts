import { Router } from 'express';
import { toneController } from './tone.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { toneAdjustSchema } from './tone.schema';

const router = Router();

router.post('/adjust', authMiddleware, validate(toneAdjustSchema), toneController.adjust);

export default router;
