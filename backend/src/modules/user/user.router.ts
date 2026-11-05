/**
 * User routes — authenticated endpoints for the current user's own data.
 *
 *   GET /v1/user/quota   — plan and word usage
 *   GET /v1/user/stats   — document count, total words, and total corrections
 *   GET /v1/user/me      — who I am: role, group, plan features, whether onboarding is needed
 *   GET /v1/user/profile — my profile (age group, country, …)
 *   PUT /v1/user/profile — save profile fields (sign-up sends only ageGroup)
 */
import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { documentRepository } from '../../repositories/document.repository';
import { buildWordStatus, wordUsageRepository } from '../../repositories/word-usage.repository';
import { UNLIMITED_TOKENS } from '../../domain/access';
import { TIBETAN_WORD_WEIGHT } from '../../utils/word-count';
import { profileRepository } from '../../repositories/profile.repository';
import { userRepository } from '../../repositories/user.repository';
import { accessService } from '../../services/access.service';
import { validate } from '../../middleware/validate.middleware';
import { updateProfileSchema, type UpdateProfileDto } from './profile.schema';

const router = Router();

// Every route is the signed-in user's own data; suspended accounts get 403 ACCOUNT_SUSPENDED.
router.use(authMiddleware, blocklistMiddleware);

// ─── GET /v1/user/quota ───────────────────────────────────────────────────────

/**
 * The signed-in user's plan and word usage. Apps call it on launch and after AI calls.
 *
 * `quota.words` is the current shape. The token-named fields are kept for app versions
 * released before the switch to words; they now carry word numbers too.
 *
 * {
 *   "quota": {
 *     "plan": "free",
 *     "words": { "unit": "words", "period": "day", "used": 300, "limit": 5000, "remaining": 4700,
 *                "maxChars": 500, "resetAt": "2026-11-03T00:00:00.000Z", "isExceeded": false,
 *                "extras": { "used": 40, "limit": 200, "remaining": 160, "isExceeded": false },
 *                "tibetanSyllableWeight": 3 },
 *     "tier": "free", "used": {...}, "limits": {...}, "remaining": {...}, "resetAt": "...", "isExceeded": false
 *   }
 * }
 */
router.get('/quota', async (req, res, next) => {
  try {
    const uid = req.user!.uid;
    const [access, counts] = await Promise.all([accessService.getAccess(uid), wordUsageRepository.getCounts(uid)]);
    const words = buildWordStatus(access.plan, access.words, counts);
    const legacyLimit = words.limit ?? UNLIMITED_TOKENS;

    res.status(200).json({
      success: true,
      data: {
        quota: {
          plan: access.plan,
          unlimited: access.unlimited || words.limit === null,
          words: { unit: 'words', ...words, tibetanSyllableWeight: TIBETAN_WORD_WEIGHT },
          // Legacy (pre-words apps): same numbers under the old names.
          tier: access.tier,
          used: { inputTokens: words.used, outputTokens: 0, totalTokens: words.used },
          limits: { dailyTokens: legacyLimit, maxRequestTokens: access.limits.maxRequestTokens },
          remaining: { dailyTokens: words.remaining ?? legacyLimit },
          resetAt: words.resetAt,
          isExceeded: words.isExceeded,
        },
      },
    });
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
router.get('/stats', async (req, res, next) => {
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

// ─── GET /v1/user/me ──────────────────────────────────────────────────────────

/**
 * Who the signed-in user is and what they may do. The apps call this after login
 * to decide what to show (e.g. the age-group screen when `needsOnboarding` is true).
 */
router.get('/me', async (req, res, next) => {
  try {
    const uid = req.user!.uid;
    const [user, profile, access] = await Promise.all([
      userRepository.getById(uid),
      profileRepository.get(uid),
      accessService.getAccess(uid),
    ]);

    res.status(200).json({
      success: true,
      data: {
        uid,
        email: user?.email ?? req.user!.email,
        name: user?.name ?? req.user!.name,
        role: access.role,
        groupId: access.groupId,
        tier: access.tier,
        plan: access.plan,
        unlimited: access.unlimited,
        picture: user?.photoUrl ?? null,
        memberSince: user?.createdAt?.toDate?.().toISOString() ?? null,
        emailVerified: user?.emailVerified ?? true,
        signInProvider: user?.signInProvider ?? null,
        needsOnboarding: !profile?.ageGroup,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ─── GET /v1/user/profile ─────────────────────────────────────────────────────

router.get('/profile', async (req, res, next) => {
  try {
    const profile = await profileRepository.get(req.user!.uid);
    res.status(200).json({ success: true, data: { profile } });
  } catch (err) {
    next(err);
  }
});

// ─── PUT /v1/user/profile ─────────────────────────────────────────────────────

/**
 * Saves the given profile fields; fields not sent are left as they are.
 * At sign-up the app sends only { "ageGroup": "25_34" }; the rest is edited later in Profile.
 */
router.put('/profile', validate(updateProfileSchema), async (req, res, next) => {
  try {
    const profile = await profileRepository.upsert(req.user!.uid, req.body as UpdateProfileDto);
    res.status(200).json({ success: true, data: { profile } });
  } catch (err) {
    next(err);
  }
});

export default router;
