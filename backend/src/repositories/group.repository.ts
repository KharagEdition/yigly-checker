import { firestoreDb } from '../config/firebase';
import type { GroupDoc } from '../domain/access';
import { AppError } from '../middleware/error.middleware';

const GROUPS_COLLECTION = 'groups';
const USERS_COLLECTION = 'users';

export interface GroupMember {
  uid: string;
  email: string;
  name: string;
  role: string;
}

export const groupRepository = {
  async list(): Promise<GroupDoc[]> {
    const snap = await firestoreDb.collection(GROUPS_COLLECTION).get();
    return snap.docs.map((d) => d.data() as GroupDoc).sort((a, b) => a.name.localeCompare(b.name));
  },

  async get(id: string): Promise<GroupDoc | null> {
    const doc = await firestoreDb.collection(GROUPS_COLLECTION).doc(id).get();
    return doc.exists ? (doc.data() as GroupDoc) : null;
  },

  async create(group: Omit<GroupDoc, 'createdAt' | 'updatedAt'>): Promise<GroupDoc> {
    const ref = firestoreDb.collection(GROUPS_COLLECTION).doc(group.id);
    if ((await ref.get()).exists) {
      throw new AppError('CONFLICT', `Group "${group.id}" already exists.`, 409);
    }
    const now = new Date().toISOString();
    const doc: GroupDoc = stripUndefined({ ...group, createdAt: now, updatedAt: now });
    await ref.set(doc);
    return doc;
  },

  async update(id: string, patch: Partial<Omit<GroupDoc, 'id' | 'createdAt' | 'createdBy'>>): Promise<GroupDoc> {
    const ref = firestoreDb.collection(GROUPS_COLLECTION).doc(id);
    const existing = await ref.get();
    if (!existing.exists) throw new AppError('NOT_FOUND', `Group "${id}" not found.`, 404);
    const next: GroupDoc = stripUndefined({
      ...(existing.data() as GroupDoc),
      ...patch,
      updatedAt: new Date().toISOString(),
    });
    await ref.set(next);
    return next;
  },

  async delete(id: string): Promise<void> {
    await firestoreDb.collection(GROUPS_COLLECTION).doc(id).delete();
  },

  async countMembers(id: string): Promise<number> {
    const snap = await firestoreDb.collection(USERS_COLLECTION).where('groupId', '==', id).limit(1).get();
    return snap.size;
  },

  async listMembers(id: string, limit = 200): Promise<GroupMember[]> {
    const snap = await firestoreDb.collection(USERS_COLLECTION).where('groupId', '==', id).limit(limit).get();
    return snap.docs.map((d) => {
      const u = d.data();
      return { uid: d.id, email: u.email ?? '', name: u.name ?? '', role: u.role ?? 'user' };
    });
  },
};

/** Firestore rejects `undefined` values. */
function stripUndefined<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}
