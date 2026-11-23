/**
 * Profile: request validation and the consent rules in the repository.
 */

const store = new Map<string, Record<string, unknown>>();

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {
    collection: () => ({
      doc: (id: string) => ({
        get: async () => ({ exists: store.has(id), data: () => store.get(id) }),
        set: async (v: Record<string, unknown>) => void store.set(id, v),
        delete: async () => void store.delete(id),
      }),
    }),
  },
}));

import { updateProfileSchema } from '../../src/modules/user/profile.schema';
import { profileRepository } from '../../src/repositories/profile.repository';

describe('updateProfileSchema', () => {
  it('accepts only an age group (what sign-up sends)', () => {
    expect(updateProfileSchema.safeParse({ ageGroup: '25_34' }).success).toBe(true);
  });

  it('rejects unknown values and unknown fields', () => {
    expect(updateProfileSchema.safeParse({ ageGroup: 'teen' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ ageGroup: '25_34', email: 'x@y.z' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
  });

  it('upper-cases the country and validates it', () => {
    expect(updateProfileSchema.parse({ country: 'in' }).country).toBe('IN');
    expect(updateProfileSchema.safeParse({ country: 'India' }).success).toBe(false);
  });

  it('accepts writing preferences and rejects unknown ones', () => {
    const ok = updateProfileSchema.parse({ preferences: { rewriteStyle: 'simple', translateTo: 'Tibetan', autoCheck: false } });
    expect(ok.preferences).toEqual({ rewriteStyle: 'simple', translateTo: 'tibetan', autoCheck: false });
    expect(updateProfileSchema.safeParse({ preferences: { rewriteStyle: 'loud' } }).success).toBe(false);
    // friendly can be the saved default Rewrite style
    expect(updateProfileSchema.safeParse({ preferences: { rewriteStyle: 'friendly' } }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ preferences: { theme: 'dark' } }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ preferences: { voiceSample: 'x'.repeat(1501) } }).success).toBe(false);
  });

  it('limits list sizes', () => {
    expect(updateProfileSchema.safeParse({ interests: Array(11).fill('a') }).success).toBe(false);
  });
});

describe('profileRepository.upsert', () => {
  beforeEach(() => store.clear());

  it('creates a profile with analytics on and research/marketing off', async () => {
    const p = await profileRepository.upsert('u1', { ageGroup: '25_34' });
    expect(p.consent).toMatchObject({ analytics: true, marketing: false, research: false });
    expect(p).toMatchObject({ userId: 'u1', ageGroup: '25_34', schemaVersion: 1 });
  });

  it('switches analytics off by default for under-18s', async () => {
    const p = await profileRepository.upsert('u2', { ageGroup: 'under_18' });
    expect(p.consent.analytics).toBe(false);
  });

  it('switches analytics off when a user moves into under-18 later', async () => {
    await profileRepository.upsert('u3', { ageGroup: '25_34' });
    const p = await profileRepository.upsert('u3', { ageGroup: 'under_18' });
    expect(p.consent.analytics).toBe(false);
  });

  it('merges later saves instead of replacing the profile', async () => {
    await profileRepository.upsert('u4', { ageGroup: '35_44' });
    const p = await profileRepository.upsert('u4', { country: 'IN', occupation: 'teacher' });
    expect(p).toMatchObject({ ageGroup: '35_44', country: 'IN', occupation: 'teacher' });
  });

  it('only changes the consent flags that were sent', async () => {
    await profileRepository.upsert('u5', { ageGroup: '35_44' });
    const p = await profileRepository.upsert('u5', { consent: { research: true } });
    expect(p.consent).toMatchObject({ analytics: true, marketing: false, research: true });
  });

  it('merges preferences one setting at a time', async () => {
    await profileRepository.upsert('u6', { preferences: { rewriteStyle: 'formal', autoCheck: true } });
    const p = await profileRepository.upsert('u6', { preferences: { autoCheck: false } });
    expect(p.preferences).toEqual({ rewriteStyle: 'formal', autoCheck: false });
  });
});
