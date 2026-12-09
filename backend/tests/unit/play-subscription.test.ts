/**
 * What a Google Play subscriptionsv2 answer means for Premium, and decoding Google's
 * Real-time Developer Notifications (domain/play-subscription.ts).
 */
import {
  entitlementFrom,
  obfuscatedAccountIdFor,
  parseDeveloperNotification,
  RENEWAL_SLACK_MS,
  type SubscriptionPurchaseV2,
} from '../../src/domain/play-subscription';

const NOW = new Date('2026-12-07T12:00:00.000Z');
const IDS = ['yigly_premium'];
const purchase = (state: string, expiry: string, extra: Partial<SubscriptionPurchaseV2> = {}): SubscriptionPurchaseV2 => ({
  subscriptionState: state,
  acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
  lineItems: [{ productId: 'yigly_premium', expiryTime: expiry, autoRenewingPlan: { autoRenewEnabled: true } }],
  ...extra,
});

describe('entitlementFrom', () => {
  it('active and renewing: Premium until the expiry plus the renewal slack', () => {
    const e = entitlementFrom(purchase('SUBSCRIPTION_STATE_ACTIVE', '2027-01-07T12:00:00.000Z'), IDS, NOW);
    expect(e.entitled).toBe(true);
    expect(e.until).toBe(new Date(Date.parse('2027-01-07T12:00:00.000Z') + RENEWAL_SLACK_MS).toISOString());
    expect(e.productId).toBe('yigly_premium');
  });

  it('cancelled but paid: Premium until the expiry, no slack', () => {
    const p = purchase('SUBSCRIPTION_STATE_CANCELED', '2026-12-20T00:00:00.000Z');
    p.lineItems![0].autoRenewingPlan = { autoRenewEnabled: false };
    const e = entitlementFrom(p, IDS, NOW);
    expect(e).toMatchObject({ entitled: true, until: '2026-12-20T00:00:00.000Z' });
  });

  it('grace period keeps Premium; on hold, paused, expired and pending do not', () => {
    const future = '2026-12-10T00:00:00.000Z';
    expect(entitlementFrom(purchase('SUBSCRIPTION_STATE_IN_GRACE_PERIOD', future), IDS, NOW).entitled).toBe(true);
    for (const s of ['SUBSCRIPTION_STATE_ON_HOLD', 'SUBSCRIPTION_STATE_PAUSED', 'SUBSCRIPTION_STATE_EXPIRED', 'SUBSCRIPTION_STATE_PENDING', 'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED', 'SUBSCRIPTION_STATE_UNSPECIFIED']) {
      const e = entitlementFrom(purchase(s, future), IDS, NOW);
      expect({ s, entitled: e.entitled, until: e.until }).toEqual({ s, entitled: false, until: null });
    }
  });

  it('cancelled and past the expiry: no Premium', () => {
    expect(entitlementFrom(purchase('SUBSCRIPTION_STATE_CANCELED', '2026-12-01T00:00:00.000Z'), IDS, NOW).entitled).toBe(false);
  });

  it('a product that is not Premium gives nothing', () => {
    const p = purchase('SUBSCRIPTION_STATE_ACTIVE', '2027-01-01T00:00:00.000Z');
    p.lineItems![0].productId = 'someone_elses_product';
    expect(entitlementFrom(p, IDS, NOW)).toMatchObject({ entitled: false, productId: null });
  });

  it('survives a broken answer', () => {
    expect(entitlementFrom({} as SubscriptionPurchaseV2, IDS, NOW)).toMatchObject({ entitled: false, state: 'SUBSCRIPTION_STATE_UNSPECIFIED' });
    expect(entitlementFrom({ subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', lineItems: 'x' } as unknown as SubscriptionPurchaseV2, IDS, NOW).entitled).toBe(false);
  });

  it('asks to acknowledge only an entitled, unacknowledged purchase', () => {
    const pending = purchase('SUBSCRIPTION_STATE_ACTIVE', '2027-01-01T00:00:00.000Z', { acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING' });
    expect(entitlementFrom(pending, IDS, NOW).needsAcknowledge).toBe(true);
    expect(entitlementFrom(purchase('SUBSCRIPTION_STATE_ACTIVE', '2027-01-01T00:00:00.000Z'), IDS, NOW).needsAcknowledge).toBe(false);
  });

  it('reads the linked token, test flag and obfuscated account id', () => {
    const e = entitlementFrom(
      purchase('SUBSCRIPTION_STATE_ACTIVE', '2027-01-01T00:00:00.000Z', {
        linkedPurchaseToken: 'old-token',
        testPurchase: {},
        externalAccountIdentifiers: { obfuscatedExternalAccountId: obfuscatedAccountIdFor('u1') },
      }),
      IDS,
      NOW,
    );
    expect(e).toMatchObject({ linkedPurchaseToken: 'old-token', testPurchase: true, obfuscatedAccountId: obfuscatedAccountIdFor('u1') });
    expect(obfuscatedAccountIdFor('u1')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('parseDeveloperNotification', () => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64');

  it('reads a subscription notification', () => {
    expect(
      parseDeveloperNotification(
        b64({ version: '1.0', packageName: 'com.x', eventTimeMillis: '1', subscriptionNotification: { version: '1.0', notificationType: 2, purchaseToken: 'tok', subscriptionId: 'yigly_premium' } }),
      ),
    ).toEqual({ packageName: 'com.x', purchaseToken: 'tok', notificationType: 2, voided: false, test: false });
  });

  it('reads a refund (voided purchase) and a test notification', () => {
    expect(parseDeveloperNotification(b64({ packageName: 'com.x', voidedPurchaseNotification: { purchaseToken: 'tok', orderId: 'GPA.1', productType: 1 } }))).toMatchObject({
      purchaseToken: 'tok',
      voided: true,
    });
    expect(parseDeveloperNotification(b64({ packageName: 'com.x', testNotification: { version: '1.0' } }))).toMatchObject({ test: true, purchaseToken: null });
  });

  it('returns null for anything else', () => {
    expect(parseDeveloperNotification(undefined)).toBeNull();
    expect(parseDeveloperNotification('')).toBeNull();
    expect(parseDeveloperNotification('!!!not base64 json')).toBeNull();
    expect(parseDeveloperNotification(b64({ nope: 1 }))).toBeNull();
    expect(parseDeveloperNotification(b64('a string'))).toBeNull();
    expect(parseDeveloperNotification('A'.repeat(20_000))).toBeNull();
  });
});
