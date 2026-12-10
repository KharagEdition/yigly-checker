/**
 * Referral records (written by modules/referral/referral.service.ts). Only what account deletion
 * needs lives here, with the collection names.
 */
import { firestoreDb } from '../config/firebase';

export const REFERRAL_CODES_COLLECTION = 'referral_codes';
export const REFERRAL_STATS_COLLECTION = 'referral_stats';
export const REFERRAL_CLAIMS_COLLECTION = 'referral_claims';
export const REFERRAL_DEVICES_COLLECTION = 'referral_devices';
/** Per-person caps (keyed email hash). Not touched on deletion: it holds no uid, and keeping it is what stops a re-created account from claiming again. */
export const REFERRAL_PEOPLE_COLLECTION = 'referral_people';
const BATCH_SIZE = 200;

export const referralRepository = {
  /**
   * Account deletion: removes the user from every referral record.
   * - Their code stops working (its record keeps no uid, so it is never handed out again) and their
   *   counts are deleted.
   * - The invite they used is deleted, but the phone's hash stays, without a uid: deleting the
   *   account and signing up again on the same phone cannot claim a second time.
   * - Invites of friends who used their code lose the uid.
   */
  async forgetUser(uid: string): Promise<void> {
    const statsRef = firestoreDb.collection(REFERRAL_STATS_COLLECTION).doc(uid);
    const stats = await statsRef.get();
    const code = stats.exists ? (stats.data()?.code as string | undefined) : undefined;
    if (code) await firestoreDb.collection(REFERRAL_CODES_COLLECTION).doc(code).set({ uid: null, ownerDeleted: true });
    if (stats.exists) await statsRef.delete();

    const claimRef = firestoreDb.collection(REFERRAL_CLAIMS_COLLECTION).doc(uid);
    const claim = await claimRef.get();
    const deviceHash = claim.exists ? (claim.data()?.deviceHash as string | undefined) : undefined;
    if (deviceHash) await firestoreDb.collection(REFERRAL_DEVICES_COLLECTION).doc(deviceHash).set({ claimantUid: null, ownerDeleted: true });
    if (claim.exists) await claimRef.delete();

    for (;;) {
      const snap = await firestoreDb.collection(REFERRAL_CLAIMS_COLLECTION).where('inviterUid', '==', uid).limit(BATCH_SIZE).get();
      if (snap.empty) return;
      const batch = firestoreDb.batch();
      snap.docs.forEach((d) => batch.update(d.ref, { inviterUid: null }));
      await batch.commit();
    }
  },
};
