/**
 * App Store subscriptions — what a verified StoreKit 2 transaction (and its renewal info) means for
 * Premium, and how an App Store Server Notification V2 is read.
 *
 * Every input here is a JWS that has passed `verifyAppleSignedData` (providers/apple/signed-data):
 * the app's word is never trusted, only Apple's signature. Pure module: no network, no database.
 * Not wired to a route yet: the route and the stored grant wait for the shared `premiumGrants`
 * model (PR #422). Plan: docs/billing/APP-STORE-BILLING.md.
 *
 * Payload reference: https://developer.apple.com/documentation/appstoreserverapi/jwstransactiondecodedpayload
 */
import { createHash } from 'crypto';
import { verifyAppleSignedData, SignedDataError, type VerifyOptions } from '../providers/apple/signed-data';

export type AppStoreEnvironment = 'Production' | 'Sandbox';

export interface AppStoreConfig extends VerifyOptions {
  /** The app's bundle id (com.kharagedition.yiglychecker). */
  bundleId: string;
  /** Product ids that mean Premium. */
  productIds: readonly string[];
  /** Environments accepted. Sandbox only for testers / TestFlight / App Review. */
  environments: readonly AppStoreEnvironment[];
  /** The app's Apple ID (App Store Connect → App Information). Checked on Production notifications. */
  appAppleId?: number;
}

/** The fields of JWSTransactionDecodedPayload we read. */
export interface AppStoreTransaction {
  transactionId: string;
  originalTransactionId: string;
  bundleId: string;
  productId: string;
  type: string;
  environment: string;
  purchaseDate: number;
  signedDate: number;
  expiresDate: number | null;
  revocationDate: number | null;
  appAccountToken: string | null;
  inAppOwnershipType: string | null;
}

/** The fields of JWSRenewalInfoDecodedPayload we read. */
export interface AppStoreRenewalInfo {
  originalTransactionId: string;
  productId: string;
  environment: string;
  autoRenewStatus: number | null;
  gracePeriodExpiresDate: number | null;
  isInBillingRetryPeriod: boolean;
  signedDate: number;
}

export class AppStorePayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppStorePayloadError';
  }
}

function str(o: Record<string, unknown>, k: string, required: true): string;
function str(o: Record<string, unknown>, k: string, required?: false): string | null;
function str(o: Record<string, unknown>, k: string, required = false): string | null {
  const v = o[k];
  if (typeof v === 'string' && v.length > 0 && v.length <= 512) return v;
  if (required) throw new AppStorePayloadError(`missing ${k}`);
  return null;
}

function num(o: Record<string, unknown>, k: string, required: true): number;
function num(o: Record<string, unknown>, k: string, required?: false): number | null;
function num(o: Record<string, unknown>, k: string, required = false): number | null {
  const v = o[k];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (required) throw new AppStorePayloadError(`missing ${k}`);
  return null;
}

export function transactionFromPayload(p: Record<string, unknown>): AppStoreTransaction {
  return {
    transactionId: str(p, 'transactionId', true),
    originalTransactionId: str(p, 'originalTransactionId', true),
    bundleId: str(p, 'bundleId', true),
    productId: str(p, 'productId', true),
    type: str(p, 'type', true),
    environment: str(p, 'environment', true),
    purchaseDate: num(p, 'purchaseDate', true),
    signedDate: num(p, 'signedDate', true),
    expiresDate: num(p, 'expiresDate'),
    revocationDate: num(p, 'revocationDate'),
    appAccountToken: str(p, 'appAccountToken')?.toLowerCase() ?? null,
    inAppOwnershipType: str(p, 'inAppOwnershipType'),
  };
}

export function renewalInfoFromPayload(p: Record<string, unknown>): AppStoreRenewalInfo {
  return {
    originalTransactionId: str(p, 'originalTransactionId', true),
    productId: str(p, 'productId', true),
    environment: str(p, 'environment', true),
    autoRenewStatus: num(p, 'autoRenewStatus'),
    gracePeriodExpiresDate: num(p, 'gracePeriodExpiresDate'),
    isInBillingRetryPeriod: p.isInBillingRetryPeriod === true,
    signedDate: num(p, 'signedDate', true),
  };
}

