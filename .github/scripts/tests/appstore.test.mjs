// Tests for .github/scripts/appstore.mjs. A fake App Store Connect answers every request (fetch is
// injected); nothing talks to Apple. Run: node --test .github/scripts/tests/appstore.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  createClient, findApp, nextBuild, waitForBuild, distribute, pickBuild, submit, makeToken, formatErrors,
  credentialsFromEnv, main, DEFAULT_WHATS_NEW, ASC_API,
} from '../appstore.mjs';

const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const P8 = privateKey.export({ type: 'pkcs8', format: 'pem' });
const CREDS = { keyId: 'ABCDE12345', issuerId: '11111111-2222-3333-4444-555555555555', p8: P8 };
const APP = { type: 'apps', id: 'app1', attributes: { bundleId: 'com.example.app', name: 'Example' } };

// A fake App Store Connect: routes are [METHOD, RegExp on path+query, handler(match, body, url)].
// Every request is recorded; an unknown request fails the test.
function fakeAsc(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: u.pathname, query: decodeURIComponent(u.search), body, auth: init.headers.authorization });
    for (const [m, re, handler] of routes) {
      const match = m === method && re.exec(u.pathname + decodeURIComponent(u.search));
      if (match) {
        const r = await handler(match, body, u);
        const status = (r && r.status) || 200;
        const json = r && r.status ? r.json : r;
        return new Response(status === 204 || json === undefined ? null : JSON.stringify(json), { status });
      }
    }
    throw new Error(`unexpected request ${method} ${u.pathname}${u.search}`);
  };
  return { fetch, calls };
}
const appRoute = ['GET', /^\/v1\/apps\?filter\[bundleId\]=com\.example\.app/, () => ({ data: [APP] })];
const build = (id, version, extra = {}) => ({
  type: 'builds', id, attributes: { version, processingState: 'VALID', expired: false, uploadedDate: `2026-12-0${Math.min(9, Number(version) || 1)}`, ...extra },
  relationships: { preReleaseVersion: { data: { type: 'preReleaseVersions', id: `pre${version}` } } },
});
const pre = (version, short) => ({ type: 'preReleaseVersions', id: `pre${version}`, attributes: { version: short } });
const noSleep = async () => {};
const quiet = () => {};

