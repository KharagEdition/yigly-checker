/**
 * Dev-only routes — NEVER loaded in production.
 * Provides a frictionless way to get a test JWT without Firebase.
 */
import { Router } from 'express';
import { z } from 'zod';
import { createTokenPair } from '../../utils/jwt';
import logger from '../../utils/logger';

const router = Router();

const devTokenSchema = z.object({
  uid: z.string().min(1).default('dev-user-001'),
  email: z.string().email().default('dev@yiglychecker.com'),
  name: z.string().min(1).default('Dev Tester'),
  picture: z.string().default('https://example.com/photo.jpg'),
});

router.post('/token', (req, res) => {
  const parsed = devTokenSchema.safeParse(req.body);
  const payload = parsed.success ? parsed.data : devTokenSchema.parse({});

  const tokens = createTokenPair(payload);

  logger.warn('Dev token issued', { uid: payload.uid, email: payload.email });

  res.status(200).json({
    success: true,
    data: {
      ...tokens,
      user: payload,
      expiresIn: '1h',
      warning: 'DEV ONLY — never expose this endpoint in production',
    },
  });
});

export default router;
