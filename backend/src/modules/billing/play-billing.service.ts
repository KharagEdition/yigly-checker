/**
 * Google Play Billing on the server: verify a purchase the app reports, and follow Google's
 * Real-time Developer Notifications (renewal, cancel, grace period, hold, refund).
 *
 * Rules (docs/billing/PLAY-BILLING-POLICY.md §4):
 * - Google's Play Developer API is the only truth. The app sends a purchase token; a notification
 *   only says which token changed. Both lead to a fresh `subscriptionsv2.get`.
 * - One purchase token belongs to one Yigly account: the first account that verifies it, and only
 *   the account whose obfuscated id the purchase carries (the app sets it to sha256(uid)).
 * - Premium from Play is a grant on the user (domain/premium-grants.ts), never a change to the
 *   user's own `tier`: ending it can never remove Premium the user has from somewhere else.
 * - A refund or chargeback notification (voided) is only a reason to look again: Google's state
 *   decides (a revoked subscription comes back expired; a refund of one old renewal does not end it).
 * - Every purchase that gives Premium is acknowledged, from verify and from notifications, so Google
 *   never refunds a paid purchase for want of an acknowledgement.
 * - When an account is deleted, its records lose the uid and are marked `ownerDeleted`; the same
 *   purchase may then be restored into a new account (its obfuscated id names the old one).
 *
 * Firestore:
 *   play_purchases/{sha256(token)}  { uid | null, ownerDeleted?, productId, state, until, linkedTokenHash,
 *                                     lastVoidedAt, testPurchase, createdAt, updatedAt }
 *                                   (the token itself is not stored)
 *   users/{uid}.premiumGrants["play:<hash>"]  { source: "play", until, productId, state, updatedAt }
 */
import { firestoreDb } from '../../config/firebase';
import { AppError } from '../../middleware/error.middleware';
import {
  entitlementFrom,
  obfuscatedAccountIdFor,
  sha256Hex,
  type DeveloperNotification,
  type PlayEntitlement,
} from '../../domain/play-subscription';
import { activeGrantUntil, playGrantKey, withGrant, type PremiumGrants } from '../../domain/premium-grants';
import { PlayApiError, type PlayApi } from '../../providers/google-play/play-api';
import logger from '../../utils/logger';

import { PLAY_PURCHASES_COLLECTION } from '../../repositories/play-purchase.repository';
const USERS_COLLECTION = 'users';

export interface PlayBillingDeps {
  /** Null when the service-account key is not configured: every call answers 503. */
  api: PlayApi | null;
  packageName: string;
  productIds: readonly string[];
  /** False: purchases by Play licence testers give no Premium (GOOGLE_PLAY_ALLOW_TEST_PURCHASES). */
  allowTestPurchases?: boolean;
  /** Called after a user's grants change, so the new plan applies at once. */
  onUserChanged: (uid: string) => void;
  now?: () => Date;
}

export interface VerifyResult {
  /** True when this purchase gives Premium now. */
  entitled: boolean;
  /** Google's subscription state, e.g. SUBSCRIPTION_STATE_ACTIVE. */
  state: string;
  productId: string | null;
  /** End of Premium from all grants (Play and rewards) together; null when none is running. */
  premiumUntil: string | null;
}

export type NotificationOutcome = 'updated' | 'ignored' | 'unknown-token' | 'test';

interface PurchaseDoc {
  /** Null after the owner deleted their account. */
  uid: string | null;
  ownerDeleted?: boolean;
  productId: string | null;
  state: string;
  until: string | null;
  linkedTokenHash: string | null;
  lastVoidedAt?: string | null;
  testPurchase: boolean;
  createdAt: string;
  updatedAt: string;
}

function otherAccount(): AppError {
  return new AppError('PURCHASE_OTHER_ACCOUNT', 'This purchase belongs to another Yigly account. Sign in with that account.', 409);
}

/** True when `uid` may own a purchase with this record (none yet, its own, or one freed by account deletion). */
function mayOwn(existing: PurchaseDoc | null, uid: string): boolean {
  return !existing || existing.uid === uid || (existing.uid === null && existing.ownerDeleted === true);
}

