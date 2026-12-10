/**
 * Website prices by country (PAYMENTS-PLAN §8.5) and GET /v1/pricing. The table is checked number by
 * number against the doc. No network, no Firestore.
 */
let mockFlag = true;
jest.mock('../../src/config/new-plans', () => ({ newPlansEnabled: () => mockFlag }));
const mockGetAllowance = jest.fn();
jest.mock('../../src/repositories/config.repository', () => ({
  configRepository: { getAllowance: (...a: unknown[]) => mockGetAllowance(...a) },
}));
const mockLookup = jest.fn();
jest.mock('../../src/safety/geo', () => ({ geo: { lookup: (...a: unknown[]) => mockLookup(...a) } }));
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

import express from 'express';
import request from 'supertest';
import pricingRouter, { PRICING_RATE_LIMIT_MAX } from '../../src/modules/pricing/pricing.router';
import { errorMiddleware, notFoundMiddleware } from '../../src/middleware/error.middleware';
import { DEFAULT_ALLOWANCE, mergeAllowance } from '../../src/domain/allowance';
import { BILLING, normalizeCountry, planSizes, PRICE_TABLE, tierForCountry } from '../../src/domain/pricing';

function app() {
  const a = express();
  a.set('trust proxy', 1);
  a.use('/v1/pricing', pricingRouter);
  a.use(notFoundMiddleware);
  a.use(errorMiddleware);
  return a;
}
// Each test uses its own client IP so the real per-IP limiter does not carry over.
let ipNo = 0;
const get = (query = '', headers: Record<string, string> = {}) =>
  request(app()).get(`/v1/pricing${query}`).set({ 'X-Forwarded-For': `10.0.0.${++ipNo}`, ...headers });

beforeEach(() => {
  mockFlag = true;
  mockGetAllowance.mockReset().mockResolvedValue(DEFAULT_ALLOWANCE);
  mockLookup.mockReset().mockReturnValue({ ip_country: null });
});

describe('price table (§8.5)', () => {
  const row = (tier: keyof typeof PRICE_TABLE, plan: 'starter' | 'premium') => {
    const r = PRICE_TABLE[tier].plans[plan];
    return [r.monthly.perMonth, r.quarterly.perMonth, r.yearly.perMonth, r.yearly.total];
  };

  it('Tier 1 in US dollars', () => {
    expect(PRICE_TABLE['1'].currency).toBe('USD');
    expect(row('1', 'starter')).toEqual([400, 320, 200, 2400]);
    expect(row('1', 'premium')).toEqual([1000, 800, 500, 6000]);
  });

  it('Tier 2 (India) in rupees, yearly totals as set by hand', () => {
    expect(PRICE_TABLE['2'].currency).toBe('INR');
    expect(row('2', 'starter')).toEqual([14900, 11900, 7500, 89900]);
    expect(row('2', 'premium')).toEqual([34900, 27900, 17500, 209900]);
  });

  it('Tier 3 and the middle tier in US dollars', () => {
    expect(row('3', 'starter')).toEqual([150, 120, 75, 900]);
    expect(row('3', 'premium')).toEqual([350, 280, 175, 2100]);
    expect(row('middle', 'starter')).toEqual([200, 160, 100, 1200]);
    expect(row('middle', 'premium')).toEqual([500, 400, 250, 3000]);
  });

  it('3 months is 20% off and yearly 50% off the monthly price', () => {
    expect(BILLING).toEqual({ monthly: { months: 1, discountPercent: 0 }, quarterly: { months: 3, discountPercent: 20 }, yearly: { months: 12, discountPercent: 50 } });
    for (const t of Object.values(PRICE_TABLE)) {
      for (const plan of Object.values(t.plans)) {
        // Rounded by hand per currency (India ₹149 → ₹119), so within one rupee or cent.
        expect(Math.abs(plan.quarterly.perMonth - plan.monthly.perMonth * 0.8)).toBeLessThanOrEqual(100);
        expect(plan.quarterly.total).toBe(plan.quarterly.perMonth * 3);
        expect(Math.abs(plan.yearly.perMonth - plan.monthly.perMonth * 0.5)).toBeLessThanOrEqual(50);
      }
    }
  });

  it('countries map to tiers; unknown and missing go to the middle tier', () => {
    for (const c of ['US', 'CA', 'GB', 'DE', 'FR', 'CH', 'AU', 'NZ', 'JP', 'TW', 'HK', 'SG', 'KR', 'AE', 'SA', 'CN']) expect(tierForCountry(c)).toBe('1');
    expect(tierForCountry('IN')).toBe('2');
    for (const c of ['NP', 'BT', 'BD', 'LK', 'MN']) expect(tierForCountry(c)).toBe('3');
    for (const c of ['BR', 'MX', 'TH']) expect(tierForCountry(c)).toBe('middle');
    expect(tierForCountry(null)).toBe('middle');
    expect(normalizeCountry(' in ')).toBe('IN');
    expect(normalizeCountry('IND')).toBeNull();
    expect(normalizeCountry('XX')).toBeNull();
    expect(normalizeCountry('t1')).toBeNull();
    expect(normalizeCountry(['IN'])).toBeNull();
  });
});

