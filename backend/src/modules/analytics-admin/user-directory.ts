/**
 * Names, emails and roles of users for the analytics drill-down, from Firestore `users/{uid}`.
 * Reads only those three fields; the dashboard never queries Firestore itself.
 */
import { firestoreDb } from '../../config/firebase';
import { allowsPersonalData, type ProfileDoc } from '../../domain/profile';
import type { UserDirectory } from './users.router';

const USERS = 'users';
const PROFILES = 'user_profiles';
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
    const typed = prefix.trim();
    if (!typed) return [];
    const n = Math.min(limit, MAX_UIDS);
    // Range on one field: served by Firestore's automatic single-field index. Lower-case first
    // (how emails are stored now), then as typed (older accounts kept their casing).
    const ids: string[] = [];
    for (const p of [...new Set([typed.toLowerCase(), typed])]) {
      const snap = await firestoreDb.collection(USERS).where('email', '>=', p).where('email', '<', `${p}\uf8ff`).limit(n).select().get();
      for (const d of snap.docs) if (!ids.includes(d.id)) ids.push(d.id);
    }
    return ids.slice(0, n);
  },

  async consentingNow(uids) {
    const unique = [...new Set(uids)].slice(0, MAX_UIDS);
    const ok = new Set<string>();
    if (!unique.length) return ok;
    const [users, profiles] = await Promise.all([
      firestoreDb.getAll(...unique.map((uid) => firestoreDb.collection(USERS).doc(uid)), { fieldMask: ['role'] }),
      firestoreDb.getAll(...unique.map((uid) => firestoreDb.collection(PROFILES).doc(uid)), { fieldMask: ['ageGroup', 'consent'] }),
    ]);
    const exists = new Set(users.filter((s) => s.exists).map((s) => s.id));
    for (const p of profiles) {
      if (exists.has(p.id) && p.exists && allowsPersonalData(p.data() as Pick<ProfileDoc, 'ageGroup' | 'consent'>)) ok.add(p.id);
    }
    return ok;
  },
};
