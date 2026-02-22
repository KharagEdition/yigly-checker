import * as admin from 'firebase-admin';
import { firestoreDb } from '../config/firebase';
import { AppError } from '../middleware/error.middleware';
import logger from '../utils/logger';
import type { AiUsageRecord } from '../types';

const AI_USAGE_COLLECTION = 'ai_usage';

/** Applied once on server start if the provider document does not yet exist. */
const DEFAULT_BUDGET_LIMIT_USD = 10.00;

export const aiUsageRepository = {
  /**
   * Ensures the provider document exists in Firestore and has a budgetLimitUsd.
   * Called once per server startup — safe to call concurrently (idempotent).
   * The user controls budgetLimitUsd going forward via the admin API;
   * this function never overwrites an existing value.
   */
  async initializeBudget(provider: string): Promise<void> {
    const ref = firestoreDb.collection(AI_USAGE_COLLECTION).doc(provider);
    const doc = await ref.get();

    if (!doc.exists) {
      await ref.set({ budgetLimitUsd: DEFAULT_BUDGET_LIMIT_USD }, { merge: true });
      logger.info('AI budget initialized', { provider, budgetLimitUsd: DEFAULT_BUDGET_LIMIT_USD });
      return;
    }

    // Document exists but predates the budgetLimitUsd field (schema migration)
    if ((doc.data() as Partial<AiUsageRecord>).budgetLimitUsd === undefined) {
      await ref.update({ budgetLimitUsd: DEFAULT_BUDGET_LIMIT_USD });
      logger.info('AI budget field added to existing record', { provider, budgetLimitUsd: DEFAULT_BUDGET_LIMIT_USD });
    }
  },

  /**
   * Reads budgetConsumedUsd from Firestore and throws AI_BUDGET_EXCEEDED (429)
   * if it has reached or exceeded the stored budgetLimitUsd.
   * Call this before every AI API request.
   */
  async assertBudgetNotExceeded(provider: string): Promise<void> {
    const doc = await firestoreDb.collection(AI_USAGE_COLLECTION).doc(provider).get();
    if (!doc.exists) return;

    const data = doc.data() as AiUsageRecord;
    const limitUsd = data.budgetLimitUsd ?? DEFAULT_BUDGET_LIMIT_USD;

    if (data.budgetConsumedUsd >= limitUsd) {
      logger.warn('AI budget exceeded', {
        provider,
        budgetConsumedUsd: data.budgetConsumedUsd,
        limitUsd,
      });
      throw new AppError('AI_BUDGET_EXCEEDED', 'AI limit reached from YigLy Checker server', 429);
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
  ): Promise<void> {
    const ref = firestoreDb.collection(AI_USAGE_COLLECTION).doc(provider);

    await ref.set(
      {
        totalInputTokens: admin.firestore.FieldValue.increment(inputTokens),
        totalOutputTokens: admin.firestore.FieldValue.increment(outputTokens),
        budgetConsumedUsd: admin.firestore.FieldValue.increment(costUsd),
        totalRequests: admin.firestore.FieldValue.increment(1),
        model,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    logger.debug('AI usage recorded', { provider, model, inputTokens, outputTokens, costUsd });
  },

  /** Returns usage records for all providers (for the admin dashboard). */
  async getAllUsage(): Promise<Record<string, AiUsageRecord>> {
    const snapshot = await firestoreDb.collection(AI_USAGE_COLLECTION).get();
    const result: Record<string, AiUsageRecord> = {};
    snapshot.forEach(doc => {
      result[doc.id] = doc.data() as AiUsageRecord;
    });
    return result;
  },

  /**
   * Updates the budget limit for a provider.
   * Creates the document if it doesn't exist yet.
   * Called from the admin API — the sole way to change the limit at runtime.
   */
  async updateBudgetLimit(provider: string, budgetLimitUsd: number): Promise<void> {
    await firestoreDb
      .collection(AI_USAGE_COLLECTION)
      .doc(provider)
      .set({ budgetLimitUsd }, { merge: true });

    logger.info('AI budget limit updated', { provider, budgetLimitUsd });
  },
};
