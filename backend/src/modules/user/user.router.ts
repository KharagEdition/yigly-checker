/**
 * User routes — authenticated endpoints for the current user's own data.
 *
 *   GET /v1/user/quota   — plan and word usage
 *   GET /v1/user/stats   — document count, total words, and total corrections
 *   GET /v1/user/me      — who I am: role, group, plan features, whether onboarding is needed
 *   GET /v1/user/profile — my profile (age group, country, …)
 *   PUT /v1/user/profile — save profile fields (sign-up sends only ageGroup)
 *   GET /v1/user/dictionary  — my personal dictionary (words never flagged)
 *   POST /v1/user/dictionary — add / remove words in it
 *   DELETE /v1/user      — delete my account and everything stored about me
 */
import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { AppError } from '../../middleware/error.middleware';
import { firebaseAuth } from '../../config/firebase';
import { forgetEventUserContext } from '../../analytics/user-context';
import { forgetSafetyUserSnapshot } from '../../safety/user-snapshot';
import logger from '../../utils/logger';
import { accountService } from './account.service';
import { documentRepository } from '../../repositories/document.repository';
import { buildWordStatus, wordUsageRepository } from '../../repositories/word-usage.repository';
import { UNLIMITED_TOKENS } from '../../domain/access';
import { TIBETAN_WORD_WEIGHT } from '../../utils/word-count';
import { profileRepository } from '../../repositories/profile.repository';
import { userRepository } from '../../repositories/user.repository';
import { accessService } from '../../services/access.service';
import { usesAllowance } from '../../middleware/word-quota.middleware';
import { configRepository } from '../../repositories/config.repository';
import { allowanceSummary, EMPTY_LANG_COUNTS, type AllowanceSummary } from '../../domain/allowance';
import { validate } from '../../middleware/validate.middleware';
import { updateProfileSchema, type UpdateProfileDto } from './profile.schema';
import { getDictionaryQuerySchema, updateDictionarySchema, type UpdateDictionaryDto } from './dictionary.schema';
import { dictionaryWordLimit } from '../../domain/plans';
import { activeGrantUntil } from '../../domain/premium-grants';
import { dictionaryRepository } from '../../repositories/dictionary.repository';
import { aiPreferencesRepository } from '../../repositories/ai-preferences.repository';
import { updateAiPreferencesSchema, type UpdateAiPreferencesDto } from '../assist/ai-preferences.schema';
import { AI_PREFERENCE_LIMITS, EMPTY_AI_PREFERENCES } from '../../domain/ai-preferences';
import { requirePaidTier } from '../../middleware/tier.middleware';

const router = Router();

// ─── DELETE /v1/user ──────────────────────────────────────────────────────────

/** A Firebase sign-in at most this old proves the person is at the device right now. */
const REAUTH_MAX_AGE_S = 5 * 60;

const deleteAccountSchema = z
  .object({
    /** A Firebase ID token from a sign-in made just now (the app asks the user to sign in again). */
    firebaseToken: z.string().min(1).max(4096),
  })
  .strict();

/**
 * Deletes the account and everything stored about it (see account.service.ts for the list).
 * Needs a fresh Firebase sign-in for the same user, so a stolen access token alone cannot
 * delete an account. Calling it again after a partial failure finishes the job.
 *
 * Body: { "firebaseToken": "<ID token from a sign-in in the last 5 minutes>" }
 * 200 { success: true, data: { deleted: true } } · 401 REAUTH_REQUIRED
 */
