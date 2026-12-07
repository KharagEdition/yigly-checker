/**
 * Play billing service: verify a purchase, follow Google's notifications. Firestore in memory,
 * Google replaced by a fake PlayApi. No network.
 */
jest.mock('../../src/config/firebase', () => require('../helpers/memory-firestore').firebaseModule());

import { memoryFirestore } from '../helpers/memory-firestore';
import { createPlayBillingService } from '../../src/modules/billing/play-billing.service';
import { obfuscatedAccountIdFor, sha256Hex, type SubscriptionPurchaseV2 } from '../../src/domain/play-subscription';
import { playGrantKey, type PremiumGrants } from '../../src/domain/premium-grants';
import { PlayApiError, type PlayApi } from '../../src/providers/google-play/play-api';

const NOW = new Date('2026-12-07T12:00:00.000Z');
const PKG = 'com.kharagedition.yiglychecker';
const TOKEN = 'token-aaaaaaaaaaaa';

let answers: Record<string, SubscriptionPurchaseV2 | null | Error>;
const acked: string[] = [];
const changed: string[] = [];
const api: PlayApi = {
  async getSubscription(t) {
    const a = answers[t];
    if (a instanceof Error) throw a;
    return a ?? null;
  },
  async acknowledge(productId, t) {
    acked.push(`${productId}:${t}`);
  },
};
const service = createPlayBillingService({ api, packageName: PKG, productIds: ['yigly_premium'], onUserChanged: (u) => changed.push(u), now: () => NOW });

const sub = (state: string, expiry: string, extra: Partial<SubscriptionPurchaseV2> = {}): SubscriptionPurchaseV2 => ({
  subscriptionState: state,
  acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
  lineItems: [{ productId: 'yigly_premium', expiryTime: expiry, autoRenewingPlan: { autoRenewEnabled: false } }],
  ...extra,
});
const grants = (uid: string) => (memoryFirestore.data(`users/${uid}`)?.premiumGrants ?? {}) as PremiumGrants;
const purchaseDoc = (token: string) => memoryFirestore.data(`play_purchases/${sha256Hex(token)}`);
const notify = (token: string | null, extra: Record<string, unknown> = {}) =>
  service.handleNotification({ packageName: PKG, purchaseToken: token, notificationType: 2, voided: false, test: false, ...extra });

beforeEach(() => {
  memoryFirestore.clear();
  memoryFirestore.put('users/u1', { uid: 'u1', tier: 'free', email: 'a@b.c' });
  memoryFirestore.put('users/u2', { uid: 'u2', tier: 'free', email: 'd@e.f' });
  answers = {};
  acked.length = 0;
  changed.length = 0;
});

describe('verify', () => {
  it('grants Premium until the expiry, records the purchase without the token, and acknowledges it', async () => {
    answers[TOKEN] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-01-07T12:00:00.000Z');
    const r = await service.verify('u1', TOKEN);
    expect(r).toMatchObject({ entitled: true, state: 'SUBSCRIPTION_STATE_ACTIVE', premiumUntil: '2027-01-07T12:00:00.000Z' });
    expect(grants('u1')[playGrantKey(sha256Hex(TOKEN))]).toMatchObject({ source: 'play', until: '2027-01-07T12:00:00.000Z' });
    expect(purchaseDoc(TOKEN)).toMatchObject({ uid: 'u1', productId: 'yigly_premium', voided: false });
    expect(JSON.stringify(memoryFirestore.data(`play_purchases/${sha256Hex(TOKEN)}`))).not.toContain(TOKEN);
    expect(memoryFirestore.data('users/u1')).toMatchObject({ tier: 'free', email: 'a@b.c' }); // own tier untouched
    expect(acked).toEqual([`yigly_premium:${TOKEN}`]);
    expect(changed).toEqual(['u1']);
  });

  it('refuses a token Google does not know, and a product that is not Premium', async () => {
    await expect(service.verify('u1', TOKEN)).rejects.toMatchObject({ code: 'INVALID_PURCHASE', statusCode: 400 });
    answers[TOKEN] = { subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', lineItems: [{ productId: 'other', expiryTime: '2027-01-01T00:00:00Z' }] };
    await expect(service.verify('u1', TOKEN)).rejects.toMatchObject({ code: 'INVALID_PURCHASE' });
    expect(memoryFirestore.writes).toEqual([]);
  });

  it('refuses a purchase made for another account (obfuscated id) and one already bound to another account', async () => {
    answers[TOKEN] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-01-01T00:00:00.000Z', {
      externalAccountIdentifiers: { obfuscatedExternalAccountId: obfuscatedAccountIdFor('u2') },
    });
    await expect(service.verify('u1', TOKEN)).rejects.toMatchObject({ code: 'PURCHASE_OTHER_ACCOUNT', statusCode: 409 });
    await service.verify('u2', TOKEN);

    answers['token-bbbbbbbbbbbb'] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-01-01T00:00:00.000Z');
    await service.verify('u1', 'token-bbbbbbbbbbbb');
    await expect(service.verify('u2', 'token-bbbbbbbbbbbb')).rejects.toMatchObject({ code: 'PURCHASE_OTHER_ACCOUNT' });
    expect(Object.keys(grants('u2'))).toEqual([playGrantKey(sha256Hex(TOKEN))]);
  });

  it('answers 503 when Google cannot be reached or billing is not configured', async () => {
    answers[TOKEN] = new PlayApiError('down', 503);
    await expect(service.verify('u1', TOKEN)).rejects.toMatchObject({ code: 'BILLING_UNAVAILABLE', statusCode: 503 });
    const off = createPlayBillingService({ api: null, packageName: PKG, productIds: ['yigly_premium'], onUserChanged: () => undefined });
    await expect(off.verify('u1', TOKEN)).rejects.toMatchObject({ code: 'BILLING_NOT_CONFIGURED', statusCode: 503 });
  });

  it('a new purchase that replaces an older one removes the older grant', async () => {
    answers['old-token-aaaaaaa'] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-01-01T00:00:00.000Z');
    await service.verify('u1', 'old-token-aaaaaaa');
    answers[TOKEN] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-12-07T00:00:00.000Z', { linkedPurchaseToken: 'old-token-aaaaaaa' });
    await service.verify('u1', TOKEN);
    expect(Object.keys(grants('u1'))).toEqual([playGrantKey(sha256Hex(TOKEN))]);
  });

  it('keeps a reward grant when a Play purchase is added', async () => {
    memoryFirestore.put('users/u1', { uid: 'u1', premiumGrants: { referral: { source: 'referral', until: '2027-06-01T00:00:00.000Z', updatedAt: '' } } });
    answers[TOKEN] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-01-07T12:00:00.000Z');
    const r = await service.verify('u1', TOKEN);
    expect(r.premiumUntil).toBe('2027-06-01T00:00:00.000Z');
    expect(Object.keys(grants('u1')).sort()).toEqual([playGrantKey(sha256Hex(TOKEN)), 'referral'].sort());
  });

  it('does not acknowledge twice, and a failed acknowledge does not undo the grant', async () => {
    answers[TOKEN] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-01-07T12:00:00.000Z', { acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' });
    await service.verify('u1', TOKEN);
    expect(acked).toEqual([]);

    const failing = createPlayBillingService({
      api: { ...api, acknowledge: async () => { throw new PlayApiError('x', 500); } },
      packageName: PKG, productIds: ['yigly_premium'], onUserChanged: () => undefined, now: () => NOW,
    });
    answers['token-cccccccccccc'] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-01-07T12:00:00.000Z');
    await expect(failing.verify('u2', 'token-cccccccccccc')).resolves.toMatchObject({ entitled: true });
  });
});

