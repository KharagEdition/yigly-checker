#!/usr/bin/env node
// Checks an App Store provisioning profile before the iOS archive (.github/workflows/_ios.yml), so a
// wrong or stale profile fails in seconds with a reason instead of deep inside xcodebuild.
//
//   node ios-profile.mjs --profile <decoded profile plist> --entitlements <target .entitlements>
//                        --bundle-id <id> --team <TEAMID> --output <prefix>
//
// The profile plist is what `security cms -D -i x.mobileprovision` prints. Checks:
//   - not expired (and a warning within 30 days of expiry)
//   - an App Store profile: no device list, not "all devices", get-task-allow not true
//   - issued to the team, for exactly this bundle ID (application-identifier = TEAM.bundle-id), so two
//     swapped secrets (app ↔ keyboard) fail here
//   - grants every entitlement the target asks for, value by value: App Groups and keychain access
//     groups included ($(AppIdentifierPrefix) = "TEAM."; the profile may grant a "TEAM.*" wildcard)
// Writes <prefix>_name and <prefix>_uuid to $GITHUB_OUTPUT (the name goes into the build settings).

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// A small XML plist reader: dict, array, string, integer, real, true, false, date, data. Enough for
// profiles and .entitlements files; anything else is an error, not a guess.
export function parsePlist(xml) {
  // Groups: 1 "/" of a closing tag, 2 tag name, 3 attributes, 4 "/" of an empty tag, 5 text.
  const tokens = [...String(xml).matchAll(/<(\/?)([a-zA-Z]+)((?:\s[^>/]*)?)(\/?)>|([^<]+)/g)];
  let i = 0;
  const skipText = () => { while (i < tokens.length && tokens[i][5] !== undefined && !tokens[i][5].trim()) i += 1; };
  const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  function text(tag) {
    let s = '';
    while (i < tokens.length && tokens[i][5] !== undefined) { s += tokens[i][5]; i += 1; }
    const close = tokens[i];
    if (!close || close[1] !== '/' || close[2] !== tag) throw new Error(`plist: <${tag}> is not closed`);
    i += 1;
    return decode(s);
  }
  function value() {
    skipText();
    const t = tokens[i];
    if (!t || t[5] !== undefined || t[1] === '/') throw new Error('plist: expected a value');
    const tag = t[2];
    i += 1;
    if (t[4]) { // <true/>, <false/>, <dict/>, <array/>, <string/>
      return { true: true, false: false, dict: {}, array: [], string: '' }[tag];
    }
    switch (tag) {
      case 'dict': {
        const out = {};
        for (;;) {
          skipText();
          const n = tokens[i];
          if (n && n[1] === '/' && n[2] === 'dict') { i += 1; return out; }
          if (!n || n[2] !== 'key' || n[1] === '/') throw new Error('plist: expected <key> in <dict>');
          i += 1;
          const key = text('key');
          // An own property even for "__proto__", which plain assignment would turn into the prototype.
          Object.defineProperty(out, key, { value: value(), enumerable: true, writable: true, configurable: true });
        }
      }
      case 'array': {
        const out = [];
        for (;;) {
          skipText();
          const n = tokens[i];
          if (n && n[1] === '/' && n[2] === 'array') { i += 1; return out; }
          out.push(value());
        }
      }
      case 'string': return text('string');
      case 'integer': return Number(text('integer'));
      case 'real': return Number(text('real'));
      case 'date': return new Date(text('date').trim());
      case 'data': return text('data').replace(/\s+/g, '');
      default: throw new Error(`plist: unsupported <${tag}>`);
    }
  }
  const start = tokens.findIndex((t) => t[2] === 'plist' && t[1] !== '/');
  if (start < 0) throw new Error('not a plist');
  i = start + 1;
  return value();
}

// "TEAM.*" grants "TEAM.anything"; otherwise the strings must be equal.
const grants = (granted, wanted) => granted === wanted || (granted.endsWith('*') && wanted.startsWith(granted.slice(0, -1)));

