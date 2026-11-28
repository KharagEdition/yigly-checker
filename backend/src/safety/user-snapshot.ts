/**
 * The consent snapshot stored with each safety row: what the user had agreed to at the time of
 * the request (plan §4.2). Read from the profile, cached for a minute; dropped when the profile is
 * saved or the account deleted (forgetSafetyUserSnapshot), so a new choice applies at once.
 *
 *   research_ok — adult (a known age group of 18 or over) AND research consent on. Only these
 *                 users' text may ever be used to improve rules or train models (D4.3).
 *   under_18    — true / false when the age group is known; null when there is no profile or the
 *                 user chose not to say. Under-18 text is kept for safety only (D4.4).
 */
import { profileRepository } from '../repositories/profile.repository';
import { allowsPersonalData, type ProfileDoc } from '../domain/profile';
import logger from '../utils/logger';

export interface SafetyUserSnapshot {
  analytics: boolean;
  research: boolean;
  age_group: string | null;
  under_18: boolean | null;
  research_ok: boolean;
}

export const NO_USER_SNAPSHOT: Readonly<SafetyUserSnapshot> = Object.freeze({
  analytics: false,
  research: false,
  age_group: null,
  under_18: null,
  research_ok: false,
});

const ADULT_AGE_GROUPS = new Set(['18_24', '25_34', '35_44', '45_54', '55_plus']);

export function snapshotFromProfile(profile: Pick<ProfileDoc, 'ageGroup' | 'consent'> | null | undefined): SafetyUserSnapshot {
  if (!profile) return { ...NO_USER_SNAPSHOT };
  const age = profile.ageGroup ?? null;
  const research = profile.consent?.research === true;
  return {
    analytics: allowsPersonalData(profile),
    research,
    age_group: age,
    under_18: age === 'under_18' ? true : age && ADULT_AGE_GROUPS.has(age) ? false : null,
    research_ok: research && age !== null && ADULT_AGE_GROUPS.has(age),
  };
}

const TTL_MS = 60_000;
const cache = new Map<string, { snap: SafetyUserSnapshot; expiresAt: number }>();

export async function safetyUserSnapshot(uid: string | null | undefined): Promise<SafetyUserSnapshot> {
  if (!uid) return { ...NO_USER_SNAPSHOT };
  const hit = cache.get(uid);
  if (hit && hit.expiresAt > Date.now()) return hit.snap;
  try {
    const snap = snapshotFromProfile(await profileRepository.get(uid));
    cache.set(uid, { snap, expiresAt: Date.now() + TTL_MS });
    return snap;
  } catch (err) {
    // Unknown = the strictest reading: no research use, age unknown.
    logger.warn('Could not load profile for safety snapshot', { uid, err: (err as Error).message });
    return { ...NO_USER_SNAPSHOT };
  }
}

export function forgetSafetyUserSnapshot(uid: string): void {
  cache.delete(uid);
}

export function _clearSafetyUserSnapshotCache(): void {
  cache.clear();
}
