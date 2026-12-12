// Tests for .github/scripts/webstore.mjs. A fake Google (token endpoint + Chrome Web Store API v2)
// answers every request (fetch is injected); nothing talks to Google.
// Run: node --test .github/scripts/tests/webstore.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  serviceAccountFromEnv, itemFromEnv, signedAssertion, accessToken, createClient, nextVersion, storeVersions,
  plan, upload, publish, main, SCOPE,
} from '../webstore.mjs';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEY_JSON = JSON.stringify({
  type: 'service_account', client_email: 'release@example.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth2.googleapis.com/token',
});
const ITEM = 'abcdefghijklmnopabcdefghijklmnop';
const ENV = { CWS_SERVICE_ACCOUNT_JSON: KEY_JSON, CWS_PUBLISHER_ID: 'pub-123', CWS_ITEM_ID: ITEM };
const quiet = () => {};
const noSleep = async () => {};

function fakeGoogle(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || 'GET';
    calls.push({ method, url: u.href, headers: init.headers || {}, body: init.body });
    for (const [m, re, handler] of routes) {
      if (m === method && re.test(u.href)) {
        const r = await handler(init);
        return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? r), { status: r.status || 200 });
      }
    }
    throw new Error(`unexpected request ${method} ${u.href}`);
  };
  return { fetch, calls };
}
const tokenRoute = ['POST', /^https:\/\/oauth2\.googleapis\.com\/token$/, () => ({ access_token: 'tok' })];
const statusRoute = (body) => ['GET', /:fetchStatus$/, () => ({ body })];
const channel = (v) => ({ distributionChannels: [{ deployPercentage: 100, crxVersion: v }] });
const api = (fetch) => createClient({ token: 'tok', publisher: 'pub-123', item: ITEM }, { fetch });

test('the token request is an RS256 JWT for the Chrome Web Store scope, signed by the service account', () => {
  const sa = serviceAccountFromEnv(ENV);
  const [h, p, s] = signedAssertion(sa, 1000).split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'RS256', typ: 'JWT' });
  assert.deepEqual(JSON.parse(Buffer.from(p, 'base64url')), {
    iss: 'release@example.iam.gserviceaccount.com', scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: 1000, exp: 1600,
  });
  assert.ok(crypto.createVerify('RSA-SHA256').update(`${h}.${p}`).verify(publicKey, Buffer.from(s, 'base64url')));
  assert.equal(SCOPE, 'https://www.googleapis.com/auth/chromewebstore');
});

test('a key file that is not a service-account key, or points its token elsewhere, is refused', () => {
  assert.throws(() => serviceAccountFromEnv({}), /CWS_SERVICE_ACCOUNT_JSON not set/);
  assert.throws(() => serviceAccountFromEnv({ CWS_SERVICE_ACCOUNT_JSON: 'not json' }), /not JSON/);
  assert.throws(() => serviceAccountFromEnv({ CWS_SERVICE_ACCOUNT_JSON: '{"client_email":"x"}' }), /not a service-account key file/);
  const evil = JSON.stringify({ ...JSON.parse(KEY_JSON), token_uri: 'https://evil.example/token' });
  assert.throws(() => serviceAccountFromEnv({ CWS_SERVICE_ACCOUNT_JSON: evil }), /unexpected token_uri.*evil\.example/);
});

test('publisher and item IDs must have their shape (they end up in URLs)', () => {
  assert.throws(() => itemFromEnv({ CWS_PUBLISHER_ID: 'pub', CWS_ITEM_ID: 'short' }), /CWS_ITEM_ID/);
  assert.throws(() => itemFromEnv({ CWS_PUBLISHER_ID: '../x', CWS_ITEM_ID: ITEM }), /CWS_PUBLISHER_ID/);
  assert.deepEqual(itemFromEnv(ENV), { publisher: 'pub-123', item: ITEM });
});

test('a refused token request shows Google\'s reason', async () => {
  const { fetch } = fakeGoogle([['POST', /token$/, () => ({ status: 400, body: { error: 'invalid_grant', error_description: 'Invalid JWT Signature.' } })]]);
  await assert.rejects(accessToken(serviceAccountFromEnv(ENV), { fetch }), /HTTP 400 Invalid JWT Signature\./);
});

