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

  it('creates an adult profile with analytics and research on, marketing off', async () => {
    const p = await profileRepository.upsert('u1', { ageGroup: '25_34' });
    expect(p.consent).toMatchObject({ analytics: true, marketing: false, research: true });
    expect(p).toMatchObject({ userId: 'u1', ageGroup: '25_34', schemaVersion: 1 });
  });

  it('switches analytics and research off by default for under-18s', async () => {
    const p = await profileRepository.upsert('u2', { ageGroup: 'under_18' });
    expect(p.consent).toMatchObject({ analytics: false, research: false });
  });

  it.each(['undisclosed', undefined] as const)('leaves research off for a new profile with age %s (adulthood unknown)', async (ageGroup) => {
    const p = await profileRepository.upsert('u2b', ageGroup ? { ageGroup } : { country: 'IN' });
    expect(p.consent.research).toBe(false);
  });

  it('lets an adult turn research off and keeps it off on later saves', async () => {
    await profileRepository.upsert('u2c', { ageGroup: '18_24' });
    expect((await profileRepository.upsert('u2c', { consent: { research: false } })).consent.research).toBe(false);
    expect((await profileRepository.upsert('u2c', { country: 'NP' })).consent.research).toBe(false);
  });

  it('does not change the stored research choice of an existing profile (no migration)', async () => {
    store.set('u2d', {
      userId: 'u2d',
      ageGroup: '25_34',
      consent: { analytics: true, marketing: false, research: false, consentedAt: '2026-11-01T00:00:00.000Z' },
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
      schemaVersion: 1,
    });
    const p = await profileRepository.upsert('u2d', { occupation: 'writer' });
    expect(p.consent.research).toBe(false);
  });

  it('never lets an under-18 turn research on', async () => {
    await profileRepository.upsert('u2e', { ageGroup: 'under_18' });
    expect((await profileRepository.upsert('u2e', { consent: { research: true } })).consent.research).toBe(false);
    // Not even in the same request that sets the age group.
    expect((await profileRepository.upsert('u2f', { ageGroup: 'under_18', consent: { research: true } })).consent.research).toBe(false);
  });

  it('switches research off when an adult moves into under-18', async () => {
    await profileRepository.upsert('u2g', { ageGroup: '25_34' });
    const p = await profileRepository.upsert('u2g', { ageGroup: 'under_18' });
    expect(p.consent.research).toBe(false);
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
    const p = await profileRepository.upsert('u5', { consent: { marketing: true } });
    expect(p.consent).toMatchObject({ analytics: true, marketing: true, research: true });
  });

  it('merges preferences one setting at a time', async () => {
    await profileRepository.upsert('u6', { preferences: { rewriteStyle: 'formal', autoCheck: true } });
    const p = await profileRepository.upsert('u6', { preferences: { autoCheck: false } });
    expect(p.preferences).toEqual({ rewriteStyle: 'formal', autoCheck: false });
  });
});
