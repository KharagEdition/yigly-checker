/**
 * Premium grants: Premium from Play or a reward, kept apart from the user's own tier
 * (domain/premium-grants.ts).
 */
import { activeGrantUntil, hasActiveGrant, playGrantKey, withGrant, type PremiumGrants } from '../../src/domain/premium-grants';

const NOW = new Date('2026-12-07T12:00:00.000Z');
const at = (iso: string) => ({ until: iso, updatedAt: NOW.toISOString() });

describe('premium grants', () => {
  it('has no active grant when there are none', () => {
    expect(activeGrantUntil(undefined, NOW)).toBeNull();
    expect(activeGrantUntil({}, NOW)).toBeNull();
    expect(hasActiveGrant(null, NOW)).toBe(false);
  });

  it('takes the latest end among running grants and ignores ended ones', () => {
    const grants: PremiumGrants = {
      'play:a': { source: 'play', ...at('2027-01-07T12:00:00.000Z') },
      referral: { source: 'referral', ...at('2027-02-01T00:00:00.000Z') },
      'play:old': { source: 'play', ...at('2026-11-01T00:00:00.000Z') },
    };
    expect(activeGrantUntil(grants, NOW)).toBe('2027-02-01T00:00:00.000Z');
  });

  it('ignores grants with an unknown source or a broken date', () => {
    const grants = {
      x: { source: 'gift', until: '2030-01-01T00:00:00.000Z', updatedAt: '' },
      y: { source: 'play', until: 'not a date', updatedAt: '' },
    } as unknown as PremiumGrants;
    expect(hasActiveGrant(grants, NOW)).toBe(false);
  });

  it('withGrant sets, replaces and removes one key without touching the others', () => {
    const base: PremiumGrants = { referral: { source: 'referral', ...at('2027-01-01T00:00:00.000Z') } };
    const added = withGrant(base, 'play:a', { source: 'play', ...at('2027-03-01T00:00:00.000Z') }, NOW);
    expect(Object.keys(added).sort()).toEqual(['play:a', 'referral']);
    expect(base['play:a']).toBeUndefined(); // copy, not a change in place
    const removed = withGrant(added, 'play:a', null, NOW);
    expect(Object.keys(removed)).toEqual(['referral']);
  });

  it('withGrant drops grants that ended more than 30 days ago', () => {
    const base: PremiumGrants = {
      'play:ancient': { source: 'play', ...at('2026-10-01T00:00:00.000Z') },
      'play:recent': { source: 'play', ...at('2026-11-20T00:00:00.000Z') },
    };
    expect(Object.keys(withGrant(base, 'referral', null, NOW))).toEqual(['play:recent']);
  });

  it('playGrantKey uses the first 32 hex characters of the token hash', () => {
    expect(playGrantKey('a'.repeat(64))).toBe(`play:${'a'.repeat(32)}`);
  });
});
