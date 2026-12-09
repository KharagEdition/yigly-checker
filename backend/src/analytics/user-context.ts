/**
 * The user fields stamped on every event (role, tier, group, age group, country) and
 * whether we may attach the user id at all. Cached for a minute so a busy client does not
 * cause a Firestore read per event batch.
 *
 * `consent` is false when analytics consent is off, the user is under 18, or there is no
 * profile yet (age unknown). Then the event keeps no user id and, in analytics.track, no
 * linkable ids either (anon_id, session_id, device details, request_id).
 */
import { accessService } from '../services/access.service';
import { profileRepository } from '../repositories/profile.repository';
import { allowsPersonalData } from '../domain/profile';
import logger from '../utils/logger';

export interface EventUserContext {
  consent: boolean;
  role: string | null;
  tier: string | null;
  group_id: string | null;
  age_group: string | null;
  country: string | null;
}

const TTL_MS = 60_000;
const cache = new Map<string, { ctx: EventUserContext; expiresAt: number }>();

export async function eventUserContext(uid: string): Promise<EventUserContext> {
  const hit = cache.get(uid);
  if (hit && hit.expiresAt > Date.now()) return hit.ctx;

  try {
    const [access, profile] = await Promise.all([accessService.getAccess(uid), profileRepository.get(uid)]);
    const consent = allowsPersonalData(profile);
    const ctx: EventUserContext = {
      consent,
      role: access.role,
      tier: access.tier,
      group_id: access.groupId,
      age_group: consent ? (profile?.ageGroup ?? null) : null,
      country: consent ? (profile?.country ?? null) : null,
    };
    cache.set(uid, { ctx, expiresAt: Date.now() + TTL_MS });
    return ctx;
  } catch (err) {
    logger.warn('Could not load user context for analytics', { uid, err: (err as Error).message });
    return { consent: false, role: null, tier: null, group_id: null, age_group: null, country: null };
  }
}

/**
 * Fields to merge into an event for this user — without the user id when consent is off.
 * `consent` travels with them so analytics.track can also drop the linkable ids.
 */
export type UserFields = Partial<Record<'user_id' | 'role' | 'tier' | 'group_id' | 'age_group' | 'country', string | null>> & {
  consent?: boolean;
};

export async function userFields(uid: string | undefined): Promise<UserFields> {
  if (!uid) return {};
  const ctx = await eventUserContext(uid);
  const { consent, ...fields } = ctx;
  return { ...fields, consent, user_id: consent ? uid : null };
}

/** Drops one user's cached context (profile saved, account deleted). */
export function forgetEventUserContext(uid: string): void {
  cache.delete(uid);
}

export function _clearEventUserContextCache(): void {
  cache.clear();
}