test('next version: 1 + the highest 1.<n> on the store or in our tags', () => {
  assert.equal(nextVersion([], []), '1.1.0');
  assert.equal(nextVersion(['0.1.0'], []), '1.1.0', 'the first hand upload (0.x) sits below 1.x');
  assert.equal(nextVersion(['1.4.0'], ['extension/v1.6.0', 'extension/v1.2.0', '']), '1.7.0', 'a draft is only known from our tag');
  assert.equal(nextVersion(['1.9.0'], ['extension/v1.6.0']), '1.10.0');
  assert.equal(nextVersion(['1.10'], ['extension/v1.9.0']), '1.11.0', 'compared as numbers, a two-part version counts');
  assert.equal(nextVersion(['garbage'], ['extension/vX']), '1.1.0');
  assert.throws(() => nextVersion(['2.0.0'], []), /above 1\.x/);
});

test('store versions come from the published and the submitted revision', () => {
  assert.deepEqual(storeVersions({ publishedItemRevisionStatus: channel('1.2.0'), submittedItemRevisionStatus: channel('1.3.0') }), ['1.2.0', '1.3.0']);
  assert.deepEqual(storeVersions({}), []);
});

test('plan: nothing pending → the next version, no skip', async () => {
  const { fetch } = fakeGoogle([statusRoute({ publishedItemRevisionStatus: { state: 'PUBLISHED', ...channel('1.3.0') } })]);
  assert.deepEqual(await plan(api(fetch), { tags: ['extension/v1.4.0'], event: 'push', log: quiet }), { version: '1.5.0', skip: false, state: 'PUBLISHED' });
});

test('plan: a review still pending skips an automatic upload with a warning', async () => {
  const logs = [];
  for (const state of ['PENDING_REVIEW', 'STAGED']) {
    const { fetch } = fakeGoogle([statusRoute({ submittedItemRevisionStatus: { state, ...channel('1.3.0') } })]);
    const r = await plan(api(fetch), { tags: [], event: 'push', log: (m) => logs.push(m) });
    assert.equal(r.skip, true);
  }
  assert.match(logs.join('\n'), /::warning title=Extension upload skipped::A Web Store submission is still PENDING_REVIEW \(version 1\.3\.0\)/);
});

test('plan: a review still pending fails a manual run with a clear message', async () => {
  const { fetch } = fakeGoogle([statusRoute({ submittedItemRevisionStatus: { state: 'PENDING_REVIEW', ...channel('1.3.0') } })]);
  await assert.rejects(plan(api(fetch), { tags: [], event: 'workflow_dispatch', log: quiet }), /still PENDING_REVIEW.*refuses a new upload/);
});

test('plan: a rejected or cancelled submission does not block a new upload', async () => {
  for (const state of ['REJECTED', 'CANCELLED']) {
    const { fetch } = fakeGoogle([statusRoute({ submittedItemRevisionStatus: { state, ...channel('1.3.0') } })]);
    assert.equal((await plan(api(fetch), { tags: [], event: 'push', log: quiet })).skip, false);
  }
});

test('plan: a taken-down item stops the release', async () => {
  const { fetch } = fakeGoogle([statusRoute({ takenDown: true })]);
  await assert.rejects(plan(api(fetch), { tags: [], event: 'push', log: quiet }), /taken down/);
});

test('upload: the zip goes to the v2 upload URI as the request body; SUCCEEDED with the expected version is done', async () => {
  const { fetch, calls } = fakeGoogle([['POST', /\/upload\/v2\/publishers\/pub-123\/items\/[a-p]{32}:upload$/, () => ({ uploadState: 'SUCCEEDED', crxVersion: '1.5.0' })]]);
  const r = await upload(api(fetch), Buffer.from('zipbytes'), '1.5.0', { log: quiet });
  assert.equal(r.state, 'SUCCEEDED');
  assert.equal(calls[0].headers.authorization, 'Bearer tok');
  assert.equal(Buffer.from(calls[0].body).toString(), 'zipbytes');
});

test('upload: a version the store read differently fails', async () => {
  const { fetch } = fakeGoogle([['POST', /:upload$/, () => ({ uploadState: 'SUCCEEDED', crxVersion: '0.1.0' })]]);
  await assert.rejects(upload(api(fetch), Buffer.from('z'), '1.5.0', { log: quiet }), /read version 0\.1\.0 from the zip, expected 1\.5\.0/);
});

test('upload: IN_PROGRESS (either spelling) is polled through fetchStatus until it succeeds', async () => {
  for (const first of ['IN_PROGRESS', 'UPLOAD_IN_PROGRESS']) {
    let polls = 0;
    const { fetch } = fakeGoogle([
      ['POST', /:upload$/, () => ({ uploadState: first })],
      ['GET', /:fetchStatus$/, () => { polls += 1; return { lastAsyncUploadState: polls < 2 ? 'IN_PROGRESS' : 'SUCCEEDED' }; }],
    ]);
    assert.equal((await upload(api(fetch), Buffer.from('z'), '1.5.0', { sleep: noSleep, log: quiet })).state, 'SUCCEEDED');
    assert.equal(polls, 2);
  }
});

