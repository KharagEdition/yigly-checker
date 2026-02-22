import * as admin from 'firebase-admin';
import { firestoreDb } from '../config/firebase';
import { env } from '../config/env';
import logger from '../utils/logger';
import type { AppConfig } from '../types';

const CONFIG_COLLECTION = 'app_config';
const SETTINGS_DOC = 'settings';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ─── Defaults ─────────────────────────────────────────────────────────────────
// Used when no config document exists in Firestore yet.
// The USER_DAILY_QUOTA env var seeds this so existing deployments work unchanged.

const DEFAULT_CONFIG: Omit<AppConfig, 'updatedAt'> = {
  userDailyQuota: parseInt(env.USER_DAILY_QUOTA, 10),
  aiBudgetLimitUsd: 10.00,
};

// ─── In-memory cache ──────────────────────────────────────────────────────────
// Limits Firestore reads to once per TTL window across all requests.

interface ConfigCache {
  data: AppConfig;
  expiresAt: number;
}

let cache: ConfigCache | null = null;

function invalidateConfigCache(): void {
  cache = null;
}

// ─── Repository ───────────────────────────────────────────────────────────────

export const configRepository = {
  /**
   * Returns the current app configuration.
   *
   * Reads from Firestore `app_config/settings` (cached for 5 minutes).
   * Falls back to environment-variable defaults if no document exists yet.
   * All operational settings should be read through this method rather than
   * from `env` directly, so they can be updated at runtime via the admin API.
   */
  async get(): Promise<AppConfig> {
    const now = Date.now();
    if (cache && cache.expiresAt > now) {
      return cache.data;
    }

    const doc = await firestoreDb.collection(CONFIG_COLLECTION).doc(SETTINGS_DOC).get();

    const data: AppConfig = doc.exists
      ? { ...DEFAULT_CONFIG, ...(doc.data() as Partial<AppConfig>) }
      : { ...DEFAULT_CONFIG };

    cache = { data, expiresAt: now + CACHE_TTL_MS };
    return data;
  },

  /**
   * Merges `partial` into the `app_config/settings` document and returns
   * the updated config. Immediately invalidates the in-memory cache so
   * the new values take effect on the very next request.
   *
   * Called exclusively from the admin API — the sole path for runtime changes.
   */
  async update(partial: Partial<Omit<AppConfig, 'updatedAt'>>): Promise<AppConfig> {
    await firestoreDb
      .collection(CONFIG_COLLECTION)
      .doc(SETTINGS_DOC)
      .set(
        { ...partial, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
        { merge: true },
      );

    invalidateConfigCache();
    logger.info('App config updated', partial);
    return this.get();
  },
};
