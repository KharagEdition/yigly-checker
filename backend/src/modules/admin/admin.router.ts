/**
 * Admin routes — protected by X-Admin-Key header (see adminMiddleware).
 *
 * Manage app configuration, AI usage, and users:
 *   GET    /admin/config                          — current app configuration
 *   PATCH  /admin/config                          — update app configuration
 *   POST   /admin/config/reset                    — reset to defaults
 *   GET    /admin/ai-usage                        — all providers' live usage + budget
 *   PATCH  /admin/ai-usage/:provider/budget       — update budget limit
 *   GET    /admin/users/:uid/quota                — get user's token quota status
 *   PATCH  /admin/users/:uid/tier                 — update user tier
 *   GET    /admin/token-usage                     — aggregate token usage stats
 *   POST   /admin/users/:uid/block                — suspend a user account
 *   DELETE /admin/users/:uid/block                — reinstate a suspended account
 */
import { Router } from 'express';
import { adminMiddleware } from '../../middleware/admin.middleware';
import { blocklistRepository } from '../../repositories/blocklist.repository';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { configRepository } from '../../repositories/config.repository';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import { AppError } from '../../middleware/error.middleware';
import type { ConfigUpdate } from '../../config/schema';
import type { UserTier } from '../../types';
import logger from '../../utils/logger';

const router = Router();

router.use(adminMiddleware);

// ─── GET /admin/config ─────────────────────────────────────────────────────────

router.get('/config', async (_req, res, next) => {
  try {
    const config = await configRepository.get();
    res.status(200).json({ success: true, data: { config } });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /admin/config ────────────────────────────────────────────────────────

router.patch('/config', async (req, res, next) => {
  try {
    const updates = req.body as ConfigUpdate;

    if (!updates || Object.keys(updates).length === 0) {
      return next(new AppError(
        'VALIDATION_ERROR',
        'At least one config field is required.',
        400
      ));
    }

    const config = await configRepository.update(updates, 'admin');
    logger.info('Admin updated app config', { changes: Object.keys(updates) });
    res.status(200).json({ success: true, data: { config } });
  } catch (err) {
    next(err);
  }
});

// ─── POST /admin/config/reset ─────────────────────────────────────────────────────

router.post('/config/reset', async (_req, res, next) => {
  try {
    const config = await configRepository.reset('admin');
    logger.info('Admin reset app config to defaults');
    res.status(200).json({ success: true, data: { config } });
  } catch (err) {
    next(err);
  }
});

// ─── GET /admin/ai-usage ─────────────────────────────────────────────────────────

router.get('/ai-usage', async (_req, res, next) => {
  try {
    const providers = await aiUsageRepository.getAllUsage();
    res.status(200).json({ success: true, data: { providers } });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /admin/ai-usage/:provider/budget ──────────────────────────────────────

router.patch('/ai-usage/:provider/budget', async (req, res, next) => {
  try {
    const { provider } = req.params;
    const { budgetLimitUsd } = req.body;

    if (typeof budgetLimitUsd !== 'number' || budgetLimitUsd <= 0) {
      return next(new AppError(
        'VALIDATION_ERROR',
        'budgetLimitUsd must be a positive number.',
        400
      ));
    }

    await aiUsageRepository.updateBudgetLimit(provider, budgetLimitUsd);

    logger.info('Admin updated AI budget', { provider, budgetLimitUsd });
    res.status(200).json({ success: true, data: { provider, budgetLimitUsd } });
  } catch (err) {
    next(err);
  }
});

// ─── GET /admin/users/:uid/quota ─────────────────────────────────────────────────

/**
 * Get a user's token quota status.
 */
router.get('/users/:uid/quota', async (req, res, next) => {
  try {
    const { uid } = req.params;
    const quota = await tokenQuotaRepository.getStatus(uid);
    res.status(200).json({ success: true, data: { quota } });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /admin/users/:uid/tier ─────────────────────────────────────────────────

/**
 * Update a user's tier.
 * Body: { tier: 'free' | 'paid', expiresAt?: ISO string }
 */
router.patch('/users/:uid/tier', async (req, res, next) => {
  try {
    const { uid } = req.params;
    const { tier, expiresAt } = req.body;

    if (!tier || !['free', 'paid'].includes(tier)) {
      return next(new AppError(
        'VALIDATION_ERROR',
        'tier must be either "free" or "paid".',
        400
      ));
    }

    await tokenQuotaRepository.setUserTier(uid, tier as UserTier, expiresAt);

    logger.info('Admin updated user tier', { uid, tier, expiresAt });
    res.status(200).json({ success: true, data: { uid, tier, expiresAt } });
  } catch (err) {
    next(err);
  }
});

// ─── GET /admin/token-usage ──────────────────────────────────────────────────────

/**
 * Get aggregate token usage statistics across all users.
 */
router.get('/token-usage', async (_req, res, next) => {
  try {
    const stats = await tokenQuotaRepository.getAggregateStats();
    res.status(200).json({ success: true, data: { stats } });
  } catch (err) {
    next(err);
  }
});

// ─── POST /admin/users/:uid/block ─────────────────────────────────────────────────

router.post('/users/:uid/block', async (req, res, next) => {
  try {
    const { uid } = req.params;
    const { reason } = req.body as { reason?: string };

    await blocklistRepository.blockUser(uid, reason);
    res.status(200).json({ success: true, data: { uid, blocked: true } });
  } catch (err) {
    next(err);
  }
});

// ─── DELETE /admin/users/:uid/block ──────────────────────────────────────────────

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
