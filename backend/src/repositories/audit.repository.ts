import { firestoreDb } from '../config/firebase';
import logger from '../utils/logger';

const COLLECTION = 'audit_log';

export interface AuditEntry {
  id?: string;
  /** uid of the person, or 'admin-key' while admin routes use the shared secret. */
  actor: string;
  action: string;
  targetType: 'user' | 'group' | 'config' | 'limits' | 'feedback';
  targetId: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  createdAt: string;
}

export const auditRepository = {
  /** Never throws: an audit-write failure must not undo or block the admin action. */
  async record(entry: Omit<AuditEntry, 'createdAt' | 'id'>): Promise<void> {
    try {
      const doc = Object.fromEntries(
        Object.entries({ ...entry, createdAt: new Date().toISOString() }).filter(([, v]) => v !== undefined),
      );
      await firestoreDb.collection(COLLECTION).add(doc);
    } catch (err) {
      logger.error('Failed to write audit log entry', { action: entry.action, err: (err as Error).message });
    }
  },

  async list(limit = 50, targetId?: string): Promise<AuditEntry[]> {
    let q: FirebaseFirestore.Query = firestoreDb.collection(COLLECTION);
    if (targetId) q = q.where('targetId', '==', targetId);
    const snap = await q.orderBy('createdAt', 'desc').limit(limit).get();
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditEntry, 'id'>) }));
  },
};
