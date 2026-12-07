import { randomUUID } from 'crypto';
import { firestoreDb } from '../config/firebase';
import {
  EMPTY_AI_PREFERENCES,
  type AiPreferences,
  type CustomAssistant,
  type CustomTone,
} from '../domain/ai-preferences';

/** users/{uid}/settings/ai — removed with the account (account.service recursiveDelete). */
const docFor = (uid: string) => firestoreDb.collection('users').doc(uid).collection('settings').doc('ai');

/** A new entry gets an id; an id the client kept stays. */
const withId = <T extends { id?: string }>(prefix: string) => (e: T): T & { id: string } => ({
  ...e,
  id: e.id ?? `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
});

export interface AiPreferencesPatch {
  tones?: Array<Omit<CustomTone, 'id'> & { id?: string }>;
  grammarNotes?: string;
  assistants?: Array<Omit<CustomAssistant, 'id'> & { id?: string }>;
}

function normalise(data: Partial<AiPreferences> | undefined): AiPreferences {
  return {
    tones: Array.isArray(data?.tones) ? data!.tones : [],
    grammarNotes: typeof data?.grammarNotes === 'string' ? data!.grammarNotes : '',
    assistants: Array.isArray(data?.assistants) ? data!.assistants : [],
    ...(data?.updatedAt ? { updatedAt: data.updatedAt } : {}),
  };
}

export const aiPreferencesRepository = {
  async get(uid: string): Promise<AiPreferences> {
    const snap = await docFor(uid).get();
    return snap.exists ? normalise(snap.data() as Partial<AiPreferences>) : { ...EMPTY_AI_PREFERENCES };
  },

  /** Each field given replaces the stored one; the others stay. */
  async update(uid: string, patch: AiPreferencesPatch): Promise<AiPreferences> {
    const ref = docFor(uid);
    return firestoreDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists ? normalise(snap.data() as Partial<AiPreferences>) : { ...EMPTY_AI_PREFERENCES };
      const next: AiPreferences = {
        tones: patch.tones ? patch.tones.map(withId('tn')) : current.tones,
        grammarNotes: patch.grammarNotes ?? current.grammarNotes,
        assistants: patch.assistants ? patch.assistants.map(withId('as')) : current.assistants,
        updatedAt: new Date().toISOString(),
      };
      // Firestore rejects undefined: drop an unset presetId.
      next.assistants = next.assistants.map((a) => (a.presetId ? a : (({ presetId: _p, ...rest }) => rest)(a) as CustomAssistant));
      tx.set(ref, next);
      return next;
    });
  },

  /** Deletes everything saved (any plan: a lapsed Premium user can still remove their data). */
  async clear(uid: string): Promise<void> {
    await docFor(uid).delete();
  },
};
