// Tests for .github/scripts/ios-profile.mjs: the App Store provisioning profile check that runs before
// the iOS archive. Fixture profiles are written here (no real profile, no Mac needed).
// Run: node --test .github/scripts/tests/ios-profile.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePlist, checkProfile, main } from '../ios-profile.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const TEAM = 'ABCDE12345';
const NOW = new Date('2026-12-10T00:00:00Z');
const APP_ENT = parsePlist(fs.readFileSync(path.join(ROOT, 'iOS/App/YiglyChecker.entitlements'), 'utf8'));
const KB_ENT = parsePlist(fs.readFileSync(path.join(ROOT, 'iOS/Keyboard/YiglyKeyboard.entitlements'), 'utf8'));

// What `security cms -D` prints for an App Store profile, trimmed to the keys the check reads.
function profileXml({ name = 'Yigly App Store', bundle = 'com.kharagedition.yiglychecker', team = TEAM, expires = '2027-06-01T00:00:00Z',
  groups = ['group.com.kharagedition.yiglychecker'], keychain = [`${TEAM}.*`], extra = '' } = {}) {
  const arr = (xs) => `<array>${xs.map((x) => `<string>${x}</string>`).join('')}</array>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>AppIDName</key><string>Yigly &amp; co</string>
  <key>CreationDate</key><date>2026-12-01T00:00:00Z</date>
  <key>DeveloperCertificates</key><array><data>
    MIIFoo==
  </data></array>
  <key>Entitlements</key>
  <dict>
    <key>application-identifier</key><string>${team}.${bundle}</string>
    ${groups ? `<key>com.apple.security.application-groups</key>${arr(groups)}` : ''}
    ${keychain ? `<key>keychain-access-groups</key>${arr(keychain)}` : ''}
    <key>get-task-allow</key><false/>
    <key>com.apple.developer.team-identifier</key><string>${team}</string>
  </dict>
  <key>ExpirationDate</key><date>${expires}</date>
  <key>Name</key><string>${name}</string>
  <key>TeamIdentifier</key><array><string>${team}</string></array>
  <key>TimeToLive</key><integer>365</integer>
  <key>UUID</key><string>12345678-90ab-cdef-1234-567890abcdef</string>
  <key>Version</key><integer>1</integer>
  ${extra}
</dict>
</plist>`;
}
const check = (xml, wanted = APP_ENT, bundleId = 'com.kharagedition.yiglychecker') => checkProfile(parsePlist(xml), wanted, { bundleId, team: TEAM, now: NOW });

test('the plist reader handles dict, array, string, integer, true/false, date, data and entities', () => {
  const p = parsePlist(profileXml());
  assert.equal(p.AppIDName, 'Yigly & co');
  assert.equal(p.TimeToLive, 365);
  assert.equal(p.Entitlements['get-task-allow'], false);
  assert.equal(p.ExpirationDate.toISOString(), '2027-06-01T00:00:00.000Z');
  assert.deepEqual(p.DeveloperCertificates, ['MIIFoo==']);
  assert.throws(() => parsePlist('<html></html>'), /not a plist/);
});

test('the committed entitlements ask for the App Group and the shared keychain group (both targets)', () => {
  for (const e of [APP_ENT, KB_ENT]) {
    assert.deepEqual(e['com.apple.security.application-groups'], ['group.com.kharagedition.yiglychecker']);
    assert.deepEqual(e['keychain-access-groups'], ['$(AppIdentifierPrefix)com.kharagedition.yiglychecker.shared']);
  }
});

test('a good App Store profile passes (a TEAM.* keychain wildcard grants the shared group)', () => {
  const r = check(profileXml());
  assert.deepEqual(r.problems, []);
  assert.equal(r.name, 'Yigly App Store');
  assert.equal(r.uuid, '12345678-90ab-cdef-1234-567890abcdef');
});

test('an explicit keychain group passes too; the keyboard profile passes for the keyboard', () => {
  assert.deepEqual(check(profileXml({ keychain: [`${TEAM}.com.kharagedition.yiglychecker.shared`] })).problems, []);
  assert.deepEqual(check(profileXml({ bundle: 'com.kharagedition.yiglychecker.keyboard' }), KB_ENT, 'com.kharagedition.yiglychecker.keyboard').problems, []);
});

test('a profile without the App Group fails (the template this came from skipped com.apple.security.* keys)', () => {
  const r = check(profileXml({ groups: null }));
  assert.match(r.problems.join('\n'), /lacks the entitlement com\.apple\.security\.application-groups/);
  const r2 = check(profileXml({ groups: ['group.other'] }));
  assert.match(r2.problems.join('\n'), /does not grant com\.apple\.security\.application-groups = group\.com\.kharagedition\.yiglychecker/);
});

