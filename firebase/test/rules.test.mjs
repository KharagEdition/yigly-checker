// Firestore rules against the emulator: no client, signed in or not, can read or write
// anything. Run with `npm test` in firebase/ (starts the emulator; needs Java 21+).
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import {
  assertFails,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-yigly-rules',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
  // Seed with rules off, as the backend (Admin SDK) would.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/u1'), { email: 'u1@example.test', role: 'user' });
    await setDoc(doc(db, 'users/u1/documents/d1'), { title: 'Mine', content: 'private text' });
    await setDoc(doc(db, 'user_profiles/u1'), { ageGroup: '25_34' });
    await setDoc(doc(db, 'feedback/f1'), { uid: 'u1', inputText: 'private text' });
  });
});

after(async () => {
  await env?.cleanup();
});

const owner = () => env.authenticatedContext('u1').firestore();
const other = () => env.authenticatedContext('u2').firestore();
const anon = () => env.unauthenticatedContext().firestore();

describe('firestore.rules', () => {
  it('denies a user their own user doc, documents and profile', async () => {
    await assertFails(getDoc(doc(owner(), 'users/u1')));
    await assertFails(getDoc(doc(owner(), 'users/u1/documents/d1')));
    await assertFails(getDocs(collection(owner(), 'users/u1/documents')));
    await assertFails(getDoc(doc(owner(), 'user_profiles/u1')));
  });

  it('denies writes that would raise a role or plant data', async () => {
    await assertFails(setDoc(doc(owner(), 'users/u1'), { role: 'admin' }));
    await assertFails(setDoc(doc(owner(), 'user_token_quotas/u1'), { tier: 'paid' }));
    await assertFails(deleteDoc(doc(owner(), 'users/u1/documents/d1')));
  });

  it('denies other users and signed-out clients everything', async () => {
    await assertFails(getDoc(doc(other(), 'users/u1')));
    await assertFails(getDocs(collection(other(), 'feedback')));
    await assertFails(getDoc(doc(anon(), 'feedback/f1')));
    await assertFails(getDocs(collection(anon(), 'users')));
    await assertFails(setDoc(doc(anon(), 'config/ai'), { budget: 0 }));
  });
});
