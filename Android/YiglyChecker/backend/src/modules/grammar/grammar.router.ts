import { Router } from 'express';
import { grammarController } from './grammar.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { grammarCheckSchema } from './grammar.schema';

const router = Router();

router.post('/check', authMiddleware, validate(grammarCheckSchema), grammarController.check);

export default router;
