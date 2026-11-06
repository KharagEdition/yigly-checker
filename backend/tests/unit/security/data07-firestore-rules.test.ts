// Security audit 2026-11-04 — DATA-7 regression: the Firestore rules live in the repo and deny every
// client read and write. This is a static check that runs in the backend gate; the behaviour is
// tested on the emulator by firebase/test/rules.test.mjs (cd firebase && npm test).

import fs from 'fs';
import path from 'path';

const RULES = path.resolve(__dirname, '../../../../firebase/firestore.rules');
const FIREBASE_JSON = path.resolve(__dirname, '../../../../firebase/firebase.json');

/** The rules with comments removed, whitespace collapsed. */
function code(): string {
  return fs
    .readFileSync(RULES, 'utf8')
    .replace(/\/\/.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('DATA-7: firestore.rules', () => {
  it('exists and is the file firebase.json deploys', () => {
    expect(fs.existsSync(RULES)).toBe(true);
    expect(JSON.parse(fs.readFileSync(FIREBASE_JSON, 'utf8')).firestore.rules).toBe('firestore.rules');
  });

  it('is exactly one deny-all match', () => {
    expect(code()).toBe(
      "rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { match /{document=**} { allow read, write: if false; } } }",
    );
  });

  it('allows nothing anywhere', () => {
    expect(code()).not.toMatch(/if\s+(?!false;)/);
  });
});
