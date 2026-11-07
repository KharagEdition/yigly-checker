/**
 * One-off: stores `wordCount` on documents saved before it existed, so /v1/user/stats (which
 * sums the field) counts them. Reads each such document once.
 */
import { firestoreDb } from '../config/firebase';
import { wordCountOf } from '../repositories/document.repository';

const BATCH_SIZE = 400;

export async function backfillWordCounts(): Promise<number> {
  const snap = await firestoreDb.collectionGroup('documents').select('content', 'wordCount').get();
  const todo = snap.docs.filter(
    (d) => d.ref.parent.parent?.parent.id === 'users' && typeof d.get('wordCount') !== 'number',
  );
  for (let i = 0; i < todo.length; i += BATCH_SIZE) {
    const batch = firestoreDb.batch();
    for (const d of todo.slice(i, i + BATCH_SIZE)) {
      const content = d.get('content');
      batch.update(d.ref, { wordCount: wordCountOf(typeof content === 'string' ? content : '') });
    }
    await batch.commit();
  }
  return todo.length;
}
