import { firestoreDb } from '../config/firebase';
import {
  defaultConsent,
  PROFILE_SCHEMA_VERSION,
  type AgeGroup,
  type ProfileDoc,
} from '../domain/profile';

const COLLECTION = 'user_profiles';

export type ProfilePatch = Partial<
  Omit<ProfileDoc, 'userId' | 'consent' | 'createdAt' | 'updatedAt' | 'schemaVersion'>
> & { consent?: Partial<Pick<ProfileDoc['consent'], 'analytics' | 'marketing' | 'research'>> };

export const profileRepository = {
  async get(uid: string): Promise<ProfileDoc | null> {
    const doc = await firestoreDb.collection(COLLECTION).doc(uid).get();
    return doc.exists ? (doc.data() as ProfileDoc) : null;
  },

  /** Creates the profile on first save; later saves merge the given fields only. */
  async upsert(uid: string, patch: ProfilePatch): Promise<ProfileDoc> {
    const ref = firestoreDb.collection(COLLECTION).doc(uid);
    const existing = await ref.get();
    const now = new Date().toISOString();
    const current = existing.exists ? (existing.data() as ProfileDoc) : null;

    const ageGroup: AgeGroup | undefined = patch.ageGroup ?? current?.ageGroup;
    const { consent: consentPatch, preferences: prefsPatch, ...fields } = patch;
    // Preferences merge field by field, so each app can save one setting at a time.
    const preferences = prefsPatch ? { ...(current?.preferences ?? {}), ...prefsPatch } : current?.preferences;

    const consent = current
      ? {
          ...current.consent,
          ...consentPatch,
          ...(consentPatch ? { consentedAt: now } : {}),
        }
      : { ...defaultConsent(ageGroup, now), ...consentPatch };

    // Moving into the under-18 group switches analytics off unless explicitly set in the same request.
    if (patch.ageGroup === 'under_18' && consentPatch?.analytics === undefined) {
      consent.analytics = false;
    }
    // Research use is never allowed for under-18s, not even when asked for in the request (D4.4).
    if (ageGroup === 'under_18') consent.research = false;

    const next: ProfileDoc = {
      ...(current ?? { userId: uid, createdAt: now }),
      ...fields,
      ...(preferences ? { preferences } : {}),
      userId: uid,
      consent,
      updatedAt: now,
      schemaVersion: PROFILE_SCHEMA_VERSION,
    } as ProfileDoc;

    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined));
    await ref.set(clean);
    return clean as unknown as ProfileDoc;
  },

  async delete(uid: string): Promise<void> {
    await firestoreDb.collection(COLLECTION).doc(uid).delete();
  },
};
