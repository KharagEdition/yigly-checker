import type { Request, Response, NextFunction } from 'express';
import { firestoreDb } from '../config/firebase';
import { AppError } from './error.middleware';
import logger from '../utils/logger';

const BLOCKED_USERS_COLLECTION = 'blocked_users';
const CACHE_TTL_MS = 60_000; // 60 seconds

// ─── In-memory blocklist cache ────────────────────────────────────────────────
// Refreshed from Firestore at most once per TTL window.
// Invalidated immediately whenever a user is blocked or unblocked via the admin API.

interface BlocklistCache {
  uids: Set<string>;
  expiresAt: number;
}

let cache: BlocklistCache = { uids: new Set(), expiresAt: 0 };

async function refreshCache(): Promise<void> {
  const snapshot = await firestoreDb.collection(BLOCKED_USERS_COLLECTION).get();
  const uids = new Set(snapshot.docs.map(doc => doc.id));
  cache = { uids, expiresAt: Date.now() + CACHE_TTL_MS };
}

/** Call this after block/unblock operations so changes take effect immediately. */
export function invalidateBlocklistCache(): void {
  cache = { uids: new Set(), expiresAt: 0 };
}

/**
 * Rejects requests from suspended accounts with 403 ACCOUNT_SUSPENDED.
 * Must be placed after authMiddleware so req.user is populated.
 * Uses a cached blocklist to avoid a Firestore read on every request.
 */
export async function blocklistMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const uid = req.user?.uid;
  if (!uid) return next();

  if (Date.now() >= cache.expiresAt) {
    try {
      await refreshCache();
    } catch (err) {
      // If Firestore is unreachable, allow the request through rather than blocking all users.
      logger.error('Failed to refresh blocklist cache', { err });
      return next();
    }
  }

  if (cache.uids.has(uid)) {
    logger.warn('Blocked user attempted access', { uid });
    return next(new AppError('ACCOUNT_SUSPENDED', 'Your account has been suspended.', 403));
  }

  next();
}

// ─── Firestore helpers (called from admin router) ─────────────────────────────

export const blocklistRepository = {
  async blockUser(uid: string, reason?: string): Promise<void> {
    await firestoreDb.collection(BLOCKED_USERS_COLLECTION).doc(uid).set({
      blockedAt: new Date().toISOString(),
      reason: reason ?? null,
    });
    invalidateBlocklistCache();
    logger.info('User blocked', { uid, reason });
  },

  async unblockUser(uid: string): Promise<void> {
    await firestoreDb.collection(BLOCKED_USERS_COLLECTION).doc(uid).delete();
    invalidateBlocklistCache();
    logger.info('User unblocked', { uid });
  },
};
