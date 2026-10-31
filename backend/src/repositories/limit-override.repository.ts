import { firestoreDb } from '../config/firebase';
import type { LimitOverrideDoc } from '../domain/access';

const COLLECTION = 'user_limit_overrides';

export const limitOverrideRepository = {
  async get(uid: string): Promise<LimitOverrideDoc | null> {
    const doc = await firestoreDb.collection(COLLECTION).doc(uid).get();
    return doc.exists ? (doc.data() as LimitOverrideDoc) : null;
  },

  async set(override: Omit<LimitOverrideDoc, 'createdAt'>): Promise<LimitOverrideDoc> {
    const doc: LimitOverrideDoc = {
      ...override,
      createdAt: new Date().toISOString(),
    };
    const clean = Object.fromEntries(Object.entries(doc).filter(([, v]) => v !== undefined));
    await firestoreDb.collection(COLLECTION).doc(override.userId).set(clean);
    return doc;
  },

  async delete(uid: string): Promise<void> {
    await firestoreDb.collection(COLLECTION).doc(uid).delete();
  },
};
