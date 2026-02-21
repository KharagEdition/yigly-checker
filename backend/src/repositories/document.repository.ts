import * as admin from 'firebase-admin';
import { firestoreDb } from '../config/firebase';
import type { FirestoreDocument } from '../types';
import { AppError } from '../middleware/error.middleware';

const USERS_COLLECTION = 'users';
const DOCUMENTS_SUBCOLLECTION = 'documents';

function docsRef(uid: string) {
  return firestoreDb.collection(USERS_COLLECTION).doc(uid).collection(DOCUMENTS_SUBCOLLECTION);
}

export const documentRepository = {
  async getAll(uid: string): Promise<FirestoreDocument[]> {
    const snapshot = await docsRef(uid).orderBy('lastEdited', 'desc').get();
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as FirestoreDocument));
  },

  async getById(uid: string, docId: string): Promise<FirestoreDocument> {
    const doc = await docsRef(uid).doc(docId).get();
    if (!doc.exists) throw new AppError('NOT_FOUND', 'Document not found.', 404);
    return { id: doc.id, ...doc.data() } as FirestoreDocument;
  },

  async create(uid: string, data: Omit<FirestoreDocument, 'id'>): Promise<FirestoreDocument> {
    const ref = docsRef(uid).doc();
    const payload: FirestoreDocument = {
      ...data,
      userId: uid,
      lastEdited: Date.now(),
      preview: data.content.slice(0, 100),
    };
    await ref.set(payload);
    return { id: ref.id, ...payload };
  },

  async update(uid: string, docId: string, data: Partial<FirestoreDocument>): Promise<void> {
    await docsRef(uid).doc(docId).update({
      ...data,
      lastEdited: Date.now(),
      ...(data.content ? { preview: data.content.slice(0, 100) } : {}),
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
