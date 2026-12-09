import { firestoreDb } from '../config/firebase';
import {
  FEEDBACK_TEXT_FIELDS,
  FEEDBACK_TEXT_RETENTION_DAYS,
  type FeedbackDoc,
  type FeedbackFeature,
  type FeedbackRating,
  type FeedbackStatus,
} from '../domain/feedback';

const COLLECTION = 'feedback';

export interface FeedbackFilter {
  rating?: FeedbackRating;
  feature?: FeedbackFeature;
  status?: FeedbackStatus;
  uid?: string;
}

/** How many recent records the admin list scans before filtering (avoids composite indexes). */
const SCAN_LIMIT = 1000;
/** Firestore allows 500 writes per batch; stay under it. */
const BATCH_SIZE = 400;

const NO_TEXT = Object.fromEntries(FEEDBACK_TEXT_FIELDS.map((f) => [f, null]));

export const feedbackRepository = {
  newId(): string {
    return firestoreDb.collection(COLLECTION).doc().id;
  },

  async create(doc: FeedbackDoc): Promise<FeedbackDoc> {
    await firestoreDb.collection(COLLECTION).doc(doc.id).set(doc);
    return doc;
  },

  async get(id: string): Promise<FeedbackDoc | null> {
    const snap = await firestoreDb.collection(COLLECTION).doc(id).get();
    return snap.exists ? (snap.data() as FeedbackDoc) : null;
  },

  /** Newest first. Filters are applied to the most recent SCAN_LIMIT records. */
  async list(filter: FeedbackFilter, limit = 50): Promise<FeedbackDoc[]> {
    const snap = await firestoreDb.collection(COLLECTION).orderBy('createdAt', 'desc').limit(SCAN_LIMIT).get();
    return snap.docs
      .map((d) => d.data() as FeedbackDoc)
      .filter(
        (f) =>
          (!filter.rating || f.rating === filter.rating) &&
          (!filter.feature || f.feature === filter.feature) &&
          (!filter.status || f.status === filter.status) &&
          (!filter.uid || f.uid === filter.uid),
      )
      .slice(0, limit);
  },

  async setStatus(id: string, status: FeedbackStatus, reviewNote: string | null): Promise<FeedbackDoc | null> {
    const ref = firestoreDb.collection(COLLECTION).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const update = { status, reviewNote, reviewedAt: new Date().toISOString() };
    await ref.update(update);
    return { ...(snap.data() as FeedbackDoc), ...update };
  },

  /** Deletes every record of one user (account deletion). Returns how many were deleted. */
  async deleteByUid(uid: string): Promise<number> {
    let deleted = 0;
    for (;;) {
      const snap = await firestoreDb.collection(COLLECTION).where('uid', '==', uid).limit(BATCH_SIZE).get();
      if (snap.empty) return deleted;
      const batch = firestoreDb.batch();
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      deleted += snap.size;
    }
  },

  /**
   * Retention: nulls the text fields of records whose textExpiresAt has passed, keeping the
   * verdict, and clears textExpiresAt so they are not picked up again. Returns how many.
   */
  async stripExpiredText(now = new Date()): Promise<number> {
    let stripped = 0;
    for (;;) {
      const snap = await firestoreDb
        .collection(COLLECTION)
        .where('textExpiresAt', '<=', now.toISOString())
        .limit(BATCH_SIZE)
        .get();
      if (snap.empty) return stripped;
      const batch = firestoreDb.batch();
      snap.docs.forEach((d) => batch.update(d.ref, { ...NO_TEXT, textExpiresAt: null }));
      await batch.commit();
      stripped += snap.size;
    }
  },

  /**
   * One-off for records written before textExpiresAt existed: gives each one with text an
   * expiry of createdAt + FEEDBACK_TEXT_RETENTION_DAYS, so stripExpiredText handles them.
   */
  async backfillTextExpiry(): Promise<number> {
    const snap = await firestoreDb.collection(COLLECTION).get();
    const todo = snap.docs.filter((d) => {
      const f = d.data() as FeedbackDoc;
      return f.textExpiresAt === undefined && FEEDBACK_TEXT_FIELDS.some((k) => f[k] != null);
    });
    for (let i = 0; i < todo.length; i += BATCH_SIZE) {
      const batch = firestoreDb.batch();
      for (const d of todo.slice(i, i + BATCH_SIZE)) {
        const created = Date.parse((d.data() as FeedbackDoc).createdAt) || Date.now();
        batch.update(d.ref, {
          textExpiresAt: new Date(created + FEEDBACK_TEXT_RETENTION_DAYS * 86_400_000).toISOString(),
        });
      }
      await batch.commit();
    }
    return todo.length;
  },
};
