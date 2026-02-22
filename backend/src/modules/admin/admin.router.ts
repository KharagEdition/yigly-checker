/**
 * Admin routes — protected by X-Admin-Key header (see adminMiddleware).
 * Use from Postman to inspect AI usage, adjust budget, and manage users
 * at runtime without redeploying.
 *
 *   GET    /admin/ai-usage                    — all providers' live usage + budget
 *   PATCH  /admin/ai-usage/:provider/budget   — update budget limit for a provider
 *   POST   /admin/users/:uid/block            — suspend a user account
 *   DELETE /admin/users/:uid/block            — reinstate a suspended account
 */
import { Router } from 'express';
import { z } from 'zod';
import { adminMiddleware } from '../../middleware/admin.middleware';
import { blocklistRepository } from '../../middleware/blocklist.middleware';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';

const router = Router();

router.use(adminMiddleware);

// ─── GET /admin/ai-usage ──────────────────────────────────────────────────────

router.get('/ai-usage', async (_req, res, next) => {
  try {
    const providers = await aiUsageRepository.getAllUsage();
    res.status(200).json({ success: true, data: { providers } });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /admin/ai-usage/:provider/budget ───────────────────────────────────

const updateBudgetSchema = z.object({
  budgetLimitUsd: z.number().positive('budgetLimitUsd must be a positive number'),
});

router.patch('/ai-usage/:provider/budget', async (req, res, next) => {
  try {
    const { provider } = req.params;
    const parsed = updateBudgetSchema.safeParse(req.body);

    if (!parsed.success) {
      return next(new AppError('VALIDATION_ERROR', parsed.error.errors[0].message, 400));
    }

    const { budgetLimitUsd } = parsed.data;
    await aiUsageRepository.updateBudgetLimit(provider, budgetLimitUsd);

    logger.info('Admin updated AI budget', { provider, budgetLimitUsd });
    res.status(200).json({ success: true, data: { provider, budgetLimitUsd } });
  } catch (err) {
    next(err);
  }
});

// ─── POST /admin/users/:uid/block ─────────────────────────────────────────────

const blockUserSchema = z.object({
  reason: z.string().max(200).optional(),
});

router.post('/users/:uid/block', async (req, res, next) => {
  try {
    const { uid } = req.params;
    const parsed = blockUserSchema.safeParse(req.body);
    const reason = parsed.success ? parsed.data.reason : undefined;

    await blocklistRepository.blockUser(uid, reason);
    res.status(200).json({ success: true, data: { uid, blocked: true } });
  } catch (err) {
    next(err);
  }
});

// ─── DELETE /admin/users/:uid/block ──────────────────────────────────────────

router.delete('/users/:uid/block', async (req, res, next) => {
  try {
    const { uid } = req.params;
    await blocklistRepository.unblockUser(uid);
    res.status(200).json({ success: true, data: { uid, blocked: false } });
  } catch (err) {
    next(err);
  }
});

export default router;
