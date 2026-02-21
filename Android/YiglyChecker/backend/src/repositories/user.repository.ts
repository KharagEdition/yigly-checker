import * as admin from 'firebase-admin';
import { firestoreDb } from '../config/firebase';
import type { FirestoreUser } from '../types';

const USERS_COLLECTION = 'users';

export const userRepository = {
  async getById(uid: string): Promise<FirestoreUser | null> {
    const doc = await firestoreDb.collection(USERS_COLLECTION).doc(uid).get();
    if (!doc.exists) return null;
    return doc.data() as FirestoreUser;
  },

  async upsert(user: Omit<FirestoreUser, 'createdAt' | 'lastSeenAt'>): Promise<FirestoreUser> {
    const ref = firestoreDb.collection(USERS_COLLECTION).doc(user.uid);
    const now = admin.firestore.Timestamp.now();
    const existing = await ref.get();

    if (existing.exists) {
      await ref.update({ ...user, lastSeenAt: now });
    } else {
      await ref.set({ ...user, createdAt: now, lastSeenAt: now });
    }

    const updated = await ref.get();
    return updated.data() as FirestoreUser;
  },

  async updateFcmToken(uid: string, fcmToken: string): Promise<void> {
    await firestoreDb.collection(USERS_COLLECTION).doc(uid).update({ fcmToken });
  },
};
