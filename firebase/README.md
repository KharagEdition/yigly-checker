# Firebase project config

`firestore.rules` denies every client read and write. The backend uses the Admin SDK, which
rules do not apply to, so the apps never talk to Firestore directly. Edit the rules here, not
in the Firebase console.

## Test (emulator, never the real project)

Needs Node 20+ and Java 21+ (firebase-tools 15). With Java 17, `npx firebase-tools@13 emulators:exec --only firestore --project demo-yigly-rules "node --test test/rules.test.mjs"` runs the same test.

```bash
cd firebase && npm ci && npm test
```

`npm test` starts the Firestore emulator under the demo project id `demo-yigly-rules`, which
cannot reach a real project, and runs `test/rules.test.mjs`. The backend's Jest suite also
checks the rules file stays deny-all (`backend/tests/unit/firestore-rules.test.ts`).

## Deploy (maintainer)

Rules are not deployed by CI yet. After the change is merged:

```bash
cd firebase && npx firebase deploy --only firestore:rules --project <firebase-project-id>
```

Check in the console (Firestore → Rules) that the published rules match this file.