describe('handleNotification', () => {
  beforeEach(async () => {
    answers[TOKEN] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-01-07T12:00:00.000Z');
    await service.verify('u1', TOKEN);
    changed.length = 0;
  });

  it('renewal: looks the purchase up again and moves the end forward', async () => {
    answers[TOKEN] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-02-07T12:00:00.000Z');
    expect(await notify(TOKEN)).toBe('updated');
    expect(grants('u1')[playGrantKey(sha256Hex(TOKEN))].until).toBe('2027-02-07T12:00:00.000Z');
    expect(changed).toEqual(['u1']);
  });

  it('cancel keeps Premium to the end of the paid period; hold and expiry remove it', async () => {
    answers[TOKEN] = sub('SUBSCRIPTION_STATE_CANCELED', '2027-01-07T12:00:00.000Z');
    await notify(TOKEN, { notificationType: 3 });
    expect(grants('u1')[playGrantKey(sha256Hex(TOKEN))].until).toBe('2027-01-07T12:00:00.000Z');

    answers[TOKEN] = sub('SUBSCRIPTION_STATE_ON_HOLD', '2026-12-06T00:00:00.000Z');
    await notify(TOKEN, { notificationType: 5 });
    expect(grants('u1')).toEqual({});
  });

  it('grace period keeps Premium', async () => {
    answers[TOKEN] = sub('SUBSCRIPTION_STATE_IN_GRACE_PERIOD', '2026-12-14T00:00:00.000Z');
    await notify(TOKEN, { notificationType: 6 });
    expect(grants('u1')[playGrantKey(sha256Hex(TOKEN))].until).toBe('2026-12-14T00:00:00.000Z');
  });

  it('a refund removes Premium for good, even if Google still shows the subscription active', async () => {
    await notify(TOKEN, { voided: true, notificationType: null });
    expect(grants('u1')).toEqual({});
    expect(purchaseDoc(TOKEN)).toMatchObject({ voided: true });
    const again = await service.verify('u1', TOKEN);
    expect(again).toMatchObject({ entitled: false, premiumUntil: null });
    expect(grants('u1')).toEqual({});
  });

  it('a token Google no longer knows removes the grant', async () => {
    answers[TOKEN] = null;
    await notify(TOKEN);
    expect(grants('u1')).toEqual({});
  });

  it('ignores other apps, tests, unknown tokens and empty messages without writing', async () => {
    memoryFirestore.writes.length = 0;
    expect(await service.handleNotification({ packageName: 'com.other', purchaseToken: TOKEN, notificationType: 2, voided: false, test: false })).toBe('ignored');
    expect(await notify(null, { test: true })).toBe('test');
    expect(await notify(null)).toBe('ignored');
    expect(await notify('never-verified-token')).toBe('unknown-token');
    expect(memoryFirestore.writes).toEqual([]);
  });

  it('throws (so Pub/Sub retries) when Google cannot be reached', async () => {
    answers[TOKEN] = new PlayApiError('down', 500);
    await expect(notify(TOKEN)).rejects.toMatchObject({ statusCode: 503 });
    expect(grants('u1')[playGrantKey(sha256Hex(TOKEN))]).toBeDefined();
  });
});

describe('account deletion', () => {
  it('unbinds the purchase so it can be restored into a new account', async () => {
    // The memory Firestore has no queries, so this checks the binding rule the deletion relies on.
    answers[TOKEN] = sub('SUBSCRIPTION_STATE_ACTIVE', '2027-01-07T12:00:00.000Z');
    await service.verify('u1', TOKEN);
    memoryFirestore.remove(`play_purchases/${sha256Hex(TOKEN)}`);
    await expect(service.verify('u2', TOKEN)).resolves.toMatchObject({ entitled: true });
  });
});