function notConfigured(): AppError {
  return new AppError('BILLING_NOT_CONFIGURED', 'Purchases cannot be checked right now. Please try again later.', 503);
}

function unavailable(err: unknown): AppError {
  logger.warn('Google Play API call failed', { err: (err as Error).message, status: (err as PlayApiError).status ?? null });
  return new AppError('BILLING_UNAVAILABLE', 'Google Play could not be reached. Please try again in a minute.', 503);
}

export function createPlayBillingService(deps: PlayBillingDeps) {
  const now = deps.now ?? (() => new Date());

  /**
   * Google refunds a purchase that is not acknowledged within 3 days. A failure here is retried by the
   * next verify (the app checks unacknowledged purchases on start) or the next notification; the grant
   * is already in place.
   */
  async function acknowledge(ent: PlayEntitlement, purchaseToken: string): Promise<void> {
    if (!deps.api || !ent.needsAcknowledge || !ent.productId) return;
    try {
      await deps.api.acknowledge(ent.productId, purchaseToken);
    } catch (err) {
      logger.warn('Play acknowledge failed; will retry', { err: (err as Error).message });
    }
  }

  /**
   * Writes one purchase's entitlement to its purchase record and its owner's grants, in one
   * transaction. A purchase that replaces an older one (upgrade, resubscribe) removes the older
   * purchase's grant.
   */
  async function apply(
    uid: string,
    tokenHash: string,
    ent: PlayEntitlement,
    opts: { voided?: boolean } = {},
  ): Promise<{ entitled: boolean; premiumUntil: string | null }> {
    const at = now();
    const purchaseRef = firestoreDb.collection(PLAY_PURCHASES_COLLECTION).doc(tokenHash);
    const userRef = firestoreDb.collection(USERS_COLLECTION).doc(uid);
    const linkedHash = ent.linkedPurchaseToken ? sha256Hex(ent.linkedPurchaseToken) : null;
    const linkedRef = linkedHash ? firestoreDb.collection(PLAY_PURCHASES_COLLECTION).doc(linkedHash) : null;

    return firestoreDb.runTransaction(async (tx) => {
      const [purchaseSnap, userSnap, linkedSnap] = await Promise.all([
        tx.get(purchaseRef),
        tx.get(userRef),
        linkedRef ? tx.get(linkedRef) : Promise.resolve(null),
      ]);
      const existing = purchaseSnap.exists ? (purchaseSnap.data() as PurchaseDoc) : null;
      if (!mayOwn(existing, uid)) throw otherAccount();
      if (!userSnap.exists) throw new AppError('USER_NOT_FOUND', 'Account not found.', 404);

      const testRefused = ent.testPurchase && deps.allowTestPurchases === false;
      const entitled = ent.entitled && !testRefused;
      const updatedAt = at.toISOString();

      let grants = (userSnap.data()?.premiumGrants ?? {}) as PremiumGrants;
      grants = withGrant(
        grants,
        playGrantKey(tokenHash),
        entitled ? { source: 'play', until: ent.until!, productId: ent.productId ?? undefined, state: ent.state, updatedAt } : null,
        at,
      );
      // The older purchase this one replaces gives nothing any more, but only if it was this user's.
      const linked = linkedSnap?.exists ? (linkedSnap.data() as PurchaseDoc) : null;
      if (linkedHash && linked?.uid === uid) grants = withGrant(grants, playGrantKey(linkedHash), null, at);

      const doc: PurchaseDoc = {
        uid,
        productId: ent.productId,
        state: ent.state,
        until: entitled ? ent.until : null,
        linkedTokenHash: linkedHash,
        lastVoidedAt: opts.voided ? updatedAt : (existing?.lastVoidedAt ?? null),
        testPurchase: ent.testPurchase,
        createdAt: existing?.createdAt ?? updatedAt,
        updatedAt,
      };
      tx.set(purchaseRef, doc as unknown as FirebaseFirestore.DocumentData);
      tx.update(userRef, { premiumGrants: grants });
      return { entitled, premiumUntil: activeGrantUntil(grants, at) };
    });
  }

  return {
    /**
     * POST /v1/billing/play/verify: the app reports a purchase (after buying, on Restore and on
     * start). Checks it with Google, binds it to this account, sets the grant and acknowledges it.
     */
    async verify(uid: string, purchaseToken: string): Promise<VerifyResult> {
      if (!deps.api) throw notConfigured();
      const tokenHash = sha256Hex(purchaseToken);
      // A token another account owns is refused before Google is asked (saves the shared API quota).
      const recorded = await firestoreDb.collection(PLAY_PURCHASES_COLLECTION).doc(tokenHash).get();
      const existing = recorded.exists ? (recorded.data() as PurchaseDoc) : null;
      if (!mayOwn(existing, uid)) throw otherAccount();

      let purchase;
      try {
        purchase = await deps.api.getSubscription(purchaseToken);
      } catch (err) {
        throw unavailable(err);
      }
      if (!purchase) throw new AppError('INVALID_PURCHASE', 'Google Play does not know this purchase.', 400);

      const ent = entitlementFrom(purchase, deps.productIds, now());
      if (!ent.productId) throw new AppError('INVALID_PURCHASE', 'This purchase is not Yigly Premium.', 400);
      // The app ties each purchase to sha256(uid). Only a purchase whose owner deleted their account
      // may move to another account.
      if (ent.obfuscatedAccountId && ent.obfuscatedAccountId !== obfuscatedAccountIdFor(uid) && existing?.ownerDeleted !== true && existing?.uid !== uid) {
        throw otherAccount();
      }

      const { entitled, premiumUntil } = await apply(uid, tokenHash, ent);
      deps.onUserChanged(uid);
      await acknowledge(ent, purchaseToken);
      logger.info('Play purchase verified', { uid, state: ent.state, entitled: ent.entitled, test: ent.testPurchase });
      return { entitled, state: ent.state, productId: ent.productId, premiumUntil };
    },

    /**
     * A Real-time Developer Notification from Pub/Sub. Looks the token up again with Google and
     * updates its owner. A token no account has verified yet is left for the app to verify.
     * Throws (→ 503, Pub/Sub retries) only when Google cannot be reached.
     */
    async handleNotification(n: DeveloperNotification): Promise<NotificationOutcome> {
      if (n.packageName !== deps.packageName) return 'ignored';
      if (n.test) return 'test';
      if (!n.purchaseToken) return 'ignored';
      if (!deps.api) throw notConfigured();

      const tokenHash = sha256Hex(n.purchaseToken);
      const snap = await firestoreDb.collection(PLAY_PURCHASES_COLLECTION).doc(tokenHash).get();
      const uid = snap.exists ? (snap.data() as PurchaseDoc).uid : null;
      // Not verified by any account yet (the app's verify will bind it), or its owner deleted the account.
      if (!uid) return 'unknown-token';

      let purchase;
      try {
        purchase = await deps.api.getSubscription(n.purchaseToken);
      } catch (err) {
        throw unavailable(err);
      }
      const ent: PlayEntitlement = purchase
        ? entitlementFrom(purchase, deps.productIds, now())
        : { entitled: false, until: null, state: 'NOT_FOUND', productId: null, linkedPurchaseToken: null, needsAcknowledge: false, testPurchase: false, obfuscatedAccountId: null };

      try {
        await apply(uid, tokenHash, ent, { voided: n.voided });
      } catch (err) {
        // The user document is gone: nothing to update, and Pub/Sub must not retry for a week.
        if (err instanceof AppError && err.code === 'USER_NOT_FOUND') return 'ignored';
        throw err;
      }
      deps.onUserChanged(uid);
      await acknowledge(ent, n.purchaseToken);
      logger.info('Play notification applied', { uid, type: n.notificationType, voided: n.voided, state: ent.state });
      return 'updated';
    },
  };
}

export type PlayBillingService = ReturnType<typeof createPlayBillingService>;