export function checkProfile(profile, wanted, { bundleId, team, now = new Date() }) {
  const problems = [];
  const warnings = [];
  const name = profile.Name || '?';
  const ent = profile.Entitlements || {};
  const expires = profile.ExpirationDate instanceof Date ? profile.ExpirationDate : new Date(NaN);
  if (!(expires > now)) problems.push(`expired on ${Number.isNaN(expires.getTime()) ? '?' : expires.toISOString().slice(0, 10)}`);
  else if (expires - now < 30 * 86400000) warnings.push(`expires on ${expires.toISOString().slice(0, 10)}: renew it soon`);
  if (profile.ProvisionedDevices || profile.ProvisionsAllDevices || ent['get-task-allow'] === true) {
    problems.push('is not an App Store profile (it lists devices or allows debugging): create an "App Store Connect" distribution profile');
  }
  const teams = Array.isArray(profile.TeamIdentifier) ? profile.TeamIdentifier.map(String) : [];
  if (!teams.includes(team)) problems.push(`belongs to team ${teams.join(', ') || '?'}, not ${team}`);
  const appId = `${team}.${bundleId}`;
  if (ent['application-identifier'] !== appId) problems.push(`is for ${ent['application-identifier'] || '?'}, not ${appId} (are the app and keyboard profiles swapped?)`);
  for (const [key, want] of Object.entries(wanted || {})) {
    if (!Object.hasOwn(ent, key)) { problems.push(`lacks the entitlement ${key}: enable it on the App ID, then regenerate the profile`); continue; }
    if (Array.isArray(want)) {
      const have = Array.isArray(ent[key]) ? ent[key].map(String) : [String(ent[key])];
      for (const w of want.map((v) => String(v).replace('$(AppIdentifierPrefix)', `${team}.`))) {
        if (!have.some((h) => grants(h, w))) problems.push(`does not grant ${key} = ${w} (it has ${have.join(', ') || 'none'})`);
      }
    } else if (typeof want === 'boolean' && ent[key] !== want) {
      problems.push(`has ${key} = ${ent[key]}, the target asks for ${want}`);
    }
  }
  return { name, uuid: profile.UUID || '', problems, warnings };
}

function arg(argv, name) {
  const i = argv.indexOf(`--${name}`);
  return i > -1 ? argv[i + 1] : undefined;
}

export function main(argv = process.argv.slice(2), env = process.env, log = console.log) {
  const [profileFile, entitlementsFile, bundleId, team, prefix] = ['profile', 'entitlements', 'bundle-id', 'team', 'output'].map((n) => arg(argv, n));
  if (!profileFile || !entitlementsFile || !bundleId || !team || !prefix) {
    throw new Error('usage: ios-profile.mjs --profile P --entitlements E --bundle-id ID --team TEAM --output PREFIX');
  }
  if (!/^[A-Z0-9]{10}$/.test(team)) throw new Error('the team ID must be 10 letters and digits');
  if (!/^[a-z_]+$/.test(prefix)) throw new Error('--output must be a plain name');
  const r = checkProfile(parsePlist(fs.readFileSync(profileFile, 'utf8')), parsePlist(fs.readFileSync(entitlementsFile, 'utf8')), { bundleId, team });
  // The name becomes a build setting and a step output: printable characters only, no newline.
  if (!/^[\w .()+@-]{1,100}$/.test(r.name)) r.problems.push('has a name with unexpected characters: rename it in the Apple Developer portal');
  if (!/^[0-9A-Fa-f-]{36}$/.test(r.uuid)) r.problems.push('has no UUID');
  // Values from the profile go into workflow commands: a line break would start a new command.
  const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const shown = r.name.replace(/[^\w .()+@-]/g, '?');
  for (const w of r.warnings) log(`::warning title=Provisioning profile::${esc(`Profile "${shown}" for ${bundleId} ${w}`)}`);
  if (r.problems.length) {
    for (const p of r.problems) log(`::error title=Provisioning profile::${esc(`Profile "${shown}" for ${bundleId} ${p}`)}`);
    throw new Error(`the provisioning profile for ${bundleId} is not usable`);
  }
  log(`Profile "${r.name}" (${r.uuid}) for ${bundleId}: OK`);
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `${prefix}_name=${r.name}\n${prefix}_uuid=${r.uuid}\n`);
  return r;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
