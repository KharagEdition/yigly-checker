/**
 * GET /v1/referral and POST /v1/referral/claim: the real router and service, Firestore in memory.
 */
jest.mock('../../src/config/firebase', () => require('../helpers/memory-firestore').firebaseModule());
const mockGetAccess = jest.fn();
jest.mock('../../src/services/access.service', () => ({
  accessService: { invalidate: jest.fn(), getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));

import express from 'express';
import request from 'supertest';
import { createReferralRouter } from '../../src/modules/referral/referral.router';
import { createReferralService } from '../../src/modules/referral/referral.service';
import { DEFAULT_REFERRAL_LIMITS } from '../../src/domain/referral';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { createTokenPair } from '../../src/utils/jwt';
import { memoryFirestore } from '../helpers/memory-firestore';

const service = createReferralService({
  limits: DEFAULT_REFERRAL_LIMITS,
  packageName: 'com.kharagedition.yiglychecker',
  hashDevice: (d) => `h-${d}`,
  hashPerson: (k) => `p-${k}`,
  isBlocked: async () => false,
  isVerified: async (_u, user) => user.emailVerified === true,
  onUserChanged: () => undefined,
  newCode: () => 'FRNDS234',
});

function app(enabled = true) {
  const a = express();
  a.use(express.json());
  a.use('/v1/referral', createReferralRouter(service, enabled));
  a.use(errorMiddleware);
  return a;
}
let n = 0;
const bearer = (uid: string) => `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;
const device = () => (n.toString(16).padStart(4, '0') + 'c'.repeat(60)).slice(0, 64);
const now = Date.now();

beforeEach(() => {
  n += 1;
  memoryFirestore.clear();
  memoryFirestore.put(`users/inv${n}`, { uid: `inv${n}`, emailVerified: true, createdAt: new Date(now - 100 * 86_400_000).toISOString() });
  memoryFirestore.put(`users/new${n}`, { uid: `new${n}`, emailVerified: true, createdAt: new Date(now - 86_400_000).toISOString() });
  mockGetAccess.mockResolvedValue({ plan: 'premium' });
});

describe('GET /v1/referral', () => {
  it('needs sign-in', async () => {
    await request(app()).get('/v1/referral').expect(401);
  });

  it('returns the code and link', async () => {
    const res = await request(app()).get('/v1/referral').set('Authorization', bearer(`inv${n}`)).expect(200);
    expect(res.body.data).toMatchObject({ code: 'FRNDS234', days: 7, rewarded: 0 });
    expect(res.body.data.link).toContain('referrer=ref%3DFRNDS234');
  });

  it('answers 503 when invites are switched off', async () => {
    const res = await request(app(false)).get('/v1/referral').set('Authorization', bearer(`inv${n}`)).expect(503);
    expect(res.body.error.code).toBe('REFERRAL_OFF');
    // A claim is refused before sign-in or validation, and writes nothing.
    const before = memoryFirestore.writes.length;
    const claim = await request(app(false)).post('/v1/referral/claim').set('Authorization', bearer(`new${n}`)).send({ code: 'FRNDS234', device: device() }).expect(503);
    expect(claim.body.error.code).toBe('REFERRAL_OFF');
    await request(app(false)).post('/v1/referral/claim').send({}).expect(503);
    expect(memoryFirestore.writes.length).toBe(before);
  });
});

describe('POST /v1/referral/claim', () => {
  it('needs sign-in', async () => {
    await request(app()).post('/v1/referral/claim').send({ code: 'FRNDS234', device: device() }).expect(401);
  });

  it('claims a typed code (lower case, dash) and returns the plan', async () => {
    await request(app()).get('/v1/referral').set('Authorization', bearer(`inv${n}`)).expect(200);
    const res = await request(app())
      .post('/v1/referral/claim')
      .set('Authorization', bearer(`new${n}`))
      .send({ code: 'frnds-234', device: device() })
      .expect(200);
    expect(res.body.data).toMatchObject({ days: 7, plan: 'premium' });
    expect(res.body.data.premiumUntil).toEqual(expect.any(String));
  });

  it('a claim that worked is a success even when the plan cannot be read', async () => {
    await request(app()).get('/v1/referral').set('Authorization', bearer(`inv${n}`)).expect(200);
    mockGetAccess.mockRejectedValueOnce(new Error('firestore busy'));
    const res = await request(app()).post('/v1/referral/claim').set('Authorization', bearer(`new${n}`)).send({ code: 'FRNDS234', device: device() }).expect(200);
    expect(res.body.data).toMatchObject({ days: 7, plan: null });
  });

  it('refuses a bad device id and a code that cannot exist', async () => {
    await request(app()).post('/v1/referral/claim').set('Authorization', bearer(`new${n}`)).send({ code: 'FRNDS234', device: 'ANDROID-ID-RAW' }).expect(422);
    const res = await request(app()).post('/v1/referral/claim').set('Authorization', bearer(`new${n}`)).send({ code: '!!', device: device() }).expect(404);
    expect(res.body.error.code).toBe('REFERRAL_CODE_NOT_FOUND');
  });

  it('says why a claim is refused', async () => {
    await request(app()).get('/v1/referral').set('Authorization', bearer(`inv${n}`)).expect(200);
    const res = await request(app()).post('/v1/referral/claim').set('Authorization', bearer(`inv${n}`)).send({ code: 'FRNDS234', device: device() }).expect(409);
    expect(res.body.error).toMatchObject({ code: 'REFERRAL_OWN_CODE', message: expect.stringContaining('own invite code') });
  });
});

describe('REFERRAL_ENABLED', () => {
  function flag(value: string | undefined): boolean {
    const saved = process.env.REFERRAL_ENABLED;
    if (value === undefined) delete process.env.REFERRAL_ENABLED;
    else process.env.REFERRAL_ENABLED = value;
    try {
      let on = true;
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        on = (require('../../src/config/env') as typeof import('../../src/config/env')).env.REFERRAL_ENABLED;
      });
      return on;
    } finally {
      if (saved === undefined) delete process.env.REFERRAL_ENABLED;
      else process.env.REFERRAL_ENABLED = saved;
    }
  }

  it('is off when not set (merged dark), and only true turns it on', () => {
    expect(flag(undefined)).toBe(false);
    expect(flag('false')).toBe(false);
    expect(flag('true')).toBe(true);
  });
});
