import {
  AppStorePayloadError,
  isStale,
  RENEWAL_SLACK_MS,
  appAccountTokenFor,
  entitlementFrom,
  transactionFromPayload,
  verifyNotification,
  verifyTransaction,
  type AppStoreConfig,
  type AppStoreRenewalInfo,
  type AppStoreTransaction,
} from '../../src/domain/app-store-subscription';
import { SignedDataError } from '../../src/providers/apple/signed-data';
import { makeChain, signJws, type TestChain } from '../helpers/apple-test-chain';

const BUNDLE = 'com.kharagedition.yiglychecker';
const MONTHLY = 'com.kharagedition.yiglychecker.premium.monthly';
const NOW = new Date('2026-12-09T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const UID = 'uid-123';

const rules = { bundleId: BUNDLE, productIds: [MONTHLY], environments: ['Production', 'Sandbox'] as const };

function tx(over: Partial<AppStoreTransaction> = {}): AppStoreTransaction {
  return {
    transactionId: '2000000001',
    originalTransactionId: '2000000000',
    bundleId: BUNDLE,
    productId: MONTHLY,
    type: 'Auto-Renewable Subscription',
    environment: 'Production',
    purchaseDate: NOW.getTime() - 10 * DAY,
    signedDate: NOW.getTime() - 10 * DAY,
    expiresDate: NOW.getTime() + 20 * DAY,
    revocationDate: null,
    appAccountToken: appAccountTokenFor(UID),
    inAppOwnershipType: 'PURCHASED',
    ...over,
  };
}

function renewal(over: Partial<AppStoreRenewalInfo> = {}): AppStoreRenewalInfo {
  return {
    originalTransactionId: '2000000000',
    productId: MONTHLY,
    environment: 'Production',
    autoRenewStatus: 1,
    gracePeriodExpiresDate: null,
    isInBillingRetryPeriod: false,
    signedDate: NOW.getTime(),
    ...over,
  };
}

describe('appAccountTokenFor', () => {
  it('matches the iOS PurchaseManager algorithm (shared test vector)', () => {
    // Same vector in iOS/Packages/YiglyCore/Tests (AppAccountTokenTests): keep them in step.
    expect(appAccountTokenFor('uid-123')).toBe('23481502-b488-5b15-91cc-3216f86b19af');
  });

  it('is a lower-case RFC 4122 UUID with version 5 and the variant bits', () => {
    const t = appAccountTokenFor('another uid');
    expect(t).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(appAccountTokenFor('another uid')).toBe(t);
    expect(appAccountTokenFor('uid-124')).not.toBe(appAccountTokenFor('uid-123'));
  });
});

describe('entitlementFrom', () => {
  it('gives Premium until expiresDate + slack while auto-renew is on', () => {
    const t = tx();
    const e = entitlementFrom(t, rules, { uid: UID, renewal: renewal(), now: NOW });
    expect(e).toMatchObject({ entitled: true, reason: null, productId: MONTHLY, originalTransactionId: '2000000000' });
    expect(Date.parse(e.until!)).toBe(t.expiresDate! + RENEWAL_SLACK_MS);
  });

  it('gives no slack without renewal info, with auto-renew off, or in billing retry', () => {
    const t = tx();
    for (const r of [null, renewal({ autoRenewStatus: 0 }), renewal({ isInBillingRetryPeriod: true })]) {
      expect(Date.parse(entitlementFrom(t, rules, { uid: UID, renewal: r, now: NOW }).until!)).toBe(t.expiresDate);
    }
  });

  it('keeps Premium through the billing grace period', () => {
    const t = tx({ expiresDate: NOW.getTime() - DAY });
    const grace = NOW.getTime() + 5 * DAY;
    const e = entitlementFrom(t, rules, { uid: UID, renewal: renewal({ gracePeriodExpiresDate: grace, isInBillingRetryPeriod: true }), now: NOW });
    expect(e.entitled).toBe(true);
    expect(Date.parse(e.until!)).toBe(grace);
  });

  it('ignores renewal info of another subscription', () => {
    const t = tx({ expiresDate: NOW.getTime() - DAY });
    const r = renewal({ originalTransactionId: 'someone else', gracePeriodExpiresDate: NOW.getTime() + 5 * DAY });
    expect(entitlementFrom(t, rules, { uid: UID, renewal: r, now: NOW })).toMatchObject({ entitled: false, reason: 'EXPIRED' });
  });

  it('ends Premium when expired, unless the 6 h slack still runs', () => {
    expect(entitlementFrom(tx({ expiresDate: NOW.getTime() - 1 }), rules, { uid: UID, renewal: null, now: NOW }).reason).toBe('EXPIRED');
    expect(entitlementFrom(tx({ expiresDate: NOW.getTime() - 60_000 }), rules, { uid: UID, renewal: renewal(), now: NOW }).entitled).toBe(true);
    expect(entitlementFrom(tx({ expiresDate: NOW.getTime() - RENEWAL_SLACK_MS }), rules, { uid: UID, renewal: renewal(), now: NOW }).entitled).toBe(false);
  });

  it('never gives Premium for a revoked transaction (refund), even with time left', () => {
    expect(entitlementFrom(tx({ revocationDate: NOW.getTime() - DAY }), rules, { uid: UID, renewal: renewal(), now: NOW })).toMatchObject({
      entitled: false,
      until: null,
      reason: 'REVOKED',
    });
  });

  it('refuses another app, environment, product or a non-subscription', () => {
    expect(entitlementFrom(tx({ bundleId: 'com.other.app' }), rules, { uid: UID, renewal: null, now: NOW }).reason).toBe('WRONG_BUNDLE');
    expect(entitlementFrom(tx({ environment: 'Sandbox' }), { ...rules, environments: ['Production'] }, { uid: UID, renewal: null, now: NOW }).reason).toBe('WRONG_ENVIRONMENT');
    expect(entitlementFrom(tx({ environment: 'Xcode' }), rules, { uid: UID, renewal: null, now: NOW }).reason).toBe('WRONG_ENVIRONMENT');
    expect(entitlementFrom(tx({ productId: 'coins' }), rules, { uid: UID, renewal: null, now: NOW }).reason).toBe('WRONG_PRODUCT');
    expect(entitlementFrom(tx({ type: 'Non-Consumable' }), rules, { uid: UID, renewal: null, now: NOW }).reason).toBe('NOT_A_SUBSCRIPTION');
    expect(entitlementFrom(tx({ expiresDate: null }), rules, { uid: UID, renewal: null, now: NOW }).reason).toBe('NOT_A_SUBSCRIPTION');
  });
});

describe('account binding, Sandbox and stale payloads (security review)', () => {
  it("refuses another account's transaction and one without a token", () => {
    expect(entitlementFrom(tx(), rules, { uid: 'someone-else', now: NOW })).toMatchObject({ entitled: false, reason: 'ACCOUNT_MISMATCH' });
    expect(entitlementFrom(tx({ appAccountToken: null }), rules, { uid: UID, now: NOW }).reason).toBe('ACCOUNT_MISMATCH');
    expect(entitlementFrom(tx(), rules, { uid: UID, now: NOW }).entitled).toBe(true);
  });

  it('gives Sandbox no renewal slack (Sandbox renews every few minutes)', () => {
    const t = tx({ environment: 'Sandbox', expiresDate: NOW.getTime() + 60_000 });
    const e = entitlementFrom(t, rules, { uid: UID, renewal: renewal({ environment: 'Sandbox' }), now: NOW });
    expect(Date.parse(e.until!)).toBe(t.expiresDate);
  });

  it('isStale refuses a payload older than the last one applied, never the same one again', () => {
    expect(isStale(100, 200)).toBe(true);
    expect(isStale(200, 200)).toBe(false);
    expect(isStale(300, 200)).toBe(false);
    expect(isStale(100, null)).toBe(false);
    expect(isStale(100, undefined)).toBe(false);
  });
});

describe('transactionFromPayload', () => {
  it('needs the identifying fields and lower-cases the account token', () => {
    const p = { ...tx(), appAccountToken: appAccountTokenFor('uid-123').toUpperCase() } as unknown as Record<string, unknown>;
    expect(transactionFromPayload(p).appAccountToken).toBe('23481502-b488-5b15-91cc-3216f86b19af');
    const missing = { ...p };
    delete missing.originalTransactionId;
    expect(() => transactionFromPayload(missing)).toThrow(AppStorePayloadError);
    expect(() => transactionFromPayload({ ...p, signedDate: 'yesterday' })).toThrow(AppStorePayloadError);
  });
});

describe('signed payloads', () => {
  let chain: TestChain;
  let config: AppStoreConfig;
  beforeAll(() => {
    chain = makeChain();
    config = { ...rules, appAppleId: 6700000000, rootFingerprints: [chain.rootFingerprint] };
  });

  it('verifyTransaction reads a signed transaction', () => {
    const t = tx({ appAccountToken: appAccountTokenFor('uid-123') });
    const read = verifyTransaction(signJws(t as unknown as Record<string, unknown>, chain), config);
    expect(read).toEqual(t);
  });

  it('verifyTransaction refuses an unsigned or self-signed transaction', () => {
    const forger = makeChain();
    expect(() => verifyTransaction(signJws(tx() as unknown as Record<string, unknown>, forger), config)).toThrow(SignedDataError);
  });

  function notification(data: Record<string, unknown> | undefined, extra: Record<string, unknown> = {}) {
    return signJws(
      { notificationType: 'DID_RENEW', notificationUUID: 'n-1', signedDate: NOW.getTime(), version: '2.0', ...(data ? { data } : {}), ...extra },
      chain,
    );
  }

  const signedTx = (t: AppStoreTransaction, c = () => chain) => signJws(t as unknown as Record<string, unknown>, c());

  it('verifyNotification reads the nested signed transaction and renewal info', () => {
    const t = tx();
    const n = verifyNotification(
      notification({
        bundleId: BUNDLE,
        appAppleId: 6700000000,
        environment: 'Production',
        signedTransactionInfo: signedTx(t),
        signedRenewalInfo: signJws(renewal() as unknown as Record<string, unknown>, chain),
      }),
      config,
    );
    expect(n).toMatchObject({ notificationType: 'DID_RENEW', notificationUUID: 'n-1', environment: 'Production', test: false });
    expect(n.transaction).toEqual(t);
    expect(n.renewalInfo?.autoRenewStatus).toBe(1);
  });

  it('reads TEST and data-less notifications without a subscription', () => {
    const test = verifyNotification(notification({ bundleId: BUNDLE, environment: 'Sandbox' }, { notificationType: 'TEST' }), config);
    expect(test).toMatchObject({ test: true, transaction: null, renewalInfo: null });
    const summary = verifyNotification(notification(undefined, { notificationType: 'RENEWAL_EXTENSION', subtype: 'SUMMARY' }), config);
    expect(summary).toMatchObject({ test: false, transaction: null, subtype: 'SUMMARY' });
  });

  it('refuses notifications for another app, app id or environment', () => {
    expect(() => verifyNotification(notification({ bundleId: 'com.other', environment: 'Production', appAppleId: 6700000000 }), config)).toThrow(AppStorePayloadError);
    expect(() => verifyNotification(notification({ bundleId: BUNDLE, environment: 'Production', appAppleId: 1 }), config)).toThrow(AppStorePayloadError);
    expect(() => verifyNotification(notification({ bundleId: BUNDLE, environment: 'Sandbox' }), { ...config, environments: ['Production'] })).toThrow(AppStorePayloadError);
  });

  it('refuses a notification whose nested transaction is not Apple-signed or from another environment', () => {
    const forger = makeChain();
    const base = { bundleId: BUNDLE, appAppleId: 6700000000, environment: 'Production' };
    expect(() => verifyNotification(notification({ ...base, signedTransactionInfo: signedTx(tx(), () => forger) }), config)).toThrow(SignedDataError);
    expect(() => verifyNotification(notification({ ...base, signedTransactionInfo: signedTx(tx({ environment: 'Sandbox' })) }), config)).toThrow(AppStorePayloadError);
  });

  it('refuses an outer payload that is not Apple-signed', () => {
    const forger = makeChain();
    const jws = signJws({ notificationType: 'DID_RENEW', notificationUUID: 'x', signedDate: NOW.getTime() }, forger);
    expect(() => verifyNotification(jws, config)).toThrow(SignedDataError);
  });
});
