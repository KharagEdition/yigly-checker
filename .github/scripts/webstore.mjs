#!/usr/bin/env node
// Chrome Web Store API v2 client for the extension release (.github/workflows/_extension.yml). No
// dependencies: Node's own fetch and crypto. Tests: .github/scripts/tests/webstore.test.mjs (fetch is
// mocked, nothing calls Google).
//
//   node webstore.mjs plan                    reads the item's status and picks the version:
//                                             1.<n>.0, n = 1 + the highest of the store's published and
//                                             submitted version and our extension/v* tags (TAGS).
//                                             A review still pending (or approved and staged): on a push
//                                             the upload is skipped with a warning (skip=true); on a
//                                             manual run it fails. → version=…, skip=…
//   node webstore.mjs upload --zip F --version V
//                                             uploads the zip as the item's new draft and waits until the
//                                             store has processed it; checks the store read version V
//   node webstore.mjs publish                 submits the draft for review; it is published automatically
//                                             once approved (publishType DEFAULT_PUBLISH)
//
// Env: CWS_SERVICE_ACCOUNT_JSON (the service-account key file's text), CWS_PUBLISHER_ID, CWS_ITEM_ID,
//      EVENT (push | workflow_dispatch), TAGS (plan: newline-separated tag names, extension/v1.<n>.0).
// Google's error text is printed as it came; the key and the token never are.

import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const CWS_API = 'https://chromewebstore.googleapis.com';
export const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
export const SETUP_HINT =
  'The first submission is refused until the Web Store dashboard\'s Store listing and Privacy tabs are complete ' +
  '(and the publisher account has 2-step verification). See docs/engineering/STORE-RELEASE-SETUP.md.';
const PENDING = new Set(['PENDING_REVIEW', 'STAGED']);
const IN_PROGRESS = new Set(['IN_PROGRESS', 'UPLOAD_IN_PROGRESS']);   // the docs use both names

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function serviceAccountFromEnv(env = process.env) {
  if (!env.CWS_SERVICE_ACCOUNT_JSON) throw new Error('CWS_SERVICE_ACCOUNT_JSON not set');
  let key;
  try { key = JSON.parse(env.CWS_SERVICE_ACCOUNT_JSON); } catch { throw new Error('CWS_SERVICE_ACCOUNT_JSON is not JSON (it must be the service account\'s key file)'); }
  if (!key.client_email || !key.private_key) throw new Error('CWS_SERVICE_ACCOUNT_JSON is not a service-account key file (no client_email or private_key)');
  const tokenUri = key.token_uri || GOOGLE_TOKEN;
  if (tokenUri !== GOOGLE_TOKEN) throw new Error(`unexpected token_uri in the key file: ${new URL(tokenUri).origin}`);
  return { email: key.client_email, privateKey: key.private_key, tokenUri };
}

export function itemFromEnv(env = process.env) {
  const publisher = env.CWS_PUBLISHER_ID || '';
  const item = env.CWS_ITEM_ID || '';
  if (!/^[A-Za-z0-9-]{1,64}$/.test(publisher)) throw new Error('CWS_PUBLISHER_ID is not set or not an ID');
  if (!/^[a-p]{32}$/.test(item)) throw new Error('CWS_ITEM_ID is not set or not an extension ID (32 letters a-p)');
  return { publisher, item };
}

// RS256 JWT bearer grant (service account → access token).
export function signedAssertion(sa, nowSeconds = Math.floor(Date.now() / 1000)) {
  const unsigned = `${b64url({ alg: 'RS256', typ: 'JWT' })}.${b64url({ iss: sa.email, scope: SCOPE, aud: sa.tokenUri, iat: nowSeconds, exp: nowSeconds + 600 })}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.privateKey).toString('base64url');
  return `${unsigned}.${sig}`;
}

export async function accessToken(sa, { fetch = globalThis.fetch } = {}) {
  const res = await fetch(sa.tokenUri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedAssertion(sa) }),
  });
  const text = await res.text();
  let body = {};
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok || !body.access_token) {
    throw new Error(`Google refused the service account's token request: HTTP ${res.status} ${(body.error_description || body.error || text).toString().slice(0, 300)}`);
  }
  return body.access_token;
}