describe('plan sizes', () => {
  it('in words, syllables and A4 pages; Starter Tibetan follows the weight (4 by default)', () => {
    const s = planSizes(DEFAULT_ALLOWANCE);
    expect(s.free).toMatchObject({ englishWords: 5000, tibetanSyllables: 1000, a4Pages: { english: 10, tibetan: 3 } });
    expect(s.starter).toMatchObject({ englishWords: 3_000_000, tibetanSyllables: 250_000, a4Pages: { english: 6000, tibetan: 833 } });
    expect(s.premium).toMatchObject({ englishWordsPerDay: 500_000, tibetanSyllablesPerMonth: 666_667, a4Pages: { englishPerDay: 1000, tibetanPerMonth: 2222 } });
    expect(planSizes(mergeAllowance({ tibetanWeight: 10 })).starter.tibetanSyllables).toBe(100_000);
    expect(planSizes(mergeAllowance({ free: { tibetanUnit: 'counted-words' } })).free.tibetanSyllables).toBe(333);
  });
});

describe('GET /v1/pricing', () => {
  it('is the usual app 404 while NEW_PLANS_ENABLED is off', async () => {
    mockFlag = false;
    const res = await get('?country=IN');
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Route GET /v1/pricing not found.');
    expect(mockGetAllowance).not.toHaveBeenCalled();
  });

  it('a country in the query wins and gets that tier', async () => {
    const res = await get('?country=in', { 'cf-ipcountry': 'US' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ country: 'IN', countrySource: 'query', tier: '2', currency: 'INR', taxIncluded: false, minorUnit: 100 });
    expect(res.body.data.plans.premium.monthly).toEqual({ perMonth: 34900, total: 34900 });
    expect(res.headers['cache-control']).toBe('public, max-age=300');
  });

  it('then the geo header, then the IP database, else the middle tier', async () => {
    expect((await get('', { 'cf-ipcountry': 'np' })).body.data).toMatchObject({ country: 'NP', countrySource: 'header', tier: '3' });
    expect((await get('', { 'x-country-code': 'JP' })).body.data).toMatchObject({ country: 'JP', tier: '1' });
    mockLookup.mockReturnValue({ ip_country: 'BR' });
    const ip = await get();
    expect(ip.body.data).toMatchObject({ country: 'BR', countrySource: 'ip', tier: 'middle', currency: 'USD' });
    expect(ip.headers['cache-control']).toBe('private, max-age=300');
    mockLookup.mockReturnValue({ ip_country: null });
    expect((await get()).body.data).toMatchObject({ country: null, countrySource: 'none', tier: 'middle' });
    // A CDN's "unknown country" falls through to the next source.
    expect((await get('', { 'cf-ipcountry': 'XX' })).body.data).toMatchObject({ country: null, countrySource: 'none' });
  });

  it('refuses a country that is not two letters', async () => {
    const res = await get('?country=INDIA');
    expect(res.status).toBe(400);
  });

  it('sends no user data: the same answer for the same country', async () => {
    const a = await get('?country=US');
    const b = await get('?country=US', { Authorization: 'Bearer x' });
    expect(a.body).toEqual(b.body);
    expect(JSON.stringify(a.body)).not.toMatch(/10\.0\.0\./);
  });

  it('is rate-limited per IP', async () => {
    const ip = { 'X-Forwarded-For': '10.9.9.9' };
    const a = app();
    for (let i = 0; i < PRICING_RATE_LIMIT_MAX; i++) {
      expect((await request(a).get('/v1/pricing?country=US').set(ip)).status).toBe(200);
    }
    expect((await request(a).get('/v1/pricing?country=US').set(ip)).status).toBe(429);
  });
});
