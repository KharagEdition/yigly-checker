import { firestoreDb } from '../config/firebase';
import type { FeedbackDoc, FeedbackFeature, FeedbackRating, FeedbackStatus } from '../domain/feedback';

const COLLECTION = 'feedback';

export interface FeedbackFilter {
  rating?: FeedbackRating;
  feature?: FeedbackFeature;
  status?: FeedbackStatus;
  uid?: string;
}

/** How many recent records the admin list scans before filtering (avoids composite indexes). */
const SCAN_LIMIT = 1000;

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
};
