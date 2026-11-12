import * as admin from 'firebase-admin';
import { firestoreDb } from '../config/firebase';
import type { FirestoreDocument } from '../types';
import { AppError } from '../middleware/error.middleware';

const USERS_COLLECTION = 'users';
const DOCUMENTS_SUBCOLLECTION = 'documents';

/** Most documents one user can keep. Bounds what the list and account deletion have to read. */
export const MAX_DOCUMENTS_PER_USER = 500;

/** Fields the document list returns: everything but richContent, which can be 400 k characters. */
const LIST_FIELDS = ['title', 'content', 'preview', 'lastEdited', 'corrections', 'userId'] as const;

/** Stored on every write so stats can be summed without reading document bodies. */
export function wordCountOf(content: string): number {
  const trimmed = content.trim();
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length;
}

export interface DocumentStats {
  documentCount: number;
  totalWords: number;
  totalCorrections: number;
}

function docsRef(uid: string) {
  return firestoreDb.collection(USERS_COLLECTION).doc(uid).collection(DOCUMENTS_SUBCOLLECTION);
}

export const documentRepository = {
  /** Newest first, without richContent, at most MAX_DOCUMENTS_PER_USER. */
  async list(uid: string): Promise<Omit<FirestoreDocument, 'richContent'>[]> {
    const snapshot = await docsRef(uid)
      .select(...LIST_FIELDS)
      .orderBy('lastEdited', 'desc')
      .limit(MAX_DOCUMENTS_PER_USER)
      .get();
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as FirestoreDocument));
  },

  /**
   * Count, words and corrections from aggregation queries: no document is read.
   * Documents saved before wordCount existed count 0 words until they are next saved
   * (or scripts/backfill-word-counts.ts has run).
   */
  async stats(uid: string): Promise<DocumentStats> {
    const { AggregateField } = admin.firestore;
    const snap = await docsRef(uid)
      .aggregate({
        documentCount: AggregateField.count(),
        totalWords: AggregateField.sum('wordCount'),
        totalCorrections: AggregateField.sum('corrections'),
      })
      .get();
    const d = snap.data();
    return {
      documentCount: d.documentCount ?? 0,
      totalWords: d.totalWords ?? 0,
      totalCorrections: d.totalCorrections ?? 0,
    };
  },

  async getById(uid: string, docId: string): Promise<FirestoreDocument> {
    const doc = await docsRef(uid).doc(docId).get();
    if (!doc.exists) throw new AppError('NOT_FOUND', 'Document not found.', 404);
    return { id: doc.id, ...doc.data() } as FirestoreDocument;
  },

  async create(uid: string, data: Omit<FirestoreDocument, 'id'>): Promise<FirestoreDocument> {
    const count = (await docsRef(uid).count().get()).data().count;
    if (count >= MAX_DOCUMENTS_PER_USER) {
      throw new AppError(
        'DOCUMENT_LIMIT',
        `You can keep up to ${MAX_DOCUMENTS_PER_USER} documents. Delete some to make room.`,
        409,
        { limit: MAX_DOCUMENTS_PER_USER },
      );
    }
    const ref = docsRef(uid).doc();
    const payload: FirestoreDocument = {
      ...data,
      userId: uid,
      lastEdited: Date.now(),
      preview: data.content.slice(0, 100),
      wordCount: wordCountOf(data.content),
    };
    await ref.set(payload);
    return { id: ref.id, ...payload };
  },

  async update(uid: string, docId: string, data: Partial<FirestoreDocument>): Promise<void> {
    await docsRef(uid)
      .doc(docId)
      .update({
        ...data,
        lastEdited: Date.now(),
        ...(data.content !== undefined
          ? { preview: data.content.slice(0, 100), wordCount: wordCountOf(data.content) }
          : {}),
      });
  },

  async delete(uid: string, docId: string): Promise<void> {
    await docsRef(uid).doc(docId).delete();
  },

  async incrementCorrections(uid: string, docId: string, count: number): Promise<void> {
    await docsRef(uid)
      .doc(docId)
      .update({ corrections: admin.firestore.FieldValue.increment(count) });
  },
};
