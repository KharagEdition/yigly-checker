import { firestoreDb } from '../config/firebase';
import logger from '../utils/logger';

const BLOCKED_USERS_COLLECTION = 'blocked_users';
const CACHE_TTL_MS = 60_000; // 60 seconds

// ─── In-memory blocklist cache ────────────────────────────────────────────────
// Refreshed from Firestore at most once per TTL window, and marked stale whenever a user is
// blocked or unblocked. A failed refresh keeps the last good list and retries after
// RETRY_AFTER_ERROR_MS (security audit 2026-11-04, BE-23: it used to let everyone through, and a
// block or unblock emptied the list until the next successful read).

const RETRY_AFTER_ERROR_MS = 10_000;

interface BlocklistCache {
  uids: Set<string>;
  expiresAt: number;
  /** False until the first successful read. */
  loaded: boolean;
}

let cache: BlocklistCache = { uids: new Set(), expiresAt: 0, loaded: false };
/** One Firestore read at a time, however many requests find the cache stale. */
let refreshing: Promise<void> | null = null;

async function refreshCache(): Promise<void> {
  try {
    const snapshot = await firestoreDb.collection(BLOCKED_USERS_COLLECTION).get();
    cache = {
      uids: new Set(snapshot.docs.map((doc) => doc.id)),
      expiresAt: Date.now() + CACHE_TTL_MS,
      loaded: true,
    };
  } catch (err) {
    cache.expiresAt = Date.now() + RETRY_AFTER_ERROR_MS;
    // Nothing to fall back on yet: let the caller decide (blocklistMiddleware fails open).
    if (!cache.loaded) throw err;
    logger.error('Failed to refresh blocklist, using the last good list', {
      err: (err as Error).message,
      blocked: cache.uids.size,
    });
  }
}

function markStale(): void {
  cache.expiresAt = 0;
}

/** Tests only. */
export function resetBlocklistCache(): void {
  cache = { uids: new Set(), expiresAt: 0, loaded: false };
}

// ─── Repository ───────────────────────────────────────────────────────────────

export const blocklistRepository = {
  /**
   * Returns true if the uid is on the blocklist.
   *
   * Checks the in-memory cache first; refreshes from Firestore when stale. Throws only if
   * Firestore has never been readable since start-up — callers should handle it (fail-open).
   */
  async isBlocked(uid: string): Promise<boolean> {
    if (Date.now() >= cache.expiresAt) {
      refreshing ??= refreshCache().finally(() => {
        refreshing = null;
      });
      await refreshing;
    }
    return cache.uids.has(uid);
  },

  async blockUser(uid: string, reason?: string): Promise<void> {
    await firestoreDb.collection(BLOCKED_USERS_COLLECTION).doc(uid).set({
      blockedAt: new Date().toISOString(),
      reason: reason ?? null,
    });
    cache.uids.add(uid);
    markStale();
    logger.info('User blocked', { uid, reason });
  },

  async unblockUser(uid: string): Promise<void> {
    await firestoreDb.collection(BLOCKED_USERS_COLLECTION).doc(uid).delete();
    cache.uids.delete(uid);
    markStale();
    logger.info('User unblocked', { uid });
  },
};
