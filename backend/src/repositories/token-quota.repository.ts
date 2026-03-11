/**
 * Token-based quota repository.
 *
 * Manages user token quotas with a reservation/correction pattern:
 * 1. Reserve tokens before AI call (with safety buffer)
 * 2. Record actual usage after call (corrects the difference)
 *
 * Firestore structure:
 *   user_token_quotas/{uid}
 *     daily: {
 *       "2026-03-05": {
 *         inputTokens: 250,
 *         outputTokens: 150,
 *         totalTokens: 400,
 *         requestCount: 5,
 *         lastUpdated: "2026-03-05T10:30:00Z"
 *       }
 *     }
 *     tier: "free" | "paid"
 *     tierSince?: "2026-03-01T00:00:00Z"
 *     tierExpiresAt?: "2026-04-05T00:00:00Z"
 */

import { firestoreDb } from '../config/firebase';
import { configRepository } from './config.repository';
import type { TokenQuotaStatus, TokenReservation, UserTier } from '../types';
import * as admin from 'firebase-admin';
import logger from '../utils/logger';
import { randomUUID } from 'crypto';

const TOKEN_QUOTAS_COLLECTION = 'user_token_quotas';
const USERS_COLLECTION = 'users';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Returns today's UTC date as a Firestore field key, e.g. "2026-03-05". */
function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Returns ISO-8601 string for the start of the next UTC day (quota reset time). */
function nextMidnightUtc(): string {
  const now = new Date();
  const tomorrow = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
  );
  return tomorrow.toISOString();
}

/** Generate a unique reservation ID */
function generateReservationId(): string {
  return `res_${randomUUID()}`;
}

// ─── Repository ───────────────────────────────────────────────────────────────

