import { firestoreDb } from '../config/firebase';
import logger from '../utils/logger';

const BLOCKED_USERS_COLLECTION = 'blocked_users';
const CACHE_TTL_MS = 60_000; // 60 seconds

// ─── In-memory blocklist cache ────────────────────────────────────────────────
// Refreshed from Firestore at most once per TTL window.
// Invalidated immediately whenever a user is blocked or unblocked.

interface BlocklistCache {
  uids: Set<string>;
  expiresAt: number;
}

let cache: BlocklistCache = { uids: new Set(), expiresAt: 0 };

async function refreshCache(): Promise<void> {
  const snapshot = await firestoreDb.collection(BLOCKED_USERS_COLLECTION).get();
  cache = {
    uids: new Set(snapshot.docs.map((doc) => doc.id)),
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
}

function invalidateCache(): void {
  cache = { uids: new Set(), expiresAt: 0 };
}

// ─── Repository ───────────────────────────────────────────────────────────────

export const blocklistRepository = {
  /**
   * Returns true if the uid is on the blocklist.
   *
   * Checks the in-memory cache first; refreshes from Firestore when stale.
   * Throws if Firestore is unreachable — callers should handle gracefully (fail-open).
   */
  async isBlocked(uid: string): Promise<boolean> {
    if (Date.now() >= cache.expiresAt) {
      await refreshCache();
    }
    return cache.uids.has(uid);
  },

  async blockUser(uid: string, reason?: string): Promise<void> {
    await firestoreDb.collection(BLOCKED_USERS_COLLECTION).doc(uid).set({
      blockedAt: new Date().toISOString(),
      reason: reason ?? null,
    });
    invalidateCache();
    logger.info('User blocked', { uid, reason });
  },

  async unblockUser(uid: string): Promise<void> {
    await firestoreDb.collection(BLOCKED_USERS_COLLECTION).doc(uid).delete();
    invalidateCache();
    logger.info('User unblocked', { uid });
  },
};