test('upload: FAILED, or an HTTP error, shows what Google said', async () => {
  let r = fakeGoogle([['POST', /:upload$/, () => ({ uploadState: 'FAILED', itemError: [{ error_detail: 'Manifest version must be higher' }] })]]);
  await assert.rejects(upload(api(r.fetch), Buffer.from('z'), '1.5.0', { log: quiet }), /refused the upload \(FAILED\).*Manifest version must be higher/);
  r = fakeGoogle([['POST', /:upload$/, () => ({ status: 403, body: { error: { code: 403, message: 'The caller does not have permission' } } })]]);
  await assert.rejects(upload(api(r.fetch), Buffer.from('z'), '1.5.0', { log: quiet }), /HTTP 403\n.*The caller does not have permission.*dashboard → Account/s);
});

test('upload: a stuck upload times out', async () => {
  let t = 0;
  const { fetch } = fakeGoogle([['POST', /:upload$/, () => ({ uploadState: 'IN_PROGRESS' })], ['GET', /:fetchStatus$/, () => ({ lastAsyncUploadState: 'IN_PROGRESS' })]]);
  await assert.rejects(upload(api(fetch), Buffer.from('z'), '1.5.0', { sleep: async () => { t += 10000; }, now: () => t, timeoutMs: 60000, log: quiet }), /still IN_PROGRESS after 1 minutes/);
});

test('publish: DEFAULT_PUBLISH (published automatically once approved); warnings are passed on', async () => {
  const { fetch, calls } = fakeGoogle([['POST', /:publish$/, () => ({ state: 'PENDING_REVIEW', warningInfo: { warnings: [{ reason: 'R', description: 'D' }] } })]]);
  assert.deepEqual(await publish(api(fetch)), { state: 'PENDING_REVIEW', warnings: ['R: D'] });
  assert.deepEqual(JSON.parse(calls[0].body), { publishType: 'DEFAULT_PUBLISH' });
});

test('publish: a refusal shows Google\'s reason and the listing/privacy hint', async () => {
  const { fetch } = fakeGoogle([['POST', /:publish$/, () => ({ status: 400, body: { error: { code: 400, message: 'Item is missing a privacy policy.' } } })]]);
  await assert.rejects(publish(api(fetch)), /Item is missing a privacy policy\.[\s\S]*Store listing and Privacy tabs/);
});

test('main: plan writes version and skip for the workflow', async () => {
  const { fetch, calls } = fakeGoogle([tokenRoute, statusRoute({ publishedItemRevisionStatus: { state: 'PUBLISHED', ...channel('1.1.0') } })]);
  const r = await main(['plan'], { ...ENV, EVENT: 'push', TAGS: 'extension/v1.2.0\nextension/v1.1.0' }, { fetch, log: quiet });
  assert.deepEqual(r, { version: '1.3.0', skip: false, state: 'PUBLISHED' });
  assert.equal(calls[1].headers.authorization, 'Bearer tok');
  await assert.rejects(main(['upload', '--zip', '/nonexistent', '--version', '1.3.0'], ENV, { fetch, log: quiet }), /--zip must name the store zip/);
  await assert.rejects(main(['upload', '--zip', '/x', '--version', '1.3.0;x'], ENV, { fetch, log: quiet }), /--version must be 1\.<n>\.0/);
});

// Bug review 2026-12-10: one hiccup while reading the status must not fail a release; an upload is never repeated.
test('a status read that hits a 5xx is tried again; an upload that hits one is not', async () => {
  let n = 0;
  const g = fakeGoogle([
    ['GET', /:fetchStatus$/, () => { n += 1; return n === 1 ? { status: 500, body: 'oops' } : { body: { itemId: ITEM } }; }],
    ['POST', /:upload$/, () => ({ status: 503, body: 'busy' })],
  ]);
  const slept = [];
  const client = createClient({ token: 'tok', publisher: 'pub-123', item: ITEM }, { fetch: g.fetch, sleep: async (ms) => { slept.push(ms); } });
  assert.equal((await client.status()).itemId, ITEM);
  assert.deepEqual(slept, [5000]);
  await assert.rejects(client.upload(Buffer.from('zip')), /HTTP 503/);
  assert.equal(g.calls.filter((c) => c.method === 'POST').length, 1);
});
