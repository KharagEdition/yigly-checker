/**
 * Email sign-up: the typed name is used when the token has none, verification and provider are
 * saved, and empty token values never overwrite what is saved.
 */

const mockVerify = jest.fn();
const store = new Map<string, Record<string, unknown>>();

jest.mock('../../src/config/firebase', () => ({
  firebaseAuth: { verifyIdToken: (...a: unknown[]) => mockVerify(...a) },
  firebaseMessaging: {},
  firestoreDb: {
    collection: () => ({
      doc: (id: string) => {
        const ref = {
          get: async () => ({ exists: store.has(id), data: () => store.get(id) }),
          set: async (v: Record<string, unknown>) => void store.set(id, { ...v }),
          // Like Firestore: create() refuses a doc that exists (gRPC ALREADY_EXISTS).
          create: async (v: Record<string, unknown>) => {
            if (store.has(id)) throw Object.assign(new Error('6 ALREADY_EXISTS: Document already exists'), { code: 6 });
            store.set(id, { ...v });
          },
          update: async (v: Record<string, unknown>) => void store.set(id, { ...store.get(id), ...v }),
        };
        return ref;
      },
    }),
  },
}));
jest.mock('../../src/repositories/blocklist.repository', () => ({
  blocklistRepository: { isBlocked: async () => false },
}));
jest.mock('../../src/analytics/user-context', () => ({ userFields: async () => ({}) }));
jest.mock('../../src/analytics/analytics.service', () => ({ analytics: { track: () => undefined } }));

import { loginSchema } from '../../src/modules/auth/auth.schema';
import { authService } from '../../src/modules/auth/auth.service';

describe('email sign-in', () => {
  beforeEach(() => {
    store.clear();
    mockVerify.mockReset();
  });

  it('accepts an optional name', () => {
    expect(loginSchema.parse({ firebaseToken: 't', name: '  Pema  ' }).name).toBe('Pema');
    expect(loginSchema.safeParse({ firebaseToken: 't', name: '' }).success).toBe(false);
  });

  it('uses the typed name when the token has none, and saves verification and provider', async () => {
    mockVerify.mockResolvedValue({ uid: 'u1', email: 'p@x.org', email_verified: false, firebase: { sign_in_provider: 'password' } });
    const r = await authService.login({ firebaseToken: 't', name: 'Pema' });
    expect(r.user.name).toBe('Pema');
    expect(store.get('u1')).toMatchObject({ name: 'Pema', emailVerified: false, signInProvider: 'password' });
  });

  it('does not overwrite a saved name or photo with empty token values', async () => {
    mockVerify.mockResolvedValue({ uid: 'u2', email: 'p@x.org', name: 'Pema', picture: 'https://p', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
    await authService.login({ firebaseToken: 't' });
    mockVerify.mockResolvedValue({ uid: 'u2', email: 'p@x.org', email_verified: true, firebase: { sign_in_provider: 'password' } });
    await authService.login({ firebaseToken: 't' });
    expect(store.get('u2')).toMatchObject({ name: 'Pema', photoUrl: 'https://p', signInProvider: 'password', emailVerified: true });
  });
});
