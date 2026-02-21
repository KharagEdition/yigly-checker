import { Router } from 'express';
import { translationController } from './translation.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { translationSchema } from './translation.schema';

const router = Router();

router.post('/translate', authMiddleware, validate(translationSchema), translationController.translate);

export default router;
