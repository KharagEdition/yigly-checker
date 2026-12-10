/**
 * PLAY_BILLING_ENABLED (Tashi, 2026-12-09): Play billing is merged dark. Off by default, the real app
 * has no /v1/billing routes at all; 'true' mounts them. env.ts and app.ts are loaded fresh per case.
 */
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: { collection: jest.fn() },
  firebaseAuth: {},
  firebaseMessaging: {},
}));
jest.mock('../../src/repositories/blocklist.repository', () => ({
  blocklistRepository: { isBlocked: jest.fn().mockResolvedValue(false) },
}));
jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: jest.fn(), invalidate: jest.fn(), invalidateAll: jest.fn() },
}));

import request from 'supertest';
import type { Express } from 'express';

function withFlag<T>(value: string | undefined, load: () => T): T {
  const saved = process.env.PLAY_BILLING_ENABLED;
  if (value === undefined) delete process.env.PLAY_BILLING_ENABLED;
  else process.env.PLAY_BILLING_ENABLED = value;
  try {
    let out!: T;
    jest.isolateModules(() => {
      out = load();
    });
    return out;
  } finally {
    if (saved === undefined) delete process.env.PLAY_BILLING_ENABLED;
    else process.env.PLAY_BILLING_ENABLED = saved;
  }
}

/* eslint-disable @typescript-eslint/no-require-imports */
const flag = (value: string | undefined) =>
  withFlag(value, () => (require('../../src/config/env') as typeof import('../../src/config/env')).env.PLAY_BILLING_ENABLED);
const appWith = (value: string | undefined) => withFlag(value, () => (require('../../src/app') as { default: Express }).default);
/* eslint-enable @typescript-eslint/no-require-imports */

describe('PLAY_BILLING_ENABLED', () => {
  it('is off when not set, and only the exact string true turns it on', () => {
    expect(flag(undefined)).toBe(false);
    expect(flag('false')).toBe(false);
    expect(flag('TRUE')).toBe(false);
    expect(flag('true')).toBe(true);
  });

  it('off: the app has no billing routes (verify and the notification push answer 404)', async () => {
    const app = appWith(undefined);
    await request(app).post('/v1/billing/play/verify').send({ purchaseToken: 'token-123456789' }).expect(404);
    await request(app).post('/v1/billing/play/rtdn?token=x').send({}).expect(404);
  });

  it('on: the billing routes are mounted (verify asks for sign-in)', async () => {
    const app = appWith('true');
    await request(app).post('/v1/billing/play/verify').send({ purchaseToken: 'token-123456789' }).expect(401);
  });
});
