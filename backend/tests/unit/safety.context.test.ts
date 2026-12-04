/**
 * Request context for the safety layer: IP → location / network with the real maxmind reader on a
 * tiny fixture database, the data-centre flag, User-Agent families, keyed hashes, the X-Client-*
 * headers and the consent snapshot (under-18 and research rules).
 */
jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {} }));

import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import request from 'supertest';
import { Reader, type CityResponse, type AsnResponse } from 'maxmind';
import { buildMmdb } from '../helpers/mmdb-writer';
import { geo, normalizeIp, ASN_FILE } from '../../src/safety/geo';
import { isDatacenterAsn } from '../../src/safety/datacenter-asns';
import { userAgentFamily } from '../../src/safety/user-agent';
import { safetyHash, _resetSafetyHashKeyForTests } from '../../src/safety/hash';
import { requestContext, eventContextFields, validTimeZone } from '../../src/safety/request-context';
import { snapshotFromProfile } from '../../src/safety/user-snapshot';
import { defaultConsent } from '../../src/domain/profile';
import { env } from '../../src/config/env';

const CITY = buildMmdb('DBIP-City-Lite', [
  [
    '81.2.69.0/24',
    { country: { iso_code: 'GB', names: { en: 'United Kingdom' } }, subdivisions: [{ names: { en: 'England' } }], city: { names: { en: 'London' } } },
  ],
  ['49.36.0.0/16', { country: { iso_code: 'IN', names: { en: 'India' } }, subdivisions: [{ names: { en: 'Delhi' } }], city: { names: { en: 'New Delhi' } } }],
]);
const ASN = buildMmdb('DBIP-ASN-Lite', [
  ['81.2.69.0/24', { autonomous_system_number: 20712, autonomous_system_organization: 'Andrews & Arnold' }],
  ['3.0.0.0/8', { autonomous_system_number: 16509, autonomous_system_organization: 'Amazon.com, Inc.' }],
]);

function loadFixture(): void {
  geo._setForTests({ location: new Reader<CityResponse>(CITY), asn: new Reader<AsnResponse>(ASN) });
}

afterAll(() => geo._setForTests(null));

describe('geo lookup (DB-IP format, fixture database)', () => {
  beforeEach(loadFixture);

  it('finds country, region, city and network', () => {
    expect(geo.lookup('81.2.69.142')).toEqual({
      ip_country: 'GB',
      ip_region: 'England',
      ip_city: 'London',
      asn: 20712,
      asn_org: 'Andrews & Arnold',
      is_datacenter: false,
    });
  });

  it('flags hosting networks as data centre', () => {
    expect(geo.lookup('3.4.5.6')).toMatchObject({ asn: 16509, is_datacenter: true, ip_country: null });
  });

  it('reads IPv4-mapped IPv6 addresses as IPv4', () => {
    expect(normalizeIp('::ffff:49.36.1.2')).toBe('49.36.1.2');
    expect(geo.lookup('::ffff:49.36.1.2')).toMatchObject({ ip_country: 'IN', ip_city: 'New Delhi' });
  });

  it('answers nulls for unknown, invalid and IPv6-on-IPv4 addresses without throwing', () => {
    for (const ip of ['10.0.0.1', 'not-an-ip', '2001:db8::1', '', undefined, null]) {
      expect(geo.lookup(ip)).toMatchObject({ ip_country: null, asn: null, is_datacenter: null });
    }
  });

  it('answers nulls when no database is loaded', () => {
    geo._setForTests(null);
    expect(geo.lookup('81.2.69.142')).toMatchObject({ ip_country: null, ip_city: null, asn: null });
  });

  it('loads the files from a folder, and tolerates a missing folder', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'geoip-'));
    fs.writeFileSync(path.join(dir, 'dbip-city-lite.mmdb'), CITY);
    fs.writeFileSync(path.join(dir, ASN_FILE), ASN);
    geo._setForTests(null);
    await geo.load(dir, 'city');
    expect(geo.lookup('81.2.69.1')).toMatchObject({ ip_city: 'London', asn: 20712 });

    geo._setForTests(null);
    await geo.load(path.join(dir, 'nope'), 'city');
    expect(geo.lookup('81.2.69.1').ip_country).toBeNull();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('GEOIP_LOCATION=country loads only the Country file; off loads nothing', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'geoip-'));
    const COUNTRY = buildMmdb('DBIP-Country-Lite', [['81.2.69.0/24', { country: { iso_code: 'GB' } }]]);
    fs.writeFileSync(path.join(dir, 'dbip-city-lite.mmdb'), CITY);
    fs.writeFileSync(path.join(dir, 'dbip-country-lite.mmdb'), COUNTRY);
    fs.writeFileSync(path.join(dir, ASN_FILE), ASN);

    geo._setForTests(null);
    await geo.load(dir, 'country');
    expect(geo.lookup('81.2.69.1')).toMatchObject({ ip_country: 'GB', ip_city: null, asn: 20712 });

    geo._setForTests(null);
    await geo.load(dir, 'off');
    expect(geo.lookup('81.2.69.1')).toMatchObject({ ip_country: null, asn: null });
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('data-centre list', () => {
  it('knows the big clouds and not home ISPs', () => {
    expect(isDatacenterAsn(16509)).toBe(true); // AWS
    expect(isDatacenterAsn(15169)).toBe(true); // Google
    expect(isDatacenterAsn(24940)).toBe(true); // Hetzner
    expect(isDatacenterAsn(55836)).toBe(false); // Reliance Jio (mobile)
    expect(isDatacenterAsn(null)).toBe(false);
  });
});

