/**
 * Google Play purchase records (`play_purchases/{sha256(token)}`, written by
 * modules/billing/play-billing.service.ts). Only what account deletion needs lives here.
 */
import { firestoreDb } from '../config/firebase';

export const PLAY_PURCHASES_COLLECTION = 'play_purchases';
const BATCH_SIZE = 200;

export const playPurchaseRepository = {
  /**
   * Account deletion: removes the uid from every purchase record of the user and marks it
   * `ownerDeleted`. The Play subscription itself goes on until the user cancels it in Google Play;
   * marked this way, the same purchase can be restored into a new account (the record keeps no
   * personal data: a token hash, product, state and dates).
   */
  async forgetOwner(uid: string): Promise<number> {
    let changed = 0;
    for (;;) {
      const snap = await firestoreDb.collection(PLAY_PURCHASES_COLLECTION).where('uid', '==', uid).limit(BATCH_SIZE).get();
      if (snap.empty) return changed;
      const batch = firestoreDb.batch();
      const updatedAt = new Date().toISOString();
      snap.docs.forEach((d) => batch.update(d.ref, { uid: null, ownerDeleted: true, until: null, updatedAt }));
      await batch.commit();
      changed += snap.size;
    }
  },
};