test('a profile without keychain sharing fails', () => {
  assert.match(check(profileXml({ keychain: null })).problems.join('\n'), /lacks the entitlement keychain-access-groups/);
  assert.match(check(profileXml({ keychain: ['OTHERTEAM1.*'] })).problems.join('\n'), /does not grant keychain-access-groups = ABCDE12345\.com\.kharagedition\.yiglychecker\.shared/);
});

test('swapped profiles (the keyboard\'s used for the app) fail', () => {
  const r = check(profileXml({ bundle: 'com.kharagedition.yiglychecker.keyboard' }));
  assert.match(r.problems.join('\n'), /is for ABCDE12345\.com\.kharagedition\.yiglychecker\.keyboard, not ABCDE12345\.com\.kharagedition\.yiglychecker \(are the app and keyboard profiles swapped\?\)/);
});

test('an expired profile fails; one about to expire warns', () => {
  assert.match(check(profileXml({ expires: '2026-12-01T00:00:00Z' })).problems.join('\n'), /expired on 2026-12-01/);
  const soon = check(profileXml({ expires: '2026-12-20T00:00:00Z' }));
  assert.deepEqual(soon.problems, []);
  assert.match(soon.warnings.join('\n'), /expires on 2026-12-20/);
});

test('a development or ad hoc profile (devices listed) fails', () => {
  const r = check(profileXml({ extra: '<key>ProvisionedDevices</key><array><string>00008030-001</string></array>' }));
  assert.match(r.problems.join('\n'), /is not an App Store profile/);
});

test('another team\'s profile fails', () => {
  const r = check(profileXml({ team: 'ZZZZZ99999' }));
  assert.match(r.problems.join('\n'), /belongs to team ZZZZZ99999, not ABCDE12345/);
});

test('main writes the profile name and UUID for the archive step, and refuses a name with a newline', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ios-profile-'));
  const out = path.join(dir, 'out');
  const prof = path.join(dir, 'p.plist');
  fs.writeFileSync(prof, profileXml());
  const args = ['--profile', prof, '--entitlements', path.join(ROOT, 'iOS/App/YiglyChecker.entitlements'), '--bundle-id', 'com.kharagedition.yiglychecker', '--team', TEAM, '--output', 'app'];
  main(args, { GITHUB_OUTPUT: out }, () => {});
  assert.equal(fs.readFileSync(out, 'utf8'), 'app_name=Yigly App Store\napp_uuid=12345678-90ab-cdef-1234-567890abcdef\n');
  fs.writeFileSync(prof, profileXml({ name: 'Evil\nx_name=y' }));
  const logs = [];
  assert.throws(() => main(args, { GITHUB_OUTPUT: out }, (m) => logs.push(m)), /not usable/);
  assert.match(logs.join('\n'), /unexpected characters/);
  assert.throws(() => main([...args.slice(0, -4), '--team', 'bad', '--output', 'app'], {}, () => {}), /team ID/);
  fs.rmSync(dir, { recursive: true, force: true });
});

// Security review 2026-12-10: values from the profile reach workflow commands and the checks.
test('a line break in the profile name never starts a second workflow command, even in a warning', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ios-profile-'));
  const prof = path.join(dir, 'p.plist');
  const args = ['--profile', prof, '--entitlements', path.join(ROOT, 'iOS/App/YiglyChecker.entitlements'), '--bundle-id', 'com.kharagedition.yiglychecker', '--team', TEAM, '--output', 'app'];
  // Expires in 5 days: the warning is logged before the name is refused.
  const soon = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 19) + 'Z';
  fs.writeFileSync(prof, profileXml({ name: 'x\n::set-output name=app_name::evil', expires: soon }));
  const logs = [];
  assert.throws(() => main(args, {}, (m) => logs.push(m)), /not usable/);
  assert.ok(logs.length > 0);
  for (const line of logs) assert.doesNotMatch(line, /[\r\n]/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a "__proto__" key cannot lend the profile an entitlement it lacks', () => {
  const xml = profileXml({ groups: null, extra: '' }).replace('<key>get-task-allow</key>',
    '<key>__proto__</key><dict><key>com.apple.security.application-groups</key><array><string>group.com.kharagedition.yiglychecker</string></array></dict><key>get-task-allow</key>');
  const r = check(xml);
  assert.ok(r.problems.some((p) => /lacks the entitlement com\.apple\.security\.application-groups/.test(p)), r.problems.join('; '));
});

test('a TeamIdentifier written as a string is not a substring match for the team', () => {
  const xml = profileXml().replace(`<key>TeamIdentifier</key><array><string>${TEAM}</string></array>`, `<key>TeamIdentifier</key><string>X${TEAM}Y</string>`);
  assert.ok(check(xml).problems.some((p) => /belongs to team/.test(p)));
});

test('a tag padded with thousands of spaces is read quickly', () => {
  const t = Date.now();
  assert.throws(() => parsePlist(`<plist><a${' '.repeat(40000)}`));
  assert.ok(Date.now() - t < 500, `took ${Date.now() - t} ms`);
});
