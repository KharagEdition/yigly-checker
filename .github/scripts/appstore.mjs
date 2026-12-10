#!/usr/bin/env node
// App Store Connect client for the iOS release (.github/workflows/_ios.yml). No dependencies: Node's own
// fetch and crypto. Tests: .github/scripts/tests/appstore.test.mjs (fetch is mocked, nothing calls Apple).
//
//   node appstore.mjs next-build                     build = highest build number on App Store Connect + 1,
//                                                    version = 1.<build>  (→ build=…, version=… in $GITHUB_OUTPUT)
//   node appstore.mjs wait-visible --build N         waits until App Store Connect lists build N (any state),
//                                                    so the next run cannot number a build N again
//   node appstore.mjs distribute --build N           waits until build N is VALID (processed), then makes sure
//                                                    the TestFlight group has it (IOS_TESTFLIGHT_GROUP, default
//                                                    "Internal Test"): nothing to do when the group gets every
//                                                    build automatically, otherwise the build is added to it
//   node appstore.mjs submit [--build N]             NO rebuild: puts a TestFlight build (default: the newest
//                                                    VALID, unexpired one) on the App Store version, sets the
//                                                    version string to the build's version, releases it
//                                                    automatically once approved, and submits it for review
//
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (the text of the .p8 key; App Manager role is enough),
//      IOS_BUNDLE_ID (the app is found by its bundle ID, so no app ID is configured anywhere),
//      IOS_TESTFLIGHT_GROUP (distribute, optional), WHATS_NEW (submit, optional: "What's New" for an update).
// Nothing secret is printed: errors carry Apple's error text, never the key or a token.

import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ASC_API = 'https://api.appstoreconnect.apple.com';
export const DEFAULT_GROUP = 'Internal Test';
export const DEFAULT_WHATS_NEW = 'Bug fixes and improvements.';
export const FIRST_SUBMISSION_HINT =
  'If this is the first App Store submission, fill in the listing once by hand in App Store Connect ' +
  '(screenshots, description, keywords, support URL, age rating, App Privacy answers, price) and run submit again. ' +
  'See docs/engineering/STORE-RELEASE-SETUP.md.';

// appVersionState (falling back to the older appStoreState) of an App Store version.
const EDITABLE = new Set(['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY', 'READY_FOR_REVIEW']);
const IN_FLIGHT = new Set(['WAITING_FOR_REVIEW', 'IN_REVIEW', 'PENDING_APPLE_RELEASE', 'PENDING_DEVELOPER_RELEASE', 'ACCEPTED',
  'PROCESSING_FOR_DISTRIBUTION', 'PROCESSING_FOR_APP_STORE', 'WAITING_FOR_EXPORT_COMPLIANCE', 'PENDING_CONTRACT']);
const LIVE = new Set(['READY_FOR_SALE', 'READY_FOR_DISTRIBUTION', 'REPLACED_WITH_NEW_VERSION', 'DEVELOPER_REMOVED_FROM_SALE',
  'REMOVED_FROM_SALE', 'PREORDER_READY_FOR_SALE']);
// reviewSubmissions: one that can still take items and be submitted, and one Apple is busy with.
const SUB_REUSABLE = new Set(['READY_FOR_REVIEW', 'UNRESOLVED_ISSUES']);
const SUB_BUSY = new Set(['WAITING_FOR_REVIEW', 'IN_REVIEW', 'CANCELING', 'COMPLETING']);

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stateOf = (v) => v.attributes.appVersionState || v.attributes.appStoreState;
const buildNumber = (b) => (/^\d+$/.test(b.attributes.version || '') ? Number(b.attributes.version) : -1);