export const tokenQuotaRepository = {
  /**
   * Returns the current token quota status for a user without modifying state.
   * Safe to call from read-only endpoints (quota status check).
   */
  async getStatus(uid: string): Promise<TokenQuotaStatus> {
    const key = todayKey();

    // Get user tier
    const tier = await this.getUserTier(uid);

    // Get tier limits
    const limits = await configRepository.getTokenLimitsForTier(tier);

    // Get current usage
    const doc = await firestoreDb.collection(TOKEN_QUOTAS_COLLECTION).doc(uid).get();
    const dailyData = doc.data()?.daily?.[key];

    // Use userTokens if available (what user is actually charged), otherwise fallback to input+output
    const userTokens = dailyData?.userTokens ?? 0;
    const inputTokens = dailyData?.inputTokens ?? 0;
    const outputTokens = dailyData?.outputTokens ?? 0;
    const totalTokens = dailyData?.totalTokens ?? userTokens;

    const remainingDailyTokens = Math.max(0, limits.dailyTokens - totalTokens);

    return {
      tier,
      used: {
        inputTokens,
        outputTokens,
        totalTokens,
      },
      limits: {
        dailyTokens: limits.dailyTokens,
        maxRequestTokens: limits.maxRequestTokens,
      },
      remaining: {
        dailyTokens: remainingDailyTokens,
      },
      resetAt: nextMidnightUtc(),
      isExceeded: totalTokens >= limits.dailyTokens,
    };
  },

  /**
   * Get a user's tier from the users collection or use default.
   * Also checks if a tier has expired and reverts to default.
   */
  async getUserTier(uid: string): Promise<UserTier> {
    try {
      const userDoc = await firestoreDb.collection(USERS_COLLECTION).doc(uid).get();
      const userData = userDoc.data();

      if (!userData) {
        return await configRepository.getDefaultTier();
      }

      let tier: UserTier = userData.tier || await configRepository.getDefaultTier();

      // Check if tier has expired
      if (userData.tierExpiresAt) {
        const expiryDate = new Date(userData.tierExpiresAt);
        if (expiryDate < new Date()) {
          // Tier has expired, revert to default
          logger.info('User tier expired, reverting to default', { uid, previousTier: tier });
          await this.setUserTier(uid, await configRepository.getDefaultTier());
          tier = await configRepository.getDefaultTier();
        }
      }

      return tier;
    } catch (err) {
      logger.error('Failed to get user tier, using default', { uid, err });
      return await configRepository.getDefaultTier();
    }
  },

  /**
   * Set a user's tier (admin use).
   * Optionally set an expiration date for temporary tier upgrades.
   */
  async setUserTier(
    uid: string,
    tier: UserTier,
    expiresAt?: string,
  ): Promise<void> {
    // Build update data dynamically based on whether expiresAt is provided
    const baseData = {
      tier,
      tierSince: new Date().toISOString(),
    };

    const updateData = expiresAt
      ? { ...baseData, tierExpiresAt: expiresAt }
      : { ...baseData, tierExpiresAt: admin.firestore.FieldValue.delete() };

    await firestoreDb.collection(USERS_COLLECTION).doc(uid).update(updateData);

    // Clear cached quota for this user to force refresh
    await firestoreDb.collection(TOKEN_QUOTAS_COLLECTION).doc(uid).set({
      tier,
      ...(expiresAt ? { tierExpiresAt: expiresAt } : {}),
    }, { merge: true });

    logger.info('User tier updated', { uid, tier, expiresAt });
  },

  /**
   * Check if user has sufficient token quota and reserve tokens.
   * Uses a reservation/correction pattern to handle over-estimation.
   *
   * @returns { allowed, reservation, status }
   *          - allowed: false if quota exceeded
   *          - reservation: contains reservationId for later correction
   *          - status: current quota status
   */
  async checkAndReserve(
    uid: string,
    estimatedTokens: number,
  ): Promise<{
    allowed: boolean;
    reservation?: TokenReservation;
    status: TokenQuotaStatus;
  }> {
    const key = todayKey();
    const docRef = firestoreDb.collection(TOKEN_QUOTAS_COLLECTION).doc(uid);

    // Get user tier and limits
    const tier = await this.getUserTier(uid);
    const limits = await configRepository.getTokenLimitsForTier(tier);

    // Check max request tokens
    if (estimatedTokens > limits.maxRequestTokens) {
      logger.warn('Request exceeds max token limit', {
        uid,
        estimatedTokens,
        maxRequestTokens: limits.maxRequestTokens,
      });
      return {
        allowed: false,
        status: {
          tier,
          used: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          limits: { dailyTokens: limits.dailyTokens, maxRequestTokens: limits.maxRequestTokens },
          remaining: { dailyTokens: limits.dailyTokens },
          resetAt: nextMidnightUtc(),
          isExceeded: true,
        },
      };
    }

    // Fast path: non-transactional read check (reduces Firestore load)
    const snapshot = await docRef.get();
    const dailyData = snapshot.data()?.daily?.[key];
    const currentTotal = dailyData?.totalTokens ?? 0;

    // Check if adding estimated tokens would exceed daily limit
    if (currentTotal + estimatedTokens > limits.dailyTokens) {
      return {
        allowed: false,
        status: {
          tier,
          used: {
            inputTokens: dailyData?.inputTokens ?? 0,
            outputTokens: dailyData?.outputTokens ?? 0,
            totalTokens: currentTotal,
          },
          limits: { dailyTokens: limits.dailyTokens, maxRequestTokens: limits.maxRequestTokens },
          remaining: { dailyTokens: Math.max(0, limits.dailyTokens - currentTotal) },
          resetAt: nextMidnightUtc(),
          isExceeded: true,
        },
      };
    }

    // Reserve tokens using transaction to prevent race conditions
    let usedAfter = {
      inputTokens: dailyData?.inputTokens ?? 0,
      outputTokens: dailyData?.outputTokens ?? 0,
      totalTokens: currentTotal,
    };

    const reservationId = generateReservationId();
    const timestamp = Date.now();

    const allowed = await firestoreDb.runTransaction(async (t) => {
      const doc = await t.get(docRef);
      const data = doc.data();
      const dayData = data?.daily?.[key];

      // Use userTokens if available (what user is actually charged), otherwise fallback to totalTokens
      const currentTotal = dayData?.totalTokens ?? dayData?.userTokens ?? 0;
      const currentInput = dayData?.inputTokens ?? 0;
      const currentOutput = dayData?.outputTokens ?? 0;

      // Allow the last request to complete even if it exceeds quota
      // Only reject if user is already at or over the limit
      // This provides better UX - users don't get cut off mid-request
      if (currentTotal >= limits.dailyTokens) {
        usedAfter = {
          inputTokens: currentInput,
          outputTokens: currentOutput,
          totalTokens: currentTotal,
        };
        return false;
      }

      // Update daily totals with reservation
      // We reserve estimated user tokens (not including system prompts)
      // The actual usage may exceed the limit slightly for the last request
      const updatedTotal = currentTotal + estimatedTokens;

      t.set(docRef, {
        daily: {
          [key]: {
            // Preserve existing inputTokens/outputTokens, only update totalTokens
            inputTokens: currentInput,
            outputTokens: currentOutput,
            totalTokens: updatedTotal,
            requestCount: (dayData?.requestCount ?? 0) + 1,
            lastUpdated: new Date().toISOString(),
          },
        },
        tier,
        lastReservation: {
          id: reservationId,
          estimatedTokens,
          timestamp,
        },
      }, { merge: true });

      usedAfter = {
        inputTokens: currentInput,
        outputTokens: currentOutput,
        totalTokens: updatedTotal,
      };

      return true;
    });

    return {
      allowed,
      reservation: allowed ? {
        reservationId,
        uid,
        estimatedTokens,
        dateKey: key,
        timestamp,
      } : undefined,
      status: {
        tier,
        used: usedAfter,
        limits: { dailyTokens: limits.dailyTokens, maxRequestTokens: limits.maxRequestTokens },
        remaining: { dailyTokens: Math.max(0, limits.dailyTokens - usedAfter.totalTokens) },
        resetAt: nextMidnightUtc(),
        isExceeded: !allowed,
      },
    };
  },

  /**
   * Record actual token usage after AI call completes.
   * Corrects the difference between estimated and actual tokens.
   *
   * This is a fire-and-forget operation - errors are logged but don't block.
   *
   * @param uid - User ID
   * @param dateKey - Date key from reservation (e.g., "2026-03-05")
   * @param inputTokens - Actual input tokens used
   * @param outputTokens - Actual output tokens used
   * @param estimatedTokens - Originally estimated tokens (for correction)
   * @param systemTokens - System prompt tokens (not charged to user)
   */
  async recordUsage(
    uid: string,
    dateKey: string,
    inputTokens: number,
    outputTokens: number,
    estimatedTokens: number,
    systemTokens = 0,
  ): Promise<void> {
    try {
      const docRef = firestoreDb.collection(TOKEN_QUOTAS_COLLECTION).doc(uid);

      // Only count user tokens for quota (input minus system + output)
      // System tokens are infrastructure cost, not charged to user
      const userTokens = (inputTokens - systemTokens) + outputTokens;
      const actualTotal = userTokens;
      const correction = actualTotal - estimatedTokens;

      await firestoreDb.runTransaction(async (t) => {
        const doc = await t.get(docRef);
        const data = doc.data();
        const dayData = data?.daily?.[dateKey];

        const currentInput = dayData?.inputTokens ?? 0;
        const currentOutput = dayData?.outputTokens ?? 0;
        const currentTotal = dayData?.totalTokens ?? (currentInput + currentOutput);

        // Apply correction: if we over-estimated, subtract; if under-estimated, add
        const correctedTotal = Math.max(0, currentTotal + correction);

        // Calculate the net increase for inputTokens and outputTokens
        // These track the FULL cost including system prompts for analytics
        const inputIncrease = inputTokens - currentInput;
        const outputIncrease = outputTokens - currentOutput;

        t.set(docRef, {
          daily: {
            [dateKey]: {
              inputTokens: admin.firestore.FieldValue.increment(inputIncrease),
              outputTokens: admin.firestore.FieldValue.increment(outputIncrease),
              totalTokens: correctedTotal,
              userTokens,      // What user is charged (for this request)
              systemTokens,    // Infrastructure cost (for this request)
              totalTokensFull: inputTokens + outputTokens,  // Full cost for analytics (this request)
              requestCount: (dayData?.requestCount ?? 0) + 1,
              lastUpdated: new Date().toISOString(),
            },
          },
        }, { merge: true });
      });

      logger.debug('Token usage recorded', {
        uid,
        dateKey,
        inputTokens,
        outputTokens,
        userTokens,
        systemTokens,
        totalTokensFull: inputTokens + outputTokens,
        estimatedTokens,
        correction,
      });
    } catch (err) {
      logger.error('Failed to record token usage', {
        uid,
        dateKey,
        inputTokens,
        outputTokens,
        estimatedTokens,
        err: (err as Error).message,
      });
      // Don't throw - this is fire-and-forget
    }
  },

  /**
   * Get aggregate token usage statistics across all users.
   * Used for admin dashboard.
   */
  async getAggregateStats(): Promise<{
    totalUsers: number;
    totalTokensUsed: number;
    tierBreakdown: {
      free: { users: number; tokensUsed: number };
      paid: { users: number; tokensUsed: number };
    };
  }> {
    const snapshot = await firestoreDb.collection(TOKEN_QUOTAS_COLLECTION).get();
    const key = todayKey();

    let totalUsers = 0;
    let totalTokensUsed = 0;
    const tierBreakdown = {
      free: { users: 0, tokensUsed: 0 },
      paid: { users: 0, tokensUsed: 0 },
    };

    snapshot.forEach((doc) => {
      const data = doc.data();
      const daily = data.daily?.[key];

      if (daily) {
        totalUsers++;
        const tokens = daily.totalTokens ?? 0;
        totalTokensUsed += tokens;

        const tier: UserTier = data.tier || 'free';
        if (tierBreakdown[tier]) {
          tierBreakdown[tier].users++;
          tierBreakdown[tier].tokensUsed += tokens;
        }
      }
    });

    return {
      totalUsers,
      totalTokensUsed,
      tierBreakdown,
    };
  },
};
