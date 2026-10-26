import * as admin from 'firebase-admin';
import { firestoreDb } from '../config/firebase';
import { AppError } from '../middleware/error.middleware';
import logger from '../utils/logger';
import { customerMessage } from '../utils/ai.error';
import type { AiUsageRecord } from '../types';
import { configRepository } from './config.repository';

const AI_USAGE_COLLECTION = 'ai_usage';

// ─── In-memory budget cache ───────────────────────────────────────────────────
// Reduces Firestore reads from every-call to once per TTL window.
// Worst-case overage is (TTL_seconds × peak_req/sec × cost/req) — fractions of a cent.

interface BudgetCacheEntry {
  exceeded: boolean;
  expiresAt: number;
}

const BUDGET_CACHE_TTL_MS = 300_000; // 5 minutes
const budgetCache = new Map<string, BudgetCacheEntry>();

function invalidateBudgetCache(provider: string): void {
  budgetCache.delete(provider);
}

// ─── Repository ───────────────────────────────────────────────────────────────

export const aiUsageRepository = {
  /**
   * Ensures the provider document exists in Firestore and has a budgetLimitUsd.
   * Called once per server startup — safe to call concurrently (idempotent).
   * Never overwrites an existing budgetLimitUsd value set via the admin API.
   */
  async initializeBudget(provider: string): Promise<void> {
    const ref = firestoreDb.collection(AI_USAGE_COLLECTION).doc(provider);
    const doc = await ref.get();

    if (!doc.exists) {
      const budgetLimitUsd = await configRepository.getAiBudgetLimitUsd();
      await ref.set({ budgetLimitUsd }, { merge: true });
      logger.info('AI budget initialized', { provider, budgetLimitUsd });
      return;
    }

    // Document exists but predates the budgetLimitUsd field (schema migration)
    if ((doc.data() as Partial<AiUsageRecord>).budgetLimitUsd === undefined) {
      const budgetLimitUsd = await configRepository.getAiBudgetLimitUsd();
      await ref.update({ budgetLimitUsd });
      logger.info('AI budget field added to existing record', { provider, budgetLimitUsd });
    }
  },

  /**
   * Checks the in-memory cache first; falls back to Firestore on cache miss.
   * Throws AI_BUDGET_EXCEEDED (429) when the budget is reached.
   * Call this before every AI API request.
   */
  async assertBudgetNotExceeded(provider: string): Promise<void> {
    const now = Date.now();
    const cached = budgetCache.get(provider);

    if (cached && cached.expiresAt > now) {
      if (cached.exceeded) {
        throw new AppError('AI_BUDGET_EXCEEDED', customerMessage('AI_BUDGET_EXCEEDED'), 429);
      }
      return;
    }

    // Cache miss or expired — read from Firestore
    const doc = await firestoreDb.collection(AI_USAGE_COLLECTION).doc(provider).get();

    if (!doc.exists) {
      budgetCache.set(provider, { exceeded: false, expiresAt: now + BUDGET_CACHE_TTL_MS });
      return;
    }

    const data = doc.data() as AiUsageRecord;
    const limitUsd = data.budgetLimitUsd ?? 10.00;
    const exceeded = data.budgetConsumedUsd >= limitUsd;

    budgetCache.set(provider, { exceeded, expiresAt: now + BUDGET_CACHE_TTL_MS });

    if (exceeded) {
      logger.warn('AI budget exceeded', {
        provider,
        budgetConsumedUsd: data.budgetConsumedUsd,
        limitUsd,
      });
      throw new AppError('AI_BUDGET_EXCEEDED', customerMessage('AI_BUDGET_EXCEEDED'), 429);
    }
  },

  /**
   * Atomically increments cumulative token and cost counters.
   * Never touches budgetLimitUsd — that field belongs to the admin API.
   * Call this after a successful AI API response (fire-and-forget is acceptable).
   */
  async recordUsage(
    provider: string,
    model: string,
    inputTokens: number,
    outputTokens: number,
    costUsd: number,
    systemTokens = 0,
  ): Promise<void> {
    const ref = firestoreDb.collection(AI_USAGE_COLLECTION).doc(provider);

    await ref.set(
      {
        totalInputTokens: admin.firestore.FieldValue.increment(inputTokens),
        totalOutputTokens: admin.firestore.FieldValue.increment(outputTokens),
        budgetConsumedUsd: admin.firestore.FieldValue.increment(costUsd),
        totalRequests: admin.firestore.FieldValue.increment(1),
        totalSystemTokens: admin.firestore.FieldValue.increment(systemTokens),
        model,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    logger.debug('AI usage recorded', { provider, model, inputTokens, outputTokens, costUsd, systemTokens });
  },

  /** Returns usage records for all providers (used by the admin dashboard). */
  async getAllUsage(): Promise<Record<string, AiUsageRecord>> {
    const snapshot = await firestoreDb.collection(AI_USAGE_COLLECTION).get();
    const result: Record<string, AiUsageRecord> = {};
    snapshot.forEach(doc => {
      result[doc.id] = doc.data() as AiUsageRecord;
    });
    return result;
  },

  /**
   * Updates the budget limit for a provider and immediately invalidates the cache
   * so the new limit takes effect on the very next request.
   * Called from the admin API — the sole way to change the limit at runtime.
   */
  async updateBudgetLimit(provider: string, budgetLimitUsd: number): Promise<void> {
    await firestoreDb
      .collection(AI_USAGE_COLLECTION)
      .doc(provider)
      .set({ budgetLimitUsd }, { merge: true });

    invalidateBudgetCache(provider);
    logger.info('AI budget limit updated', { provider, budgetLimitUsd });
  },
};
