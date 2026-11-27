import { randomUUID } from 'crypto';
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

  /**
   * Creates or updates the user doc. `onCreate` fields (sign-up context) are written only when
   * the doc is created, so a later login never changes where the account was made.
   */
  async upsert(
    user: Omit<FirestoreUser, 'createdAt' | 'lastSeenAt'>,
    onCreate: Pick<FirestoreUser, 'signupPlatform' | 'signupAppVersion' | 'signupIpCountry'> = {},
  ): Promise<FirestoreUser> {
    const ref = firestoreDb.collection(USERS_COLLECTION).doc(user.uid);
    const now = admin.firestore.Timestamp.now();
    const existing = await ref.get();

    // Empty values from a token (e.g. no name or photo yet) never overwrite saved ones.
    const fields = Object.fromEntries(Object.entries(user).filter(([, v]) => v !== '' && v !== undefined));
    if (existing.exists) {
      await ref.update({ ...fields, lastSeenAt: now });
    } else {
      await ref.set({ email: '', name: '', photoUrl: '', ...fields, ...onCreate, role: 'user', schemaVersion: 1, createdAt: now, lastSeenAt: now });
    }

    const updated = await ref.get();
    return updated.data() as FirestoreUser;
  },

  async getByEmail(email: string): Promise<FirestoreUser | null> {
    const snap = await firestoreDb
      .collection(USERS_COLLECTION)
      .where('email', '==', email.trim().toLowerCase())
      .limit(1)
      .get();
    if (snap.empty) {
      // Older accounts may have stored the email with its original casing.
      const exact = await firestoreDb.collection(USERS_COLLECTION).where('email', '==', email.trim()).limit(1).get();
      return exact.empty ? null : (exact.docs[0].data() as FirestoreUser);
    }
    return snap.docs[0].data() as FirestoreUser;
  },

  /** Admin: set role and/or group. Pass groupId null to remove the user from their group. */
  async setAccess(uid: string, patch: { role?: FirestoreUser['role']; groupId?: string | null }): Promise<void> {
    const update: Record<string, unknown> = {};
    if (patch.role !== undefined) update.role = patch.role;
    if (patch.groupId !== undefined) {
      update.groupId = patch.groupId === null ? admin.firestore.FieldValue.delete() : patch.groupId;
    }
    if (Object.keys(update).length === 0) return;
    await firestoreDb.collection(USERS_COLLECTION).doc(uid).update(update);
  },

  /** Signs the user out everywhere: every refresh token issued before this call stops working. */
  async revokeTokens(uid: string): Promise<void> {
    await firestoreDb.collection(USERS_COLLECTION).doc(uid).update({ tokenGen: randomUUID() });
  },

  async updateFcmToken(uid: string, fcmToken: string): Promise<void> {
    await firestoreDb.collection(USERS_COLLECTION).doc(uid).update({ fcmToken });
  },
};
