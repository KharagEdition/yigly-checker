/**
 * POST /v1/billing/play/verify and /v1/billing/play/rtdn: the real router and service, Firestore
 * in memory, Google replaced by a fake. No network.
 */
jest.mock('../../src/config/firebase', () => require('../helpers/memory-firestore').firebaseModule());
const mockGetAccess = jest.fn();
jest.mock('../../src/services/access.service', () => ({
  accessService: { invalidate: jest.fn(), getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));

import { randomBytes } from 'crypto';
import express from 'express';
import request from 'supertest';
import { createBillingRouter, sameSecret } from '../../src/modules/billing/billing.router';
import { createPlayBillingService } from '../../src/modules/billing/play-billing.service';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { createTokenPair } from '../../src/utils/jwt';
import { memoryFirestore } from '../helpers/memory-firestore';
import type { SubscriptionPurchaseV2 } from '../../src/domain/play-subscription';

const PKG = 'com.kharagedition.yiglychecker';
// Made per run, so no secret-looking value is in the code.
const SECRET = randomBytes(24).toString('hex');
let answers: Record<string, SubscriptionPurchaseV2 | null> = {};
const service = createPlayBillingService({
  api: { getSubscription: async (t) => answers[t] ?? null, acknowledge: async () => undefined },
  packageName: PKG,
  productIds: ['yigly_premium'],
  onUserChanged: () => undefined,
});

function app(secret: string | null = SECRET) {
  const a = express();
  a.use(express.json());
  a.use('/v1/billing', createBillingRouter(service, secret ?? undefined));
  a.use(errorMiddleware);
  return a;
}
let n = 0;
const bearer = (uid: string) => `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;
const future = new Date(Date.now() + 30 * 86_400_000).toISOString();
const active = (): SubscriptionPurchaseV2 => ({
  subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
  acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
  lineItems: [{ productId: 'yigly_premium', expiryTime: future }],
});
const push = (o: unknown) => ({ message: { data: Buffer.from(JSON.stringify(o)).toString('base64'), messageId: '1' }, subscription: 'projects/p/subscriptions/s' });

beforeEach(() => {
  n += 1;
  memoryFirestore.clear();
  answers = {};
  mockGetAccess.mockResolvedValue({ plan: 'premium' });
});

describe('POST /v1/billing/play/verify', () => {
  it('needs sign-in', async () => {
    await request(app()).post('/v1/billing/play/verify').send({ purchaseToken: 'token-123456789' }).expect(401);
  });

  it('refuses a malformed token before calling Google', async () => {
    const uid = `u-${n}`;
    for (const purchaseToken of ['short', 'has spaces in it ok', 'x'.repeat(1001), 42]) {
      await request(app()).post('/v1/billing/play/verify').set('Authorization', bearer(uid)).send({ purchaseToken }).expect(422);
    }
  });

  it('verifies a purchase and returns the plan', async () => {
    const uid = `u-${n}`;
    memoryFirestore.put(`users/${uid}`, { uid });
    answers['token-123456789'] = active();
    const res = await request(app()).post('/v1/billing/play/verify').set('Authorization', bearer(uid)).send({ purchaseToken: 'token-123456789' }).expect(200);
    expect(res.body.data).toMatchObject({ entitled: true, plan: 'premium', productId: 'yigly_premium' });
  });

  it('answers 400 for a token Google does not know', async () => {
    const uid = `u-${n}`;
    memoryFirestore.put(`users/${uid}`, { uid });
    const res = await request(app()).post('/v1/billing/play/verify').set('Authorization', bearer(uid)).send({ purchaseToken: 'token-unknown-1' }).expect(400);
    expect(res.body.error.code).toBe('INVALID_PURCHASE');
  });
});

describe('POST /v1/billing/play/rtdn', () => {
  it('is hidden (404) without the right secret, or when no secret is configured', async () => {
    await request(app()).post('/v1/billing/play/rtdn').send(push({ packageName: PKG })).expect(404);
    await request(app()).post('/v1/billing/play/rtdn?token=wrong').send(push({ packageName: PKG })).expect(404);
    await request(app(null)).post(`/v1/billing/play/rtdn?token=${SECRET}`).send(push({ packageName: PKG })).expect(404);
  });

  it('acknowledges (204) messages it cannot read, test notifications and unknown tokens', async () => {
    await request(app()).post(`/v1/billing/play/rtdn?token=${SECRET}`).send({ message: { data: '???' } }).expect(204);
    await request(app()).post(`/v1/billing/play/rtdn?token=${SECRET}`).send(push({ packageName: PKG, testNotification: {} })).expect(204);
    await request(app())
      .post(`/v1/billing/play/rtdn?token=${SECRET}`)
      .send(push({ packageName: PKG, subscriptionNotification: { notificationType: 2, purchaseToken: 'nobody' } }))
      .expect(204);
  });

  it('applies a cancellation to the owner of the purchase', async () => {
    const uid = `u-${n}`;
    memoryFirestore.put(`users/${uid}`, { uid });
    answers['token-123456789'] = active();
    await request(app()).post('/v1/billing/play/verify').set('Authorization', bearer(uid)).send({ purchaseToken: 'token-123456789' }).expect(200);
    answers['token-123456789'] = { ...active(), subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED' };
    await request(app())
      .post(`/v1/billing/play/rtdn?token=${SECRET}`)
      .send(push({ packageName: PKG, subscriptionNotification: { notificationType: 13, purchaseToken: 'token-123456789' } }))
      .expect(204);
    expect(memoryFirestore.data(`users/${uid}`)?.premiumGrants).toEqual({});
  });
});

describe('sameSecret', () => {
  it('matches only the exact secret', () => {
    expect(sameSecret(SECRET, SECRET)).toBe(true);
    expect(sameSecret(`${SECRET}x`, SECRET)).toBe(false);
    expect(sameSecret('', SECRET)).toBe(false);
    expect(sameSecret(['a'], SECRET)).toBe(false);
  });
});
