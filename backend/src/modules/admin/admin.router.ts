/**
 * Admin routes — protected by X-Admin-Key header (see adminMiddleware).
 * Use these from Postman to inspect AI usage and adjust the budget limit
 * at runtime without redeploying.
 *
 *   GET   /admin/ai-usage                          — all providers' usage + budget
 *   PATCH /admin/ai-usage/:provider/budget         — update budget limit for a provider
 */
import { Router } from 'express';
import { z } from 'zod';
import { adminMiddleware } from '../../middleware/admin.middleware';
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
      return next(
        new AppError('VALIDATION_ERROR', parsed.error.errors[0].message, 400),
      );
    }

    const { budgetLimitUsd } = parsed.data;

    await aiUsageRepository.updateBudgetLimit(provider, budgetLimitUsd);

    logger.info('Admin updated AI budget', { provider, budgetLimitUsd });

    res.status(200).json({
      success: true,
      data: { provider, budgetLimitUsd },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