describe('user agent family', () => {
  it.each([
    ['Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'chrome'],
    ['Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0', 'edge'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1', 'safari'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', 'firefox'],
    ['okhttp/4.12.0', 'android_app'],
    ['YiglyChecker/3 CFNetwork/1568 Darwin/24.0.0', 'ios_app'],
    ['curl/8.5.0', 'curl'],
    ['python-requests/2.32.3', 'python'],
    ['Mozilla/5.0 HeadlessChrome/120.0', 'headless_browser'],
    ['Googlebot/2.1 (+http://www.google.com/bot.html)', 'bot'],
    ['something else', 'other'],
  ])('%s → %s', (ua, family) => expect(userAgentFamily(ua)).toBe(family));

  it('is null without a User-Agent', () => expect(userAgentFamily(undefined)).toBeNull());
});

describe('keyed hashes', () => {
  afterEach(() => {
    (env as { SAFETY_HASH_KEY?: string }).SAFETY_HASH_KEY = undefined;
    _resetSafetyHashKeyForTests();
  });

  it('are stable, separate per kind, and never the value itself', () => {
    const a = safetyHash('text', 'hello');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(safetyHash('text', 'hello')).toBe(a);
    expect(safetyHash('ip', 'hello')).not.toBe(a);
    expect(safetyHash('text', 'hello!')).not.toBe(a);
  });

  it('depend on SAFETY_HASH_KEY when it is set', () => {
    const derived = safetyHash('ip', '1.2.3.4');
    (env as { SAFETY_HASH_KEY?: string }).SAFETY_HASH_KEY = 'k'.repeat(16) + 'x'.repeat(16);
    _resetSafetyHashKeyForTests();
    expect(safetyHash('ip', '1.2.3.4')).not.toBe(derived);
  });
});

describe('request context', () => {
  function appReturning(fn: (req: express.Request) => unknown) {
    const a = express();
    a.set('trust proxy', 1);
    a.get('/x', (req, res) => {
      res.json(fn(req));
    });
    return a;
  }

  beforeEach(loadFixture);

  it('takes the client IP from X-Forwarded-For (one trusted proxy) and looks it up', async () => {
    const res = await request(appReturning((req) => requestContext(req)))
      .get('/x')
      .set('X-Forwarded-For', '81.2.69.142')
      .set('User-Agent', 'curl/8.5.0')
      .set('X-Client-Platform', 'android')
      .set('X-Client-Version', '2.3.1')
      .set('X-Client-TZ', 'Asia/Kolkata');
    expect(res.body).toMatchObject({
      ip: '81.2.69.142',
      ip_country: 'GB',
      ip_city: 'London',
      asn: 20712,
      user_agent: 'curl/8.5.0',
      user_agent_family: 'curl',
      platform: 'android',
      app_version: '2.3.1',
      client_tz: 'Asia/Kolkata',
      server_region: env.SERVER_REGION,
    });
    expect(res.body.ip_hash).toBe(safetyHash('ip', '81.2.69.142'));
  });

  it('ignores malformed client headers', async () => {
    const res = await request(appReturning((req) => requestContext(req)))
      .get('/x')
      .set('X-Client-Platform', 'server')
      .set('X-Client-Version', '1.0 <script>')
      .set('X-Client-TZ', '../../etc/passwd');
    expect(res.body).toMatchObject({ platform: null, app_version: null, client_tz: null });
  });

  it('gives analytics only the coarse fields (no IP, no network, no full User-Agent)', async () => {
    const res = await request(appReturning((req) => eventContextFields(req, 'Europe/London')))
      .get('/x')
      .set('X-Forwarded-For', '81.2.69.142')
      .set('User-Agent', 'curl/8.5.0');
    expect(res.body).toEqual({
      ip_country: 'GB',
      ip_region: 'England',
      ip_city: 'London',
      client_tz: 'Europe/London',
      server_region: env.SERVER_REGION,
      user_agent_family: 'curl',
    });
  });

  it('validates time zones', () => {
    expect(validTimeZone('America/Argentina/Buenos_Aires')).toBe('America/Argentina/Buenos_Aires');
    expect(validTimeZone('UTC')).toBe('UTC');
    expect(validTimeZone('Etc/GMT+5')).toBe('Etc/GMT+5');
    expect(validTimeZone('a b')).toBeNull();
    expect(validTimeZone(42)).toBeNull();
  });
});

describe('consent snapshot', () => {
  const consent = (research: boolean, analytics = true) => ({ analytics, research, marketing: false, consentedAt: '' });

  it('no profile: nothing allowed, age unknown', () => {
    expect(snapshotFromProfile(null)).toEqual({ analytics: false, research: false, age_group: null, under_18: null, research_ok: false });
  });

  it('adult with research consent: research_ok', () => {
    expect(snapshotFromProfile({ ageGroup: '25_34', consent: consent(true) })).toMatchObject({ research_ok: true, under_18: false, analytics: true });
  });

  it('adult without research consent: not research_ok', () => {
    expect(snapshotFromProfile({ ageGroup: '25_34', consent: consent(false) }).research_ok).toBe(false);
  });

  it('under-18 is never research_ok and never analytics, even if research was ticked', () => {
    expect(snapshotFromProfile({ ageGroup: 'under_18', consent: consent(true) })).toMatchObject({
      under_18: true,
      research_ok: false,
      analytics: false,
    });
  });

  it('a new adult profile (research on by default) is research_ok; a new under-18 or unknown-age one is not', () => {
    const now = '2026-12-03T00:00:00.000Z';
    expect(snapshotFromProfile({ ageGroup: '35_44', consent: defaultConsent('35_44', now) }).research_ok).toBe(true);
    expect(snapshotFromProfile({ ageGroup: 'under_18', consent: defaultConsent('under_18', now) }).research_ok).toBe(false);
    expect(snapshotFromProfile({ ageGroup: 'undisclosed', consent: defaultConsent('undisclosed', now) }).research_ok).toBe(false);
    expect(snapshotFromProfile({ consent: defaultConsent(undefined, now) }).research_ok).toBe(false);
    expect(snapshotFromProfile(undefined).research_ok).toBe(false);
  });

  it('undisclosed age is not research_ok (adulthood unknown) and under_18 is unknown', () => {
    expect(snapshotFromProfile({ ageGroup: 'undisclosed', consent: consent(true) })).toMatchObject({ under_18: null, research_ok: false });
  });
});
