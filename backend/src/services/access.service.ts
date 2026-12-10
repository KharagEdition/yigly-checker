/**
 * Resolves what a user is allowed to do and how much they may use.
 *
 * Reads the user, their group and any override from Firestore, applies the rules in
 * `domain/access.ts`, and caches the answer briefly so it is not re-read on every request.
 * Fails safe: if the lookup fails, the user gets the default (free) tier, never more.
 */
import { firestoreDb } from '../config/firebase';
import { configRepository } from '../repositories/config.repository';
import { groupRepository } from '../repositories/group.repository';
import { limitOverrideRepository } from '../repositories/limit-override.repository';
import { resolveAccess, type ResolvedAccess, type UserRole } from '../domain/access';
import { planFromTier, type StoredTier } from '../domain/plans';
import { hasActiveGrant } from '../domain/premium-grants';
import type { FirestoreUser, UserTier } from '../types';
import logger from '../utils/logger';

const USERS_COLLECTION = 'users';
const CACHE_TTL_MS = 30_000;

const cache = new Map<string, { access: ResolvedAccess; expiresAt: number }>();

async function load(uid: string): Promise<ResolvedAccess> {
  const defaultTier = await configRepository.getDefaultTier();
  const tierConfigs: Record<UserTier, { dailyTokens: number; maxRequestTokens: number }> = {
    free: await configRepository.getTokenLimitsForTier('free'),
    paid: await configRepository.getTokenLimitsForTier('paid'),
  };

  const wordLimits = await configRepository.getWordLimits();

  const userDoc = await firestoreDb.collection(USERS_COLLECTION).doc(uid).get();
  const user = userDoc.data() as FirestoreUser | undefined;

  // The user's own tier, ignoring an expired temporary upgrade.
  let userTier: StoredTier = user?.tier ?? defaultTier;
  if (user?.tierExpiresAt && new Date(user.tierExpiresAt) < new Date()) userTier = defaultTier;
  // One plan per account: Premium from a Play purchase or a referral reward lifts the user's own tier
  // while it runs, and never lowers it (domain/premium-grants.ts).
  if (hasActiveGrant(user?.premiumGrants) && planFromTier(userTier) !== 'premium') userTier = 'premium';

  const [group, override] = await Promise.all([
    user?.groupId ? groupRepository.get(user.groupId) : Promise.resolve(null),
    limitOverrideRepository.get(uid),
  ]);

  return resolveAccess({
    role: user?.role as UserRole | undefined,
    groupId: user?.groupId ?? null,
    userTier,
    group,
    override,
    tierLimitsFor: (t) => tierConfigs[t],
    planLimitsFor: (p) => wordLimits[p],
  });
}

export const accessService = {
  async getAccess(uid: string): Promise<ResolvedAccess> {
    const hit = cache.get(uid);
    if (hit && hit.expiresAt > Date.now()) return hit.access;

    try {
      const access = await load(uid);
      cache.set(uid, { access, expiresAt: Date.now() + CACHE_TTL_MS });
      return access;
    } catch (err) {
      logger.error('Failed to resolve access, using free defaults', { uid, err: (err as Error).message });
      const tierLimits = await configRepository.getTokenLimitsForTier('free').catch(() => ({
        dailyTokens: 5000,
        maxRequestTokens: 5000,
      }));
      return resolveAccess({ userTier: 'free', tierLimitsFor: () => tierLimits });
    }
  },

  /** Call after changing a user's role, group, tier or limits so the change applies at once. */
  invalidate(uid: string): void {
    cache.delete(uid);
  },

  /** Call after changing a group's limits or tier (affects all members). */
  invalidateAll(): void {
    cache.clear();
  },
};
