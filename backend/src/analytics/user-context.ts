/**
 * The user fields stamped on every event (role, tier, group, age group, country) and
 * whether we may attach the user id at all (analytics consent). Cached for a minute so a
 * busy client does not cause a Firestore read per event batch.
 */
import { accessService } from '../services/access.service';
import { profileRepository } from '../repositories/profile.repository';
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
    // No profile yet = no age group known: consent defaults on (as for a new adult profile).
    const consent = profile ? profile.consent?.analytics !== false : true;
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

/** Fields to merge into an event for this user — without the user id when consent is off. */
export async function userFields(uid: string | undefined): Promise<Record<string, string | null>> {
  if (!uid) return {};
  const ctx = await eventUserContext(uid);
  const { consent, ...fields } = ctx;
  return { ...fields, user_id: consent ? uid : null };
}

export function _clearEventUserContextCache(): void {
  cache.clear();
}
