/** The real UserSource: users, user_profiles and user_word_usage in Firestore, read in pages. */
import * as admin from 'firebase-admin';
import { firestoreDb } from '../../config/firebase';
import { configRepository } from '../../repositories/config.repository';
import type { ProfileDoc } from '../../domain/profile';
import type { SnapshotUser } from './users-daily';
import type { UserPage, UserSource } from './snapshot.service';

export const firestoreUserSource: UserSource = {
  async *pages(pageSize: number): AsyncIterable<UserPage> {
    let last: string | null = null;
    for (;;) {
      let q = firestoreDb.collection('users').orderBy(admin.firestore.FieldPath.documentId()).limit(pageSize);
      if (last) q = q.startAfter(last);
      const snap = await q.get();
      if (snap.empty) return;
      const ids = snap.docs.map((d) => d.id);
      const [profiles, usage] = await Promise.all([
        firestoreDb.getAll(...ids.map((id) => firestoreDb.collection('user_profiles').doc(id))),
        firestoreDb.getAll(...ids.map((id) => firestoreDb.collection('user_word_usage').doc(id))),
      ]);
      yield {
        users: snap.docs.map((d) => ({ ...(d.data() as Omit<SnapshotUser, 'uid'>), uid: d.id })),
        profiles: profiles.map((p) => (p.exists ? (p.data() as ProfileDoc) : null)),
        usage: usage.map((u) => (u.exists ? (u.data() as Record<string, unknown>) : null)),
      };
      if (snap.size < pageSize) return;
      last = ids[ids.length - 1];
    }
  },
  /** Deletion tombstones (account.service.ts) last 31 days; filtered by time here (no composite index). */
  async deletedSince(since: Date): Promise<string[]> {
    const snap = await firestoreDb.collection('blocked_users').where('reason', '==', 'account_deleted').get();
    const from = since.toISOString();
    return snap.docs.filter((d) => String(d.data().blockedAt ?? '') >= from).map((d) => d.id);
  },
  defaultTier: () => configRepository.getDefaultTier(),
  wordLimits: () => configRepository.getWordLimits(),
};
