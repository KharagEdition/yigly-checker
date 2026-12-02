/**
 * Names, emails and roles of users for the analytics drill-down, from Firestore `users/{uid}`.
 * Reads only those three fields; the dashboard never queries Firestore itself.
 */
import { firestoreDb } from '../../config/firebase';
import type { UserDirectory } from './users.router';

const USERS = 'users';
/** Firestore getAll takes at most this many refs per call in practice; we never ask for more. */
const MAX_UIDS = 100;

export const firestoreUserDirectory: UserDirectory = {
  async getMany(uids) {
    const out = new Map<string, { uid: string; email: string | null; name: string | null; role: string | null }>();
    const unique = [...new Set(uids)].slice(0, MAX_UIDS);
    if (!unique.length) return out;
    const snaps = await firestoreDb.getAll(...unique.map((uid) => firestoreDb.collection(USERS).doc(uid)), {
      fieldMask: ['email', 'name', 'role'],
    });
    for (const s of snaps) {
      if (!s.exists) continue;
      const d = s.data() as { email?: string; name?: string; role?: string };
      out.set(s.id, { uid: s.id, email: d.email || null, name: d.name || null, role: d.role || null });
    }
    return out;
  },

  async searchEmailPrefix(prefix, limit) {
    const p = prefix.trim().toLowerCase();
    if (!p) return [];
    // Range on one field: served by Firestore's automatic single-field index.
    const snap = await firestoreDb
      .collection(USERS)
      .where('email', '>=', p)
      .where('email', '<', `${p}`)
      .limit(Math.min(limit, MAX_UIDS))
      .select()
      .get();
    return snap.docs.map((d) => d.id);
  },
};
