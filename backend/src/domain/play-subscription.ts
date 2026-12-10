/**
 * Google Play subscriptions — what a `purchases.subscriptionsv2.get` answer means for Premium.
 *
 * Google's API is the only source of truth: the app's word and the content of a Real-time
 * Developer Notification are never trusted, they only say which purchase to look up again
 * (docs/billing/PLAY-BILLING-POLICY.md §4). Pure module: no network, no database.
 *
 * API reference: https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2
 */
import { createHash } from 'crypto';

/** The fields of SubscriptionPurchaseV2 we read. Everything is optional: never trust the shape. */
export interface SubscriptionPurchaseV2 {
  subscriptionState?: string;
  linkedPurchaseToken?: string;
  acknowledgementState?: string;
  testPurchase?: Record<string, unknown>;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  lineItems?: Array<{
    productId?: string;
    expiryTime?: string;
    autoRenewingPlan?: { autoRenewEnabled?: boolean };
    offerDetails?: { basePlanId?: string; offerId?: string };
  }>;
}

/** States in which the user keeps Premium (until the line item's expiry time). */
const ENTITLED_STATES = new Set([
  'SUBSCRIPTION_STATE_ACTIVE',
  // Payment failed and Google is retrying; the user keeps access during the grace period.
  'SUBSCRIPTION_STATE_IN_GRACE_PERIOD',
  // Cancelled but already paid for: access until the end of the paid period.
  'SUBSCRIPTION_STATE_CANCELED',
]);

/**
 * A renewing subscription's expiry moves forward only when Google renews it and we hear about it.
 * This much slack after the expiry time stops a late notification from switching Premium off for a
 * user who has paid. Only for active, auto-renewing subscriptions; never for cancelled ones.
 */
export const RENEWAL_SLACK_MS = 6 * 60 * 60 * 1000;

export interface PlayEntitlement {
  /** True when the purchase gives Premium now. */
  entitled: boolean;
  /** ISO end of Premium from this purchase; null when not entitled. */
  until: string | null;
  state: string;
  productId: string | null;
  linkedPurchaseToken: string | null;
  needsAcknowledge: boolean;
  testPurchase: boolean;
  obfuscatedAccountId: string | null;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * What the app passes to Play as the purchase's obfuscated account id (BillingFlowParams
 * `setObfuscatedAccountId`): sha256 of the Yigly uid in hex (64 characters, Play's limit). Play
 * returns it with the purchase, so the server can refuse a token bought for another account.
 */
export function obfuscatedAccountIdFor(uid: string): string {
  return sha256Hex(uid);
}

/** Maps Google's answer to a Premium entitlement. `productIds` are the products that mean Premium. */
export function entitlementFrom(
  purchase: SubscriptionPurchaseV2,
  productIds: readonly string[],
  now = new Date(),
): PlayEntitlement {
  const state = typeof purchase.subscriptionState === 'string' ? purchase.subscriptionState : 'SUBSCRIPTION_STATE_UNSPECIFIED';
  const items = (Array.isArray(purchase.lineItems) ? purchase.lineItems : []).filter(
    (li) => li && typeof li.productId === 'string' && productIds.includes(li.productId),
  );

  let expiry = 0;
  let productId: string | null = null;
  let autoRenew = false;
  for (const li of items) {
    const t = Date.parse(li.expiryTime ?? '');
    if (Number.isFinite(t) && t > expiry) {
      expiry = t;
      productId = li.productId!;
      autoRenew = li.autoRenewingPlan?.autoRenewEnabled === true;
    }
  }

  const slack = state === 'SUBSCRIPTION_STATE_ACTIVE' && autoRenew ? RENEWAL_SLACK_MS : 0;
  const end = expiry ? expiry + slack : 0;
  const entitled = ENTITLED_STATES.has(state) && end > now.getTime();

  const obf = purchase.externalAccountIdentifiers?.obfuscatedExternalAccountId;
  return {
    entitled,
    until: entitled ? new Date(end).toISOString() : null,
    state,
    productId: productId ?? (typeof items[0]?.productId === 'string' ? items[0].productId : null),
    linkedPurchaseToken: typeof purchase.linkedPurchaseToken === 'string' && purchase.linkedPurchaseToken ? purchase.linkedPurchaseToken : null,
    needsAcknowledge: purchase.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING' && entitled,
    testPurchase: purchase.testPurchase !== undefined && purchase.testPurchase !== null,
    obfuscatedAccountId: typeof obf === 'string' && obf ? obf : null,
  };
}

/** A Real-time Developer Notification, after decoding the Pub/Sub message's base64 `data`. */
export interface DeveloperNotification {
  packageName: string;
  purchaseToken: string | null;
  /** subscriptionNotification.notificationType, for logs only. */
  notificationType: number | null;
  /** True for a refund or chargeback (voidedPurchaseNotification). */
  voided: boolean;
  test: boolean;
}

/**
 * Decodes the `data` of a Pub/Sub push message. Returns null when it is not a notification we
 * understand (the caller acknowledges it anyway, so Pub/Sub does not retry it forever).
 */
export function parseDeveloperNotification(base64Data: unknown): DeveloperNotification | null {
  if (typeof base64Data !== 'string' || base64Data.length === 0 || base64Data.length > 16_384) return null;
  let body: unknown;
  try {
    body = JSON.parse(Buffer.from(base64Data, 'base64').toString('utf8'));
  } catch {
    return null;
  }
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.packageName !== 'string') return null;

  const sub = b.subscriptionNotification as Record<string, unknown> | undefined;
  const voided = b.voidedPurchaseNotification as Record<string, unknown> | undefined;
  const token =
    (sub && typeof sub.purchaseToken === 'string' && sub.purchaseToken) ||
    (voided && typeof voided.purchaseToken === 'string' && voided.purchaseToken) ||
    null;
  return {
    packageName: b.packageName,
    purchaseToken: token,
    notificationType: sub && typeof sub.notificationType === 'number' ? sub.notificationType : null,
    voided: !!voided && typeof voided.purchaseToken === 'string',
    test: b.testNotification !== undefined,
  };
}
