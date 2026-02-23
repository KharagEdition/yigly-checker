/**
 * User routes — authenticated endpoints for the current user's own data.
 *
 *   GET /v1/user/quota   — today's AI request quota status
 *   GET /v1/user/stats   — document count, total words, and total corrections
 */
import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { quotaRepository } from '../../repositories/quota.repository';
import { configRepository } from '../../repositories/config.repository';
import { documentRepository } from '../../repositories/document.repository';

const router = Router();

// ─── GET /v1/user/quota ───────────────────────────────────────────────────────

/**
 * Returns the authenticated user's current daily AI quota status.
 *
 * The app should call this after any AI endpoint to refresh the displayed
 * counter, or proactively on launch to show remaining requests before the
 * user tries to make a call.
 *
 * Response shape:
 * {
 *   "success": true,
 *   "data": {
 *     "quota": {
 *       "used":       23,
 *       "limit":      50,
 *       "remaining":  27,
 *       "resetAt":    "2026-02-23T00:00:00.000Z",
 *       "isExceeded": false,
 *       "period":     "daily"
 *     }
 *   }
 * }
 */
router.get('/quota', authMiddleware, async (req, res, next) => {
  try {
    const uid = req.user!.uid;
    const { userDailyQuota: limit } = await configRepository.get();
    const quota = await quotaRepository.getStatus(uid, limit);
    res.status(200).json({ success: true, data: { quota } });
  } catch (err) {
    next(err);
  }
});

// ─── GET /v1/user/stats ───────────────────────────────────────────────────────

/**
 * Returns estimated usage statistics for the authenticated user.
 *
 * Stats are computed from the user's documents collection:
 *   - documentCount   — number of documents created
 *   - totalWords      — estimated word count across all documents
 *   - totalCorrections — total grammar corrections applied
 *
 * These are estimates and may differ slightly from exact counts.
 *
 * Response shape:
 * {
 *   "success": true,
 *   "data": {
 *     "stats": {
 *       "documentCount":   12,
 *       "totalWords":      3840,
 *       "totalCorrections": 47
 *     }
 *   }
 * }
 */
router.get('/stats', authMiddleware, async (req, res, next) => {
  try {
    const uid = req.user!.uid;
    const documents = await documentRepository.getAll(uid);

    const stats = {
      documentCount: documents.length,
      totalWords: documents.reduce((sum, doc) => {
        const words = doc.content.trim() === '' ? 0 : doc.content.trim().split(/\s+/).length;
        return sum + words;
      }, 0),
      totalCorrections: documents.reduce((sum, doc) => sum + (doc.corrections ?? 0), 0),
    };

    res.status(200).json({ success: true, data: { stats } });
  } catch (err) {
    next(err);
  }
});

export default router;