/** Verifies a StoreKit 2 `jwsRepresentation` (or `signedTransactionInfo`) and reads it. */
export function verifyTransaction(jws: unknown, config: AppStoreConfig): AppStoreTransaction {
  return transactionFromPayload(verifyAppleSignedData(jws, config));
}

/** Verifies a `signedRenewalInfo` and reads it. */
export function verifyRenewalInfo(jws: unknown, config: AppStoreConfig): AppStoreRenewalInfo {
  return renewalInfoFromPayload(verifyAppleSignedData(jws, config));
}

/**
 * The `appAccountToken` the iOS app passes with every purchase (`Product.PurchaseOption
 * .appAccountToken`): SHA-256 of the UTF-8 uid, first 16 bytes, RFC 4122 version 5 / variant bits,
 * as a lower-case UUID. Same algorithm as iOS `PurchaseManager.appAccountToken`.
 */
export function appAccountTokenFor(uid: string): string {
  const b = createHash('sha256').update(uid, 'utf8').digest().subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Slack after `expiresDate` for a subscription that will auto-renew, so a renewal we have not heard
 * about yet does not switch Premium off for a paying user. Same value as Play (#422).
 */
export const RENEWAL_SLACK_MS = 6 * 60 * 60 * 1000;

export type NotEntitledReason =
  | 'ACCOUNT_MISMATCH'
  | 'WRONG_BUNDLE'
  | 'WRONG_ENVIRONMENT'
  | 'WRONG_PRODUCT'
  | 'NOT_A_SUBSCRIPTION'
  | 'REVOKED'
  | 'EXPIRED';

export interface AppStoreEntitlement {
  entitled: boolean;
  /** ISO end of Premium from this transaction; null when not entitled. */
  until: string | null;
  reason: NotEntitledReason | null;
  productId: string;
  originalTransactionId: string;
}

export interface EntitlementContext {
  /** The Yigly account the Premium would go to. The transaction's `appAccountToken` must be this
   *  account's (`appAccountTokenFor(uid)`); a transaction without a token (offer code redeemed in
   *  the App Store, Family Sharing) is refused too — fail closed. */
  uid: string;
  /** The subscription's verified renewal info, when known. */
  renewal?: AppStoreRenewalInfo | null;
  now?: Date;
}

/**
 * Maps a verified transaction (plus, when known, its verified renewal info) to Premium for `uid`.
 * Another account's transaction, wrong app, environment or product → never Premium. Revoked
 * (refund, Family Sharing removed) → not Premium. Otherwise Premium until the latest of
 * `expiresDate`, the billing grace period's end, and — only for Production while auto-renew is on —
 * `expiresDate` + 6 h (Sandbox subscriptions renew every few minutes; no slack for them).
 *
 * An Apple JWS never expires, so a valid but old transaction is still "verified": the caller must
 * not let it overwrite newer state (`isStale`).
 */
export function entitlementFrom(
  tx: AppStoreTransaction,
  config: Pick<AppStoreConfig, 'bundleId' | 'productIds' | 'environments'>,
  ctx: EntitlementContext,
): AppStoreEntitlement {
  const renewal = ctx.renewal ?? null;
  const now = ctx.now ?? new Date();
  const base = { productId: tx.productId, originalTransactionId: tx.originalTransactionId };
  const no = (reason: NotEntitledReason): AppStoreEntitlement => ({ ...base, entitled: false, until: null, reason });

  if (tx.appAccountToken === null || tx.appAccountToken !== appAccountTokenFor(ctx.uid)) return no('ACCOUNT_MISMATCH');
  if (tx.bundleId !== config.bundleId) return no('WRONG_BUNDLE');
  if (!(config.environments as readonly string[]).includes(tx.environment)) return no('WRONG_ENVIRONMENT');
  if (!config.productIds.includes(tx.productId)) return no('WRONG_PRODUCT');
  if (tx.type !== 'Auto-Renewable Subscription' || tx.expiresDate === null) return no('NOT_A_SUBSCRIPTION');
  if (tx.revocationDate !== null) return no('REVOKED');

  let end = tx.expiresDate;
  const sameSub = renewal && renewal.originalTransactionId === tx.originalTransactionId && renewal.environment === tx.environment;
  if (sameSub) {
    if (renewal.gracePeriodExpiresDate !== null && renewal.gracePeriodExpiresDate > end) end = renewal.gracePeriodExpiresDate;
    if (renewal.autoRenewStatus === 1 && !renewal.isInBillingRetryPeriod && tx.environment === 'Production') {
      end = Math.max(end, tx.expiresDate + RENEWAL_SLACK_MS);
    }
  }
  if (end <= now.getTime()) return no('EXPIRED');
  return { ...base, entitled: true, until: new Date(end).toISOString(), reason: null };
}

/**
 * True when a verified payload is older than what is already stored for its subscription and must
 * not change it. Apple's JWS never expire: without this, a transaction saved before a refund (no
 * `revocationDate` yet) or a notification Apple retried late would bring Premium back. The route
 * stores the newest `signedDate` it applied per `originalTransactionId`. The same JWS sent twice
 * (equal dates) is not stale, so a re-send stays harmless.
 */
export function isStale(incomingSignedDate: number, lastAppliedSignedDate: number | null | undefined): boolean {
  return typeof lastAppliedSignedDate === 'number' && incomingSignedDate < lastAppliedSignedDate;
}

// ── App Store Server Notifications V2 ────────────────────────────────────────────────────────────

export interface AppStoreNotification {
  notificationType: string;
  subtype: string | null;
  notificationUUID: string;
  environment: string | null;
  transaction: AppStoreTransaction | null;
  renewalInfo: AppStoreRenewalInfo | null;
  /** True for TEST notifications (App Store Connect "Request a test notification"). */
  test: boolean;
}

/**
 * Verifies a notification's `signedPayload`, checks it is for this app, then verifies and reads the
 * nested `signedTransactionInfo` / `signedRenewalInfo`. Throws `SignedDataError` or
 * `AppStorePayloadError`. Like Play's RTDN, a notification only says which subscription changed:
 * the caller decides Premium with `entitlementFrom` on the verified transaction it carries.
 */
export function verifyNotification(signedPayload: unknown, config: AppStoreConfig): AppStoreNotification {
  const p = verifyAppleSignedData(signedPayload, config);
  const notificationType = str(p, 'notificationType', true);
  const notificationUUID = str(p, 'notificationUUID', true);
  const data = p.data && typeof p.data === 'object' && !Array.isArray(p.data) ? (p.data as Record<string, unknown>) : null;
  if (!data) {
    // SUMMARY notifications (`summary`) and external-purchase ones carry no `data`: nothing to act on,
    // and nothing in them proves which app they are for, so they name no subscription.
    return { notificationType, subtype: str(p, 'subtype'), notificationUUID, environment: null, transaction: null, renewalInfo: null, test: false };
  }
  const environment = str(data, 'environment');
  if (str(data, 'bundleId') !== config.bundleId) throw new AppStorePayloadError('notification is for another app');
  if (environment === null || !(config.environments as readonly string[]).includes(environment)) {
    throw new AppStorePayloadError('notification environment not accepted');
  }
  if (environment === 'Production' && config.appAppleId !== undefined && num(data, 'appAppleId') !== config.appAppleId) {
    throw new AppStorePayloadError('notification is for another app id');
  }
  const signedTx = data.signedTransactionInfo;
  const signedRenewal = data.signedRenewalInfo;
  const transaction = signedTx === undefined ? null : verifyTransaction(signedTx, config);
  const renewalInfo = signedRenewal === undefined ? null : verifyRenewalInfo(signedRenewal, config);
  if (transaction && transaction.environment !== environment) throw new AppStorePayloadError('transaction environment mismatch');
  return {
    notificationType,
    subtype: str(p, 'subtype'),
    notificationUUID,
    environment,
    transaction,
    renewalInfo,
    test: notificationType === 'TEST',
  };
}

export { SignedDataError };