export class AscError extends Error {
  constructor(message, status, errors = []) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

// Apple's error list, one line per error, with the associated errors a refused submission carries
// (missing screenshots, privacy answers, ...).
export function formatErrors(errors = []) {
  const lines = [];
  for (const e of errors) {
    lines.push(`${e.code || e.status}: ${e.detail || e.title || ''}`.trim());
    const assoc = (e.meta && e.meta.associatedErrors) || {};
    for (const list of Object.values(assoc)) {
      for (const a of list || []) lines.push(`  - ${a.code || ''}: ${a.detail || a.title || ''}`);
    }
  }
  return lines.join('\n');
}

// ES256 token, 10 minutes (Apple allows 20). A fresh one per request, so a long poll never outlives it.
export function makeToken({ keyId, issuerId, p8 }, nowSeconds = Math.floor(Date.now() / 1000)) {
  const unsigned = `${b64url({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${b64url({ iss: issuerId, iat: nowSeconds, exp: nowSeconds + 600, aud: 'appstoreconnect-v1' })}`;
  const sig = crypto.sign('sha256', Buffer.from(unsigned), { key: p8, dsaEncoding: 'ieee-p1363' });
  return `${unsigned}.${sig.toString('base64url')}`;
}

export function credentialsFromEnv(env = process.env) {
  const missing = ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_P8'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`${missing.join(', ')} not set`);
  if (!/^[A-Z0-9]{8,12}$/.test(env.ASC_KEY_ID)) throw new Error('ASC_KEY_ID does not look like an App Store Connect key ID');
  if (!/^[0-9a-f-]{36}$/i.test(env.ASC_ISSUER_ID)) throw new Error('ASC_ISSUER_ID does not look like an issuer ID (a UUID)');
  if (!/BEGIN PRIVATE KEY/.test(env.ASC_KEY_P8)) throw new Error('ASC_KEY_P8 is not the text of a .p8 key file');
  return { keyId: env.ASC_KEY_ID, issuerId: env.ASC_ISSUER_ID, p8: env.ASC_KEY_P8 };
}

// A read (GET) that fails on the way (no answer within the timeout, a dropped connection, HTTP 429 or
// 5xx) is tried again, twice: App Store Connect has such hiccups, and one of them during a long wait
// for processing would fail a release whose upload already worked. A write is never repeated.
export const READ_RETRY_DELAYS_MS = [5000, 20000];
const REQUEST_TIMEOUT_MS = 60000;
export const transient = (e) => e && (e.name === 'TypeError' || e.name === 'TimeoutError' || e.name === 'AbortError');
const retryStatus = (status) => status === 429 || status >= 500;

export function createClient(creds, { fetch = globalThis.fetch, sleep = realSleep } = {}) {
  async function send(method, url, body) {
    for (let attempt = 0; ; attempt += 1) {
      const retry = method === 'GET' && attempt < READ_RETRY_DELAYS_MS.length;
      let res;
      try {
        res = await fetch(url, {
          method,
          headers: { authorization: `Bearer ${makeToken(creds)}`, 'content-type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
          redirect: 'error',
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (e) {
        if (retry && transient(e)) { await sleep(READ_RETRY_DELAYS_MS[attempt]); continue; }
        throw e;
      }
      if (retry && retryStatus(res.status)) { await sleep(READ_RETRY_DELAYS_MS[attempt]); continue; }
      return res;
    }
  }
  async function call(method, path, body) {
    const url = path.startsWith('http') ? path : ASC_API + path;
    if (!url.startsWith(`${ASC_API}/`)) throw new Error(`refusing to send the App Store Connect token to ${new URL(url).origin}`);
    const res = await send(method, url, body);
    const text = await res.text();
    if (!res.ok) {
      let errors = [];
      try { errors = JSON.parse(text).errors || []; } catch { /* not JSON */ }
      const detail = errors.length ? formatErrors(errors) : text.slice(0, 500);
      throw new AscError(`${method} ${url.slice(ASC_API.length).split('?')[0]}: HTTP ${res.status}\n${detail}`, res.status, errors);
    }
    return text ? JSON.parse(text) : {};
  }
  async function all(path) {
    const data = [];
    const included = [];
    for (let next = path; next; ) {
      const page = await call('GET', next);
      data.push(...(page.data || []));
      included.push(...(page.included || []));
      next = page.links && page.links.next;
    }
    return { data, included };
  }
  return { call, all };
}

export async function findApp(api, bundleId) {
  const { data } = await api.call('GET', `/v1/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&fields[apps]=bundleId,name`);
  const app = (data || []).find((a) => a.attributes.bundleId === bundleId);
  if (!app) throw new Error(`No App Store Connect app with bundle ID ${bundleId} is visible to this API key`);
  return app;
}

// The highest build number of any build of the app, any version, any state, plus one. The API sorts
// `version` as text ("10" < "9"), so every page is read and the numbers compared here.
export async function nextBuild(api, appId) {
  const { data } = await api.all(`/v1/builds?filter[app]=${appId}&fields[builds]=version&limit=200`);
  const top = Math.max(0, ...data.map(buildNumber));
  const build = top + 1;
  return { build, version: `1.${build}`, highest: top };
}

async function buildsNumbered(api, appId, number) {
  const page = await api.call('GET', `/v1/builds?filter[app]=${appId}&filter[version]=${number}` +
    '&fields[builds]=version,processingState,expired,uploadedDate,preReleaseVersion&include=preReleaseVersion&fields[preReleaseVersions]=version&limit=50');
  return page;
}

// Waits for build N: until App Store Connect lists it (until = 'listed') or until it is processed
// (until = 'valid'). FAILED or INVALID ends the wait with an error.
export async function waitForBuild(api, appId, number, { until = 'valid', timeoutMs, sleep = realSleep, now = Date.now, log = console.error, intervalMs = 30000 } = {}) {
  const deadline = now() + timeoutMs;
  for (;;) {
    const page = await buildsNumbered(api, appId, number);
    const build = (page.data || []).filter((b) => !b.attributes.expired)
      .sort((a, b) => String(b.attributes.uploadedDate).localeCompare(String(a.attributes.uploadedDate)))[0];
    const state = build ? build.attributes.processingState : 'NOT_LISTED_YET';
    if (build && until === 'listed') return build;
    if (state === 'VALID') return build;
    if (state === 'FAILED' || state === 'INVALID') {
      throw new Error(`Build ${number} is ${state} in App Store Connect: Apple refused it after the upload (see the email from App Store Connect, or TestFlight → the build)`);
    }
    if (now() >= deadline) throw new Error(`Build ${number} is still ${state} after ${Math.round(timeoutMs / 60000)} minutes`);
    log(`build ${number}: ${state}, checking again in ${intervalMs / 1000}s`);
    await sleep(intervalMs);
  }
}

// TestFlight: the group must end up with the build. A group with automatic distribution
// (an internal group with access to all builds) gets it without being asked.
export async function distribute(api, appId, build, groupName, { log = console.error } = {}) {
  const { data: groups } = await api.all(`/v1/apps/${appId}/betaGroups?fields[betaGroups]=name,isInternalGroup,hasAccessToAllBuilds&limit=200`);
  const group = groups.find((g) => g.attributes.name === groupName);
  if (!group) {
    const names = groups.map((g) => `"${g.attributes.name}"`).join(', ') || 'none';
    throw new Error(`No TestFlight group named "${groupName}" (groups: ${names}). Create it in App Store Connect → TestFlight, or set the IOS_TESTFLIGHT_GROUP variable.`);
  }
  // An external group also needs Beta App Review and What to Test before testers get a build: not done
  // here. Internal testers only.
  if (!group.attributes.isInternalGroup) {
    throw new Error(`TestFlight group "${groupName}" is an external group; only internal groups are supported. Use an internal group (IOS_TESTFLIGHT_GROUP).`);
  }
  if (group.attributes.hasAccessToAllBuilds) {
    log(`"${groupName}" gets every build automatically; nothing to add`);
    return { group: groupName, how: 'automatic' };
  }
  await api.call('POST', `/v1/betaGroups/${group.id}/relationships/builds`, { data: [{ type: 'builds', id: build.id }] });
  log(`added build ${build.attributes.version} to "${groupName}"`);
  return { group: groupName, how: 'added' };
}

// The build to submit: the one asked for, or the newest VALID, unexpired iOS build.
export async function pickBuild(api, appId, wanted) {
  const trainOf = (page) => {
    const short = new Map((page.included || []).filter((i) => i.type === 'preReleaseVersions').map((i) => [i.id, i.attributes.version]));
    return (b) => {
      const rel = b.relationships && b.relationships.preReleaseVersion && b.relationships.preReleaseVersion.data;
      return rel ? short.get(rel.id) : undefined;
    };
  };
  if (wanted) {
    if (!/^\d{1,9}$/.test(wanted)) throw new Error(`ios_build must be a build number, got ${JSON.stringify(String(wanted).slice(0, 20))}`);
    const page = await buildsNumbered(api, appId, wanted);
    const train = trainOf(page);
    const b = (page.data || []).find((x) => !x.attributes.expired && x.attributes.processingState === 'VALID');
    if (!b) {
      const seen = (page.data || []).map((x) => `${x.attributes.processingState}${x.attributes.expired ? ', expired' : ''}`).join('; ');
      throw new Error(`Build ${wanted} cannot be submitted: ${seen ? `it is ${seen}` : 'App Store Connect has no such build'}. It must be processed (VALID) and not expired.`);
    }
    return { build: b, version: train(b) };
  }
  const page = await api.all('/v1/builds?filter[app]=' + appId + '&filter[processingState]=VALID&filter[expired]=false&filter[preReleaseVersion.platform]=IOS' +
    '&fields[builds]=version,processingState,expired,uploadedDate,preReleaseVersion&include=preReleaseVersion&fields[preReleaseVersions]=version&limit=200');
  const train = trainOf(page);
  const b = page.data.filter((x) => buildNumber(x) >= 0).sort((x, y) => buildNumber(y) - buildNumber(x))[0];
  if (!b) throw new Error('No processed, unexpired TestFlight build to submit. Ship one to TestFlight first (Release → ios = testflight).');
  return { build: b, version: train(b) };
}

// Fills "What's New" on an update (a first version has none). The text given wins; otherwise only empty
// languages get the default, so text typed in App Store Connect is kept.
async function fillWhatsNew(api, versionId, text, log) {
  const { data: locs } = await api.all(`/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations?fields[appStoreVersionLocalizations]=locale,whatsNew&limit=200`);
  for (const loc of locs) {
    const current = (loc.attributes.whatsNew || '').trim();
    const value = text || (current ? '' : DEFAULT_WHATS_NEW);
    if (!value || value === current) continue;
    await api.call('PATCH', `/v1/appStoreVersionLocalizations/${loc.id}`, { data: { type: 'appStoreVersionLocalizations', id: loc.id, attributes: { whatsNew: value } } });
    log(`What's New (${loc.attributes.locale}): ${text ? 'set from the Release run' : 'empty, set to the default'}`);
  }
}

export async function submit(api, appId, { wantedBuild = '', whatsNew = '', log = console.error } = {}) {
  const { build, version } = await pickBuild(api, appId, wantedBuild);
  if (!version || !/^\d+(\.\d+){1,2}$/.test(version)) throw new Error(`Build ${build.attributes.version} has no usable version string ('${version}')`);
  log(`build ${build.attributes.version}, version ${version}`);

  // Apple is busy with a submission: fail before changing anything.
  const { data: subs } = await api.all(`/v1/reviewSubmissions?filter[app]=${appId}&filter[platform]=IOS&limit=200` +
    '&filter[state]=READY_FOR_REVIEW,WAITING_FOR_REVIEW,IN_REVIEW,UNRESOLVED_ISSUES,CANCELING,COMPLETING');
  const busy = subs.find((s) => SUB_BUSY.has(s.attributes.state));
  if (busy) throw new Error(`A review submission is already ${busy.attributes.state}. Wait for Apple, or cancel it in App Store Connect, then run submit again.`);

  const { data: versions } = await api.all(`/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS&limit=200` +
    '&fields[appStoreVersions]=versionString,appVersionState,appStoreState,releaseType,createdDate');
  const inFlight = versions.find((v) => IN_FLIGHT.has(stateOf(v)));
  if (inFlight) throw new Error(`App Store version ${inFlight.attributes.versionString} is ${stateOf(inFlight)}. Wait until it is released (or cancel it in App Store Connect), then run submit again.`);
  const isUpdate = versions.some((v) => LIVE.has(stateOf(v)));
  if (versions.some((v) => LIVE.has(stateOf(v)) && v.attributes.versionString === version)) {
    throw new Error(`Version ${version} is already on the App Store. Ship a newer build to TestFlight first.`);
  }

  let target = versions.find((v) => EDITABLE.has(stateOf(v)));
  if (target) {
    const attributes = {};
    if (target.attributes.versionString !== version) attributes.versionString = version;
    if (target.attributes.releaseType !== 'AFTER_APPROVAL') attributes.releaseType = 'AFTER_APPROVAL';
    if (Object.keys(attributes).length) {
      await api.call('PATCH', `/v1/appStoreVersions/${target.id}`, { data: { type: 'appStoreVersions', id: target.id, attributes } });
    }
    log(`App Store version ${target.attributes.versionString} (${stateOf(target)}) → ${version}`);
  } else {
    const res = await api.call('POST', '/v1/appStoreVersions', {
      data: {
        type: 'appStoreVersions',
        attributes: { platform: 'IOS', versionString: version, releaseType: 'AFTER_APPROVAL' },
        relationships: { app: { data: { type: 'apps', id: appId } } },
      },
    });
    target = res.data;
    log(`created App Store version ${version}`);
  }

  await api.call('PATCH', `/v1/appStoreVersions/${target.id}/relationships/build`, { data: { type: 'builds', id: build.id } });
  if (isUpdate) await fillWhatsNew(api, target.id, whatsNew.trim(), log);

  try {
    let sub = subs.find((s) => SUB_REUSABLE.has(s.attributes.state));
    if (!sub) {
      sub = (await api.call('POST', '/v1/reviewSubmissions', {
        data: { type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: { data: { type: 'apps', id: appId } } } },
      })).data;
    }
    const { data: items } = await api.all(`/v1/reviewSubmissions/${sub.id}/items?include=appStoreVersion&limit=200`);
    const hasVersion = items.some((i) => i.relationships && i.relationships.appStoreVersion && i.relationships.appStoreVersion.data
      && i.relationships.appStoreVersion.data.id === target.id);
    if (!hasVersion) {
      await api.call('POST', '/v1/reviewSubmissionItems', {
        data: {
          type: 'reviewSubmissionItems',
          relationships: {
            reviewSubmission: { data: { type: 'reviewSubmissions', id: sub.id } },
            appStoreVersion: { data: { type: 'appStoreVersions', id: target.id } },
          },
        },
      });
    }
    await api.call('PATCH', `/v1/reviewSubmissions/${sub.id}`, { data: { type: 'reviewSubmissions', id: sub.id, attributes: { submitted: true } } });
  } catch (e) {
    if (e instanceof AscError && (e.status === 409 || e.status === 422)) {
      throw new Error(`App Store Connect refused the submission:\n${e.message}\n\n${FIRST_SUBMISSION_HINT}`);
    }
    throw e;
  }
  return { build: build.attributes.version, version, versionId: target.id };
}

// ---------- command line ----------

function arg(argv, name) {
  const i = argv.indexOf(`--${name}`);
  return i > -1 ? argv[i + 1] : undefined;
}

// key=value lines: only a line break could start another output.
function output(values) {
  for (const [k, v] of Object.entries(values)) {
    if (/[\r\n]/.test(String(v))) throw new Error(`refusing to write output ${k}: it contains a line break`);
    console.log(`${k}=${v}`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
  }
}

function buildArg(argv) {
  const n = arg(argv, 'build');
  if (!/^\d{1,9}$/.test(n || '')) throw new Error('--build must be a build number');
  return n;
}

export async function main(argv = process.argv.slice(2), env = process.env, deps = {}) {
  const api = createClient(credentialsFromEnv(env), deps);
  const bundleId = env.IOS_BUNDLE_ID;
  if (!/^[A-Za-z0-9.-]+$/.test(bundleId || '')) throw new Error('IOS_BUNDLE_ID not set');
  const app = await findApp(api, bundleId);
  const opts = { sleep: deps.sleep, now: deps.now, log: deps.log };
  for (const k of Object.keys(opts)) if (opts[k] === undefined) delete opts[k];
  switch (argv[0]) {
    case 'next-build': {
      const r = await nextBuild(api, app.id);
      (deps.log || console.error)(`highest build on App Store Connect: ${r.highest}`);
      output({ build: r.build, version: r.version });
      return r;
    }
    case 'wait-visible':
      return waitForBuild(api, app.id, buildArg(argv), { ...opts, until: 'listed', timeoutMs: 20 * 60000 });
    case 'distribute': {
      if (/[\r\n]/.test(env.IOS_TESTFLIGHT_GROUP || '')) throw new Error('IOS_TESTFLIGHT_GROUP must be one line');
      const build = await waitForBuild(api, app.id, buildArg(argv), { ...opts, until: 'valid', timeoutMs: 90 * 60000 });
      const r = await distribute(api, app.id, build, env.IOS_TESTFLIGHT_GROUP || DEFAULT_GROUP, opts);
      output({ group: r.group, how: r.how });
      return r;
    }
    case 'submit': {
      const r = await submit(api, app.id, { wantedBuild: env.IOS_BUILD || '', whatsNew: env.WHATS_NEW || '', ...opts });
      output({ build: r.build, version: r.version });
      return r;
    }
    default:
      throw new Error('usage: appstore.mjs next-build | wait-visible --build N | distribute --build N | submit');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.log(`::error title=App Store Connect::${e.message.split('\n')[0].replace(/%/g, '%25').replace(/\r/g, '%0D')}`);
    console.error(e.message);
    process.exit(1);
  });
}