test('the token is an ES256 JWT Apple can verify: kid, issuer, audience, at most 20 minutes', () => {
  const t = makeToken(CREDS, 1000);
  const [h, p, s] = t.split('.');
  const header = JSON.parse(Buffer.from(h, 'base64url'));
  const payload = JSON.parse(Buffer.from(p, 'base64url'));
  assert.deepEqual(header, { alg: 'ES256', kid: 'ABCDE12345', typ: 'JWT' });
  assert.deepEqual(payload, { iss: CREDS.issuerId, iat: 1000, exp: 1600, aud: 'appstoreconnect-v1' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
});

test('credentials: missing or malformed values are refused before any request', () => {
  assert.throws(() => credentialsFromEnv({}), /ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 not set/);
  assert.throws(() => credentialsFromEnv({ ASC_KEY_ID: 'abc', ASC_ISSUER_ID: CREDS.issuerId, ASC_KEY_P8: P8 }), /key ID/);
  assert.throws(() => credentialsFromEnv({ ASC_KEY_ID: 'ABCDE12345', ASC_ISSUER_ID: CREDS.issuerId, ASC_KEY_P8: 'nope' }), /\.p8/);
  assert.equal(credentialsFromEnv({ ASC_KEY_ID: 'ABCDE12345', ASC_ISSUER_ID: CREDS.issuerId, ASC_KEY_P8: P8 }).keyId, 'ABCDE12345');
});

test('the token is only ever sent to App Store Connect', async () => {
  const { fetch } = fakeAsc([]);
  const api = createClient(CREDS, { fetch });
  await assert.rejects(api.call('GET', 'https://evil.example/v1/apps'), /refusing to send/);
});

test('next build = the highest build number + 1, compared as numbers across every page', async () => {
  const { fetch, calls } = fakeAsc([
    ['GET', /^\/v1\/builds\?filter\[app\]=app1&fields\[builds\]=version&limit=200$/, () => ({
      data: [build('a', '9'), build('b', '2')], links: { next: `${ASC_API}/v1/builds?filter[app]=app1&cursor=2` },
    })],
    ['GET', /cursor=2/, () => ({ data: [build('c', '10'), build('d', 'not-a-number'), build('e', '1')] })],
  ]);
  const r = await nextBuild(createClient(CREDS, { fetch }), 'app1');
  assert.deepEqual(r, { build: 11, version: '1.11', highest: 10 });
  assert.equal(calls.length, 2);
});

test('next build on an app with no builds is 1', async () => {
  const { fetch } = fakeAsc([['GET', /^\/v1\/builds/, () => ({ data: [] })]]);
  assert.deepEqual(await nextBuild(createClient(CREDS, { fetch }), 'app1'), { build: 1, version: '1.1', highest: 0 });
});

test('the app is found by bundle ID; an app the key cannot see fails clearly', async () => {
  const { fetch } = fakeAsc([['GET', /^\/v1\/apps/, () => ({ data: [] })]]);
  await assert.rejects(findApp(createClient(CREDS, { fetch }), 'com.example.app'), /No App Store Connect app with bundle ID com\.example\.app/);
});

test('waiting for processing: PROCESSING → VALID returns the build', async () => {
  let n = 0;
  const { fetch } = fakeAsc([['GET', /^\/v1\/builds\?filter\[app\]=app1&filter\[version\]=7/, () => {
    n += 1;
    return { data: n < 3 ? (n === 1 ? [] : [build('b7', '7', { processingState: 'PROCESSING' })]) : [build('b7', '7')] };
  }]]);
  const b = await waitForBuild(createClient(CREDS, { fetch }), 'app1', '7', { timeoutMs: 60000, sleep: noSleep, log: quiet });
  assert.equal(b.id, 'b7');
  assert.equal(n, 3);
});

test('waiting until listed stops as soon as the build appears, even while processing', async () => {
  const { fetch } = fakeAsc([['GET', /filter\[version\]=7/, () => ({ data: [build('b7', '7', { processingState: 'PROCESSING' })] })]]);
  const b = await waitForBuild(createClient(CREDS, { fetch }), 'app1', '7', { until: 'listed', timeoutMs: 60000, sleep: noSleep, log: quiet });
  assert.equal(b.attributes.processingState, 'PROCESSING');
});

test('a build Apple marks INVALID fails the wait with a clear message', async () => {
  const { fetch } = fakeAsc([['GET', /filter\[version\]=7/, () => ({ data: [build('b7', '7', { processingState: 'INVALID' })] })]]);
  await assert.rejects(waitForBuild(createClient(CREDS, { fetch }), 'app1', '7', { timeoutMs: 60000, sleep: noSleep, log: quiet }), /Build 7 is INVALID/);
});

test('a build that never finishes processing times out', async () => {
  let t = 0;
  const { fetch } = fakeAsc([['GET', /filter\[version\]=7/, () => ({ data: [build('b7', '7', { processingState: 'PROCESSING' })] })]]);
  await assert.rejects(
    waitForBuild(createClient(CREDS, { fetch }), 'app1', '7', { timeoutMs: 60000, sleep: async () => { t += 30000; }, now: () => t, log: quiet }),
    /still PROCESSING after 1 minutes/,
  );
});

const groupsRoute = (groups) => ['GET', /^\/v1\/apps\/app1\/betaGroups/, () => ({ data: groups })];
const group = (id, name, internal, all) => ({ type: 'betaGroups', id, attributes: { name, isInternalGroup: internal, hasAccessToAllBuilds: all } });

test('TestFlight: a group with automatic distribution gets the build without a request', async () => {
  const { fetch, calls } = fakeAsc([groupsRoute([group('g1', 'Internal Test', true, true)])]);
  const r = await distribute(createClient(CREDS, { fetch }), 'app1', build('b7', '7'), 'Internal Test', { log: quiet });
  assert.equal(r.how, 'automatic');
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
});

test('TestFlight: otherwise the build is added to the group', async () => {
  const { fetch, calls } = fakeAsc([
    groupsRoute([group('g0', 'External', false, false), group('g1', 'Internal Test', true, false)]),
    ['POST', /^\/v1\/betaGroups\/g1\/relationships\/builds$/, () => ({ status: 204 })],
  ]);
  const r = await distribute(createClient(CREDS, { fetch }), 'app1', build('b7', '7'), 'Internal Test', { log: quiet });
  assert.equal(r.how, 'added');
  assert.deepEqual(calls.at(-1).body, { data: [{ type: 'builds', id: 'b7' }] });
});

test('TestFlight: a group that does not exist fails and lists the groups there are', async () => {
  const { fetch } = fakeAsc([groupsRoute([group('g0', 'Friends', false, false)])]);
  await assert.rejects(distribute(createClient(CREDS, { fetch }), 'app1', build('b7', '7'), 'Internal Test', { log: quiet }), /No TestFlight group named "Internal Test" \(groups: "Friends"\)/);
});

test('submit picks the newest VALID unexpired build by number, not by upload date or text order', async () => {
  const { fetch } = fakeAsc([['GET', /^\/v1\/builds\?filter\[app\]=app1&filter\[processingState\]=VALID&filter\[expired\]=false/, () => ({
    data: [build('b9', '9', { uploadedDate: '2026-12-09' }), build('b10', '10', { uploadedDate: '2026-12-01' })],
    included: [pre('9', '1.9'), pre('10', '1.10')],
  })]]);
  const r = await pickBuild(createClient(CREDS, { fetch }), 'app1', '');
  assert.equal(r.build.id, 'b10');
  assert.equal(r.version, '1.10');
});

test('submit with a chosen build: an expired or unprocessed one is refused with its state', async () => {
  const { fetch } = fakeAsc([['GET', /filter\[version\]=5/, () => ({ data: [build('b5', '5', { expired: true })] })]]);
  await assert.rejects(pickBuild(createClient(CREDS, { fetch }), 'app1', '5'), /Build 5 cannot be submitted: it is VALID, expired/);
  await assert.rejects(pickBuild(createClient(CREDS, { fetch }), 'app1', '5; rm'), /must be a build number/);
});

// A full fake for submit: one build 1.3, and the versions / submissions given.
function submitFake({ versions, subs = [], items = [], locs = [], submitStatus = 200, submitErrors } = {}) {
  return fakeAsc([
    ['GET', /^\/v1\/builds\?filter\[app\]=app1&filter\[processingState\]=VALID/, () => ({ data: [build('b3', '3')], included: [pre('3', '1.3')] })],
    ['GET', /^\/v1\/reviewSubmissions\?filter\[app\]=app1/, () => ({ data: subs })],
    ['GET', /^\/v1\/apps\/app1\/appStoreVersions/, () => ({ data: versions })],
    ['PATCH', /^\/v1\/appStoreVersions\/v1$/, () => ({ data: { id: 'v1' } })],
    ['POST', /^\/v1\/appStoreVersions$/, () => ({ status: 201, json: { data: { type: 'appStoreVersions', id: 'vNew', attributes: {} } } })],
    ['PATCH', /^\/v1\/appStoreVersions\/(v1|vNew)\/relationships\/build$/, () => ({ status: 204 })],
    ['GET', /^\/v1\/appStoreVersions\/(v1|vNew)\/appStoreVersionLocalizations/, () => ({ data: locs })],
    ['PATCH', /^\/v1\/appStoreVersionLocalizations\//, () => ({ data: {} })],
    ['POST', /^\/v1\/reviewSubmissions$/, () => ({ status: 201, json: { data: { type: 'reviewSubmissions', id: 's1', attributes: { state: 'READY_FOR_REVIEW' } } } })],
    ['GET', /^\/v1\/reviewSubmissions\/(s1|s0)\/items/, () => ({ data: items })],
    ['POST', /^\/v1\/reviewSubmissionItems$/, () => ({ status: 201, json: { data: { id: 'i1' } } })],
    ['PATCH', /^\/v1\/reviewSubmissions\/(s1|s0)$/, () => (submitStatus === 200 ? { data: {} } : { status: submitStatus, json: { errors: submitErrors } })],
  ]);
}
const version = (id, versionString, state, releaseType = 'MANUAL') => ({ type: 'appStoreVersions', id, attributes: { versionString, appVersionState: state, releaseType } });

test('first submit: the version in Prepare for Submission takes the build\'s version, releases after approval, and goes to review', async () => {
  const { fetch, calls } = submitFake({ versions: [version('v1', '1.0', 'PREPARE_FOR_SUBMISSION')] });
  const r = await submit(createClient(CREDS, { fetch }), 'app1', { log: quiet });
  assert.deepEqual(r, { build: '3', version: '1.3', versionId: 'v1' });
  const sent = calls.filter((c) => c.method !== 'GET').map((c) => [c.method, c.path, c.body]);
  assert.deepEqual(sent, [
    ['PATCH', '/v1/appStoreVersions/v1', { data: { type: 'appStoreVersions', id: 'v1', attributes: { versionString: '1.3', releaseType: 'AFTER_APPROVAL' } } }],
    ['PATCH', '/v1/appStoreVersions/v1/relationships/build', { data: { type: 'builds', id: 'b3' } }],
    ['POST', '/v1/reviewSubmissions', { data: { type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: { data: { type: 'apps', id: 'app1' } } } } }],
    ['POST', '/v1/reviewSubmissionItems', { data: { type: 'reviewSubmissionItems', relationships: { reviewSubmission: { data: { type: 'reviewSubmissions', id: 's1' } }, appStoreVersion: { data: { type: 'appStoreVersions', id: 'v1' } } } } }],
    ['PATCH', '/v1/reviewSubmissions/s1', { data: { type: 'reviewSubmissions', id: 's1', attributes: { submitted: true } } }],
  ]);
  assert.ok(!calls.some((c) => c.path.includes('Localizations')), 'a first version has no What\'s New');
});

test('an update: a new App Store version is created after the live one, and empty What\'s New gets the default', async () => {
  const { fetch, calls } = submitFake({
    versions: [version('v0', '1.2', 'READY_FOR_DISTRIBUTION')],
    locs: [
      { type: 'appStoreVersionLocalizations', id: 'l-en', attributes: { locale: 'en-US', whatsNew: '' } },
      { type: 'appStoreVersionLocalizations', id: 'l-bo', attributes: { locale: 'bo', whatsNew: 'Typed by hand' } },
    ],
  });
  await submit(createClient(CREDS, { fetch }), 'app1', { log: quiet });
  const created = calls.find((c) => c.method === 'POST' && c.path === '/v1/appStoreVersions');
  assert.deepEqual(created.body.data.attributes, { platform: 'IOS', versionString: '1.3', releaseType: 'AFTER_APPROVAL' });
  const wn = calls.filter((c) => c.path.startsWith('/v1/appStoreVersionLocalizations/'));
  assert.deepEqual(wn.map((c) => [c.path, c.body.data.attributes.whatsNew]), [['/v1/appStoreVersionLocalizations/l-en', DEFAULT_WHATS_NEW]]);
});

test('an update with text from the Release run sets it in every language', async () => {
  const { fetch, calls } = submitFake({
    versions: [version('v0', '1.2', 'READY_FOR_SALE')],
    locs: [
      { type: 'appStoreVersionLocalizations', id: 'l-en', attributes: { locale: 'en-US', whatsNew: '' } },
      { type: 'appStoreVersionLocalizations', id: 'l-bo', attributes: { locale: 'bo', whatsNew: 'old' } },
    ],
  });
  await submit(createClient(CREDS, { fetch }), 'app1', { whatsNew: 'New Tibetan keyboard', log: quiet });
  const wn = calls.filter((c) => c.path.startsWith('/v1/appStoreVersionLocalizations/')).map((c) => c.body.data.attributes.whatsNew);
  assert.deepEqual(wn, ['New Tibetan keyboard', 'New Tibetan keyboard']);
});

test('a submission Apple is already reviewing stops submit before anything changes', async () => {
  const { fetch, calls } = submitFake({
    versions: [version('v1', '1.0', 'PREPARE_FOR_SUBMISSION')],
    subs: [{ type: 'reviewSubmissions', id: 's0', attributes: { state: 'WAITING_FOR_REVIEW' } }],
  });
  await assert.rejects(submit(createClient(CREDS, { fetch }), 'app1', { log: quiet }), /already WAITING_FOR_REVIEW/);
  assert.equal(calls.filter((c) => c.method !== 'GET').length, 0);
});

test('a version waiting for release (or in review) stops submit before anything changes', async () => {
  for (const state of ['PENDING_DEVELOPER_RELEASE', 'IN_REVIEW', 'WAITING_FOR_REVIEW']) {
    const { fetch, calls } = submitFake({ versions: [version('v1', '1.2', state)] });
    await assert.rejects(submit(createClient(CREDS, { fetch }), 'app1', { log: quiet }), new RegExp(`1\\.2 is ${state}`));
    assert.equal(calls.filter((c) => c.method !== 'GET').length, 0);
  }
});

test('an open draft submission (a previous run that failed) is reused, and its item not added twice', async () => {
  const { fetch, calls } = submitFake({
    versions: [version('v1', '1.3', 'PREPARE_FOR_SUBMISSION', 'AFTER_APPROVAL')],
    subs: [{ type: 'reviewSubmissions', id: 's0', attributes: { state: 'READY_FOR_REVIEW' } }],
    items: [{ type: 'reviewSubmissionItems', id: 'i0', relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: 'v1' } } } }],
  });
  await submit(createClient(CREDS, { fetch }), 'app1', { log: quiet });
  const sent = calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.path}`);
  assert.deepEqual(sent, ['PATCH /v1/appStoreVersions/v1/relationships/build', 'PATCH /v1/reviewSubmissions/s0']);
});

test('a refused submission shows Apple\'s reasons, the associated errors, and the first-submission hint', async () => {
  const { fetch } = submitFake({
    versions: [version('v1', '1.0', 'PREPARE_FOR_SUBMISSION')],
    submitStatus: 409,
    submitErrors: [{
      status: '409', code: 'STATE_ERROR.ENTITY_STATE_INVALID', detail: 'The item is not ready for review.',
      meta: { associatedErrors: { '/v1/appScreenshots/': [{ code: 'ENTITY_ERROR.ATTRIBUTE.REQUIRED', detail: 'You must upload a screenshot.' }] } },
    }],
  });
  await assert.rejects(submit(createClient(CREDS, { fetch }), 'app1', { log: quiet }), (e) => {
    assert.match(e.message, /refused the submission/);
    assert.match(e.message, /STATE_ERROR\.ENTITY_STATE_INVALID: The item is not ready for review\./);
    assert.match(e.message, /- ENTITY_ERROR\.ATTRIBUTE\.REQUIRED: You must upload a screenshot\./);
    assert.match(e.message, /first App Store submission/);
    return true;
  });
});

test('formatErrors flattens Apple\'s error list', () => {
  assert.equal(formatErrors([{ code: 'A', detail: 'x' }, { status: '500', title: 'y' }]), 'A: x\n500: y');
});

test('main: next-build writes build and version for the workflow, and only plain values', async () => {
  const { fetch } = fakeAsc([appRoute, ['GET', /^\/v1\/builds/, () => ({ data: [build('b2', '2')] })]]);
  const env = { ASC_KEY_ID: 'ABCDE12345', ASC_ISSUER_ID: CREDS.issuerId, ASC_KEY_P8: P8, IOS_BUNDLE_ID: 'com.example.app' };
  const r = await main(['next-build'], env, { fetch, log: quiet });
  assert.deepEqual(r, { build: 3, version: '1.3', highest: 2 });
  await assert.rejects(main(['nope'], env, { fetch, log: quiet }), /usage/);
  await assert.rejects(main(['distribute', '--build', '1;x'], env, { fetch, log: quiet }), /--build must be a build number/);
});

// Security and bug review 2026-12-10.
test('a read that hits a 5xx, a 429 or a dropped connection is tried again; a write never is', async () => {
  let n = 0;
  const flaky = fakeAsc([
    ['GET', /^\/v1\/builds/, () => { n += 1; return n === 1 ? { status: 503, json: { errors: [] } } : n === 2 ? { status: 429, json: { errors: [] } } : { data: [build('a', '4')] }; }],
  ]);
  const slept = [];
  const r = await nextBuild(createClient(CREDS, { fetch: flaky.fetch, sleep: async (ms) => { slept.push(ms); } }), 'app1');
  assert.equal(r.build, 5);
  assert.deepEqual(slept, [5000, 20000]);

  let dropped = 0;
  const dropping = async (url, init) => { dropped += 1; if (dropped === 1) throw new TypeError('fetch failed'); return flaky.fetch(url, init); };
  assert.equal((await nextBuild(createClient(CREDS, { fetch: dropping, sleep: noSleep }), 'app1')).build, 5);

  const down = fakeAsc([['GET', /^\/v1\/builds/, () => ({ status: 502, json: { errors: [] } })]]);
  await assert.rejects(nextBuild(createClient(CREDS, { fetch: down.fetch, sleep: noSleep }), 'app1'), /HTTP 502/);
  assert.equal(down.calls.length, 3);

  const post = fakeAsc([
    groupsRoute([group('g1', 'Internal Test', true, false)]),
    ['POST', /relationships\/builds$/, () => ({ status: 503, json: { errors: [] } })],
  ]);
  await assert.rejects(distribute(createClient(CREDS, { fetch: post.fetch, sleep: noSleep }), 'app1', build('b7', '7'), 'Internal Test', { log: quiet }), /HTTP 503/);
  assert.equal(post.calls.filter((c) => c.method === 'POST').length, 1);
});

test('TestFlight: an external group is refused (it needs Beta App Review), nothing is added', async () => {
  const { fetch, calls } = fakeAsc([groupsRoute([group('g0', 'Friends', false, false)])]);
  await assert.rejects(distribute(createClient(CREDS, { fetch }), 'app1', build('b7', '7'), 'Friends', { log: quiet }), /external group; only internal groups/);
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
});

test('a hostile ios_build is quoted in the error, so it cannot add a line to the log', async () => {
  const { fetch } = fakeAsc([]);
  await assert.rejects(pickBuild(createClient(CREDS, { fetch }), 'app1', '5\n::add-mask::x'), (e) => !/\n/.test(e.message) && /must be a build number/.test(e.message));
});
