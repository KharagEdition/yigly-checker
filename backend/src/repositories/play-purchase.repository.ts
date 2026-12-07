/**
 * Google Play purchase records (`play_purchases/{sha256(token)}`, written by
 * modules/billing/play-billing.service.ts). Only what account deletion needs lives here.
 */
import { firestoreDb } from '../config/firebase';

export const PLAY_PURCHASES_COLLECTION = 'play_purchases';
const BATCH_SIZE = 200;

export const playPurchaseRepository = {
  /**
   * Deletes every purchase record of a user (account deletion). The Play subscription itself goes
   * on until the user cancels it in Google Play; with the record gone, the same purchase can be
   * restored into a new account.
   */
  async deleteByUid(uid: string): Promise<number> {
    let deleted = 0;
    for (;;) {
      const snap = await firestoreDb.collection(PLAY_PURCHASES_COLLECTION).where('uid', '==', uid).limit(BATCH_SIZE).get();
      if (snap.empty) return deleted;
      const batch = firestoreDb.batch();
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      deleted += snap.size;
    }
  },
};