// A read (GET) that fails on the way (no answer within the timeout, a dropped connection, HTTP 429 or
// 5xx) is tried again, twice, so one hiccup while waiting for an upload does not fail the release. An
// upload or a submit is never repeated.
export const READ_RETRY_DELAYS_MS = [5000, 20000];
const REQUEST_TIMEOUT_MS = 120000;
const transient = (e) => e && (e.name === 'TypeError' || e.name === 'TimeoutError' || e.name === 'AbortError');

export function createClient({ token, publisher, item }, { fetch = globalThis.fetch, sleep = realSleep } = {}) {
  const name = `publishers/${publisher}/items/${item}`;
  async function call(method, url, body, headers = {}) {
    let res;
    for (let attempt = 0; ; attempt += 1) {
      const retry = method === 'GET' && attempt < READ_RETRY_DELAYS_MS.length;
      try {
        res = await fetch(url, {
          method, headers: { authorization: `Bearer ${token}`, ...headers }, body, redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (e) {
        if (retry && transient(e)) { await sleep(READ_RETRY_DELAYS_MS[attempt]); continue; }
        throw e;
      }
      if (retry && (res.status === 429 || res.status >= 500)) { await sleep(READ_RETRY_DELAYS_MS[attempt]); continue; }
      break;
    }
    const text = await res.text();
    if (!res.ok) {
      let hint = '';
      if (res.status === 401 || res.status === 403) {
        hint = '\nCheck that the Chrome Web Store API is enabled in the service account\'s Google Cloud project and that the service account\'s email is added in the Web Store dashboard → Account.';
      }
      const err = new Error(`Chrome Web Store ${url.split(':').pop()}: HTTP ${res.status}\n${text.slice(0, 2000)}${hint}`);
      err.status = res.status;
      throw err;
    }
    return text ? JSON.parse(text) : {};
  }
  return {
    status: () => call('GET', `${CWS_API}/v2/${name}:fetchStatus`),
    upload: (zip) => call('POST', `${CWS_API}/upload/v2/${name}:upload`, zip, { 'content-type': 'application/zip' }),
    publish: () => call('POST', `${CWS_API}/v2/${name}:publish`, JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }), { 'content-type': 'application/json' }),
  };
}

// "1.5.0" → { major: 1, minor: 5 }; anything that is not a Chrome version → null.
function parse(v) {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(String(v || ''));
  return m ? { major: Number(m[1]), minor: Number(m[2]), text: m[0] } : null;
}

export function storeVersions(status) {
  return ['publishedItemRevisionStatus', 'submittedItemRevisionStatus']
    .flatMap((k) => ((status[k] && status[k].distributionChannels) || []).map((c) => c.crxVersion))
    .filter(Boolean);
}

// n = 1 + the highest 1.<n> on the store or in our tags. 0.x versions (the first hand upload) sit below
// every 1.x; a 2.x anywhere means someone changed the numbering by hand, which this does not guess at.
export function nextVersion(store, tags) {
  const fromTags = tags.map((t) => String(t).trim().replace(/^extension\/v/, '')).filter(Boolean);
  let top = 0;
  for (const raw of [...store, ...fromTags]) {
    const v = parse(raw);
    if (!v) continue;
    if (v.major > 1) throw new Error(`Version ${v.text} is above 1.x; this workflow numbers 1.<n>.0 and will not guess past it. Change the numbering on purpose.`);
    if (v.major === 1) top = Math.max(top, v.minor);
  }
  return `1.${top + 1}.0`;
}

export async function plan(api, { tags = [], event, log = console.error }) {
  const status = await api.status();
  const published = status.publishedItemRevisionStatus || {};
  const submitted = status.submittedItemRevisionStatus || {};
  log(`published: ${published.state || 'none'} ${storeVersions({ publishedItemRevisionStatus: published }).join(',')}; submitted: ${submitted.state || 'none'} ${storeVersions({ submittedItemRevisionStatus: submitted }).join(',')}`);
  if (status.takenDown) throw new Error('The item is taken down for a policy violation: see the Web Store dashboard before releasing again.');
  if (status.warned) log('::warning title=Chrome Web Store::The item has a policy warning: see the Web Store dashboard.');
  const version = nextVersion(storeVersions(status), tags);
  if (PENDING.has(submitted.state)) {
    const what = `A Web Store submission is still ${submitted.state} (version ${storeVersions({ submittedItemRevisionStatus: submitted }).join(', ') || '?'})`;
    if (event === 'push') {
      log(`::warning title=Extension upload skipped::${what}, so the store would refuse an upload. Nothing was uploaded or tagged; the next push to main tries again.`);
      return { version, skip: true, state: submitted.state };
    }
    throw new Error(`${what}. The store refuses a new upload until Google finishes it (or you cancel it in the dashboard).`);
  }
  return { version, skip: false, state: submitted.state || published.state || 'NONE' };
}

export async function upload(api, zip, expected, { sleep = realSleep, now = Date.now, timeoutMs = 10 * 60000, log = console.error } = {}) {
  const res = await api.upload(zip);
  let state = res.uploadState;
  if (state === 'SUCCEEDED') {
    if (res.crxVersion && res.crxVersion !== expected) throw new Error(`The store read version ${res.crxVersion} from the zip, expected ${expected}`);
    return { state, crxVersion: res.crxVersion };
  }
  const deadline = now() + timeoutMs;
  while (IN_PROGRESS.has(state) || state === 'NOT_FOUND') {
    if (now() >= deadline) throw new Error(`The upload is still ${state} after ${Math.round(timeoutMs / 60000)} minutes`);
    log(`upload ${state}, checking again in 10s`);
    await sleep(10000);
    state = (await api.status()).lastAsyncUploadState;
  }
  if (state !== 'SUCCEEDED') throw new Error(`The Web Store refused the upload (${state || 'no state'}): ${JSON.stringify(res).slice(0, 1000)}`);
  return { state };
}

export async function publish(api) {
  try {
    const res = await api.publish();
    const warnings = ((res.warningInfo && res.warningInfo.warnings) || []).map((w) => `${w.reason}: ${w.description}`);
    return { state: res.state, warnings };
  } catch (e) {
    throw new Error(`${e.message}\n\n${SETUP_HINT}`);
  }
}

// ---------- command line ----------

function arg(argv, name) {
  const i = argv.indexOf(`--${name}`);
  return i > -1 ? argv[i + 1] : undefined;
}

function output(values) {
  for (const [k, v] of Object.entries(values)) {
    if (!/^[A-Za-z0-9._-]*$/.test(String(v))) throw new Error(`refusing to write output ${k}: unexpected characters`);
    console.log(`${k}=${v}`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
  }
}

export async function main(argv = process.argv.slice(2), env = process.env, deps = {}) {
  // Workflow commands (::warning::) go to stdout, where the runner reads them; the rest is the log.
  const { fetch = globalThis.fetch, log = (m) => (String(m).startsWith('::') ? console.log(m) : console.error(m)) } = deps;
  const sa = serviceAccountFromEnv(env);
  const { publisher, item } = itemFromEnv(env);
  const api = createClient({ token: await accessToken(sa, { fetch }), publisher, item }, { fetch, sleep: deps.sleep });
  switch (argv[0]) {
    case 'plan': {
      const r = await plan(api, { tags: String(env.TAGS || '').split('\n'), event: env.EVENT, log });
      output({ version: r.version, skip: r.skip, state: r.state });
      return r;
    }
    case 'upload': {
      const file = arg(argv, 'zip');
      const version = arg(argv, 'version') || '';
      if (!/^1\.\d+\.0$/.test(version)) throw new Error('--version must be 1.<n>.0');
      if (!file || !fs.existsSync(file)) throw new Error('--zip must name the store zip');
      const r = await upload(api, fs.readFileSync(file), version, { log, sleep: deps.sleep, now: deps.now });
      log(`uploaded ${version} as the item's draft (${r.state})`);
      return r;
    }
    case 'publish': {
      const r = await publish(api);
      for (const w of r.warnings) log(`::warning title=Chrome Web Store::${w}`);
      output({ state: r.state || 'UNKNOWN' });
      return r;
    }
    default:
      throw new Error('usage: webstore.mjs plan | upload --zip FILE --version 1.<n>.0 | publish');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.log(`::error title=Chrome Web Store::${e.message.split('\n')[0].replace(/%/g, '%25').replace(/\r/g, '%0D')}`);
    console.error(e.message);
    process.exit(1);
  });
}