// Registered before the blocklist below: deletion tombstones the account in the blocklist, and a
// deletion that failed part way must still be able to finish. Suspended users may delete too.
router.delete('/', authMiddleware, userRateLimiter, validate(deleteAccountSchema), async (req, res, next) => {
  try {
    const uid = req.user!.uid;
    const { firebaseToken } = req.body as z.infer<typeof deleteAccountSchema>;

    let fresh;
    try {
      fresh = await firebaseAuth.verifyIdToken(firebaseToken, true);
    } catch {
      return next(new AppError('REAUTH_REQUIRED', 'Please sign in again to delete your account.', 401));
    }
    const ageS = Date.now() / 1000 - (fresh.auth_time ?? 0);
    if (fresh.uid !== uid || ageS > REAUTH_MAX_AGE_S) {
      return next(new AppError('REAUTH_REQUIRED', 'Please sign in again to delete your account.', 401));
    }

    await accountService.erase(uid);
    logger.info('Account deleted');
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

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
 *
 * With NEW_PLANS_ENABLED on (and not for admins, owners or an admin-set word limit), `quota.allowance`
 * is added: the new plans' counters (domain/allowance.ts) with used / left / reset each, and ≈ English
 * words, Tibetan syllables and A4 pages left; absent while the switch is off. While it is present, two
 * old fields follow the allowance so older app versions do not block checks the server allows:
 * `isExceeded` (and `words.isExceeded`) is true only when every counter is used up, and
 * `words.extras` is left out (the new plans have no separate extras allowance).
 */
router.get('/quota', async (req, res, next) => {
  try {
    const uid = req.user!.uid;
    const [access, counts] = await Promise.all([accessService.getAccess(uid), wordUsageRepository.getCounts(uid)]);
    const words = buildWordStatus(access.plan, access.words, counts);
    const legacyLimit = words.limit ?? UNLIMITED_TOKENS;
    let allowance: AllowanceSummary | undefined;
    if (usesAllowance(access)) {
      try {
        allowance = allowanceSummary(access.plan, await configRepository.getAllowance(), counts.lang ?? EMPTY_LANG_COUNTS);
      } catch (err) {
        // The meters are extra: without the setting the old fields are still answered.
        logger.error('Failed to read the allowance setting for the quota', { uid, err: (err as Error).message });
      }
    }
    if (allowance) {
      words.isExceeded = allowance.counters.every((c) => c.left === 0);
      delete words.extras;
    }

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
          ...(allowance ? { allowance } : {}),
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
 * Stats are aggregation queries over the user's documents collection (no document is read):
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
    const stats = await documentRepository.stats(req.user!.uid);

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
        // End of Premium from a Play purchase or a reward (null: none running). The plan above already includes it.
        premiumGrantUntil: activeGrantUntil(user?.premiumGrants),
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
    // Consent or age may have changed: the next event must not use the cached answer.
    forgetEventUserContext(req.user!.uid);
    forgetSafetyUserSnapshot(req.user!.uid);
    res.status(200).json({ success: true, data: { profile } });
  } catch (err) {
    next(err);
  }
});

// ─── GET /v1/user/dictionary ──────────────────────────────────────────────────

/** The most words this user's dictionary may hold, from their plan (free 100, starter 5,000, premium 50,000). */
async function dictionaryLimit(uid: string): Promise<number> {
  return dictionaryWordLimit((await accessService.getAccess(uid)).plan);
}

/**
 * The signed-in user's personal dictionary: words their checks never flag or replace.
 * `?since=N` (the version the device has): only what changed since N, when the server still has it.
 * 200 { success: true, data: { full: true, words, version, count, limit } }
 *   or { full: false, changes: { add, remove }, version, count, limit } (with since).
 * The words are user data: never log them.
 */
router.get('/dictionary', userRateLimiter, async (req, res, next) => {
  try {
    const query = getDictionaryQuerySchema.safeParse(req.query);
    if (!query.success) throw new AppError('VALIDATION_ERROR', 'since: expected a list version (a whole number).', 422);
    const uid = req.user!.uid;
    const [list, limit] = await Promise.all([dictionaryRepository.get(uid, query.data.since), dictionaryLimit(uid)]);
    res.status(200).json({ success: true, data: { ...list, limit } });
  } catch (err) {
    next(err);
  }
});

// ─── POST /v1/user/dictionary ─────────────────────────────────────────────────

/**
 * Adds and removes words as set operations (removals first), so devices never undo each other.
 * Body: { "add"?: string[] (≤ 100), "remove"?: string[] (≤ 100), "since"?: number }, at least one word.
 * 200 { success: true, data: { …as GET, rejected: [{ word, problem }] } }; the version goes up only
 * when the list changed. Words that are not valid or do not fit the plan's limit are in `rejected`
 * with the reason (`list_full`); the rest are applied. A list over the limit (the plan went down)
 * keeps every word, and takes new ones again once removals bring it under the limit.
 */
router.post('/dictionary', userRateLimiter, validate(updateDictionarySchema), async (req, res, next) => {
  try {
    const { add, remove, since } = req.body as UpdateDictionaryDto;
    const uid = req.user!.uid;
    const limit = await dictionaryLimit(uid);
    const result = await dictionaryRepository.update(uid, { add, remove }, { limit, since });
    res.status(200).json({ success: true, data: { ...result, limit } });
  } catch (err) {
    next(err);
  }
});

// ─── GET / PUT / DELETE /v1/user/ai-preferences ───────────────────────────────────────

/**
 * My tones, grammar notes and My assistants (A4, A5): stored with the account at
 * users/{uid}/settings/ai and deleted with it. Anyone may read their own (empty for most); saving is
 * Premium. Each field sent replaces the stored one. DELETE removes all of it on any plan, so a user
 * whose Premium ended can still delete what they saved. The texts are user data: never log them.
 * 200 { success: true, data: { tones, grammarNotes, assistants, limits, premium } }
 */
async function aiPreferencesView(uid: string, prefs: Awaited<ReturnType<typeof aiPreferencesRepository.get>>) {
  const premium = (await accessService.getAccess(uid)).tier === 'paid';
  return { tones: prefs.tones, grammarNotes: prefs.grammarNotes, assistants: prefs.assistants, limits: AI_PREFERENCE_LIMITS, premium };
}

router.get('/ai-preferences', userRateLimiter, async (req, res, next) => {
  try {
    const uid = req.user!.uid;
    res.status(200).json({ success: true, data: await aiPreferencesView(uid, await aiPreferencesRepository.get(uid)) });
  } catch (err) {
    next(err);
  }
});

router.put('/ai-preferences', userRateLimiter, validate(updateAiPreferencesSchema), requirePaidTier('My tones and My assistants'), async (req, res, next) => {
  try {
    const uid = req.user!.uid;
    const saved = await aiPreferencesRepository.update(uid, req.body as UpdateAiPreferencesDto);
    res.status(200).json({ success: true, data: await aiPreferencesView(uid, saved) });
  } catch (err) {
    next(err);
  }
});

router.delete('/ai-preferences', userRateLimiter, async (req, res, next) => {
  try {
    const uid = req.user!.uid;
    await aiPreferencesRepository.clear(uid);
    res.status(200).json({ success: true, data: await aiPreferencesView(uid, { ...EMPTY_AI_PREFERENCES }) });
  } catch (err) {
    next(err);
  }
});

export default router;
