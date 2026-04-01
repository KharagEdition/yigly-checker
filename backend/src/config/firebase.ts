import * as admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';
import { env } from './env';

function initFirebase(): admin.app.App {
  if (admin.apps.length > 0) {
    return admin.app();
  }

  // Option A: local dev — load from service account JSON file (only if file exists)
  if (env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    const absolutePath = path.resolve(process.cwd(), env.FIREBASE_SERVICE_ACCOUNT_PATH);
    if (fs.existsSync(absolutePath)) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const serviceAccount = require(absolutePath) as admin.ServiceAccount;
      return admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    }
  }

  // Option B: production — use individual env vars
  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return admin.initializeApp({
      credential: admin.credential.cert({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
    });
  }

  throw new Error(
    'Firebase configuration missing. Set FIREBASE_SERVICE_ACCOUNT_PATH or ' +
      'FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY.',
  );
}

const firebaseApp = initFirebase();

export const firestoreDb = admin.firestore(firebaseApp);
export const firebaseAuth = admin.auth(firebaseApp);
export const firebaseMessaging = admin.messaging(firebaseApp);
export default firebaseApp;
