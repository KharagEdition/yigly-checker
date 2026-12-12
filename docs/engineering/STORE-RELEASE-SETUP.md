# Store release setup (one time)

What a maintainer does once so that the **Release** workflow can ship iOS to TestFlight and the App
Store, the browser extension to the Chrome Web Store, and the Mac app as a signed DMG. How releases then
run: [`.github/README.md`](../../.github/README.md#release) and
[`IOS-RELEASE.md`](IOS-RELEASE.md).

Until an area is set up, a push to `main` skips it with a warning that names what is missing (the run
stays green and nothing is tagged, so the next push tries again), and a manual run of that area fails
with `Secret X is not set`. Set up one area at a time if you like.

**The repository is public.** Never paste a key, password, certificate or ID into an issue, a pull
request, a commit or a chat (an AI assistant included). Every value below goes straight from a file or a
hidden prompt into GitHub with `gh`. In this document `<…>` is a placeholder for your own value.

## Every secret and variable

Settings → Secrets and variables → Actions (or `gh secret list -R KharagEdition/yigly-checker`).

| Name | Kind | Used by | What it is | Step |
|---|---|---|---|---|
| `ASC_KEY_ID` | secret | iOS, Mac | App Store Connect API key ID | A |
| `ASC_ISSUER_ID` | secret | iOS, Mac | App Store Connect issuer ID | A |
| `ASC_KEY_P8` | secret | iOS, Mac | the API key file's text (`AuthKey_<KEY_ID>.p8`) | A |
| `APPLE_TEAM_ID` | variable | iOS, Mac | the 10-character Apple Developer Team ID | A |
| `IOS_DIST_P12_BASE64` | secret | iOS | Apple Distribution certificate and its private key (.p12), base64 | B1 |
| `IOS_DIST_P12_PASSWORD` | secret | iOS | the password you gave that .p12 | B1 |
| `IOS_PROFILE_APP_BASE64` | secret | iOS | App Store provisioning profile of the app, base64 | B2 |
| `IOS_PROFILE_KEYBOARD_BASE64` | secret | iOS | App Store provisioning profile of the keyboard extension, base64 | B2 |
| `IOS_GOOGLE_REVERSED_CLIENT_ID` | secret | iOS | `REVERSED_CLIENT_ID` from `GoogleService-Info.plist` | B3 |
| `IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64` | secret | iOS | `GoogleService-Info.plist`, base64 | B3 |
| `IOS_TESTFLIGHT_GROUP` | variable (optional) | iOS | internal TestFlight group that gets each build; default `Internal Test` | B4 |
| `MAC_DEVELOPER_ID_P12_BASE64` | secret | Mac | Developer ID Application certificate and its private key (.p12), base64 | C |
| `MAC_DEVELOPER_ID_P12_PASSWORD` | secret | Mac | the password you gave that .p12 | C |
| `CWS_SERVICE_ACCOUNT_JSON` | secret | extension | the Google service account's JSON key file | D2 |
| `CWS_PUBLISHER_ID` | variable | extension | Chrome Web Store publisher ID (not secret) | D4 |
| `CWS_ITEM_ID` | variable | extension | the extension's 32-letter item ID (not secret) | D4 |

## Before you start

1. On your Mac, sign in to GitHub's CLI as a maintainer of the repository: `gh auth login`.
2. The three ways to set a value. Each reads the value from a file or a hidden prompt, so it never
   lands in your shell history:
   - from a file: `gh secret set NAME -R KharagEdition/yigly-checker < "<path to the file>"`
   - base64 of a file: `base64 -i "<path to the file>" | gh secret set NAME -R KharagEdition/yigly-checker`
   - typed: `gh secret set NAME -R KharagEdition/yigly-checker`, then paste the value at the prompt
     (it is not shown) and press Enter
   - a variable (not secret): `gh variable set NAME -R KharagEdition/yigly-checker --body "<value>"`
3. Delete every exported `.p12` and `.json` key file once its secret is set. GitHub keeps the only
   copy CI needs; you can always export or create a new one.

## A. App Store Connect API key (iOS and Mac)

One key serves iOS (build numbers, upload, TestFlight, review) and the Mac (notarization). Use a
**Team key** with the **App Manager** role, for example one named *GitHub Action*. Skip steps 1–4 if
you already have such a key and its `.p8` file.

1. [App Store Connect](https://appstoreconnect.apple.com) → **Users and Access** → **Integrations** →
   **App Store Connect API** → **Team Keys**.
2. Click **+** (Generate API Key). Name: `GitHub Action`. Access: **App Manager**. Click **Generate**.
3. Click **Download** on the new key's row. Apple lets you download it **once**: keep the file
   (`AuthKey_<KEY_ID>.p8`) somewhere private, never in the repository.
4. Note the key's **Key ID** (its row) and the **Issuer ID** (above the table).
5. Set the three secrets:
   ```sh
   gh secret set ASC_KEY_ID -R KharagEdition/yigly-checker        # paste the Key ID
   gh secret set ASC_ISSUER_ID -R KharagEdition/yigly-checker     # paste the Issuer ID
   gh secret set ASC_KEY_P8 -R KharagEdition/yigly-checker < "<path to your .p8>"
   ```
6. Your Team ID: [developer.apple.com/account](https://developer.apple.com/account) → **Membership
   details** → **Team ID**. Then:
   `gh variable set APPLE_TEAM_ID -R KharagEdition/yigly-checker --body "<TEAM_ID>"`

An App Manager key cannot use Xcode's cloud signing (that needs Admin), so CI signs with the
certificate and profiles of steps B1–B2.

## B. iOS (TestFlight and App Store)

Prerequisites, already in place if the app was ever built for TestFlight: the app record for
`com.kharagedition.yiglychecker` in App Store Connect, and the App IDs `com.kharagedition.yiglychecker`
and `com.kharagedition.yiglychecker.keyboard`, both with the **App Groups** capability set to
`group.com.kharagedition.yiglychecker` (developer.apple.com → **Certificates, Identifiers & Profiles** →
**Identifiers** → the ID → **App Groups** → **Configure**).

### B1. Apple Distribution certificate

Skip to step 4 if your login keychain already has an *Apple Distribution* certificate of this team
with its private key (Keychain Access → **login** → **My Certificates**: it shows a ▸ with a key under it).

1. Open **Xcode** → **Settings** → **Accounts** → select your Apple ID → the team → **Manage Certificates…**.
2. Click **+** → **Apple Distribution**. Xcode creates the certificate and puts it, with its private key,
   in your login keychain. (A team may have only a few Apple Distribution certificates: if Apple refuses,
   reuse one you have, or revoke an unused one at developer.apple.com → **Certificates**.)
3. Close the window.
4. Open **Keychain Access** → **login** → **My Certificates** → right-click
   **Apple Distribution: <your name or company> (<TEAM_ID>)** → **Export…** → format **Personal
   Information Exchange (.p12)** → save as `dist.p12` → set a strong password.
5. Set the secrets, then delete the file:
   ```sh
   base64 -i "<path to dist.p12>" | gh secret set IOS_DIST_P12_BASE64 -R KharagEdition/yigly-checker
   gh secret set IOS_DIST_P12_PASSWORD -R KharagEdition/yigly-checker    # type the .p12 password
   rm "<path to dist.p12>"
   ```

### B2. Two App Store provisioning profiles

The app and its keyboard extension each need one.

1. developer.apple.com → **Certificates, Identifiers & Profiles** → **Profiles** → **+**.
2. Under **Distribution**, choose **App Store Connect** → **Continue**.
3. App ID: **com.kharagedition.yiglychecker** → **Continue**.
4. Certificate: the Apple Distribution certificate from B1 (the one whose expiry date matches Keychain
   Access) → **Continue**.
5. Name: `Yigly App Store` → **Generate** → **Download** (`Yigly_App_Store.mobileprovision`).
6. Repeat steps 1–5 for App ID **com.kharagedition.yiglychecker.keyboard**, named `Yigly Keyboard App Store`.
7. Set the secrets:
   ```sh
   base64 -i "<path to Yigly_App_Store.mobileprovision>" | gh secret set IOS_PROFILE_APP_BASE64 -R KharagEdition/yigly-checker
   base64 -i "<path to Yigly_Keyboard_App_Store.mobileprovision>" | gh secret set IOS_PROFILE_KEYBOARD_BASE64 -R KharagEdition/yigly-checker
   ```

Each run checks both profiles before building: not expired (a warning 30 days ahead), App Store type,
your team, the right bundle ID, and every entitlement the target asks for (the App Group and the shared
keychain group). A profile stops working when it expires (after a year) or when its certificate is
revoked: make a new one the same way and set the secret again.

### B3. Firebase config (Google sign-in)

1. [Firebase console](https://console.firebase.google.com) → the Yigly project → ⚙ **Project settings** →
   **General** → **Your apps** → the iOS app → download **GoogleService-Info.plist**.
2. Set the secrets:
   ```sh
   gh secret set IOS_GOOGLE_REVERSED_CLIENT_ID -R KharagEdition/yigly-checker \
     --body "$(/usr/libexec/PlistBuddy -c 'Print :REVERSED_CLIENT_ID' "<path to GoogleService-Info.plist>")"
   base64 -i "<path to GoogleService-Info.plist>" | gh secret set IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64 -R KharagEdition/yigly-checker
   ```
   (The reversed client ID ships inside the app anyway; CI refuses a plist that does not match it.)

### B4. TestFlight group

1. App Store Connect → **Apps** → Yigly Checker → **TestFlight** → **Internal Testing** → **+**.
2. Name: `Internal Test` → **Create**. Add the testers (members of your App Store Connect team).
3. Optional: tick **Enable automatic distribution**; CI then leaves the group alone. Without it, CI adds
   each new build to the group.
4. A different name: `gh variable set IOS_TESTFLIGHT_GROUP -R KharagEdition/yigly-checker --body "<group name>"`.

### B5. The first App Store submission

`ios = submit` puts the newest TestFlight build on the App Store version and submits it. Apple refuses
the **first** submission until the listing is complete, and the run then says so. Once, in App Store
Connect → the app → the iOS version (for example 1.12) → fill in screenshots, promotional text,
description, keywords, support URL and copyright, then **App Information** (category, age rating),
**App Privacy** (data collection answers and privacy policy URL), **Pricing and Availability**, and
**App Review Information** (contact and a demo account if sign-in is needed). Save, then run
**Release** with `ios = submit` again. Later updates need none of this: the run fills **What's New**
from `ios_whats_new`, or with "Bug fixes and improvements." where it is empty.

## C. Mac (signed, notarized DMG)

The Mac app is signed with a **Developer ID Application** certificate (outside the Mac App Store) and
notarized with the API key of step A. Only the team's **Account Holder** can create this certificate.
Keep the same team forever: macOS ties the Accessibility permission to the Team ID.

1. Xcode → **Settings** → **Accounts** → the team → **Manage Certificates…** → **+** →
   **Developer ID Application**. (If the menu item is greyed out you are not the Account Holder: ask
   them to do this step, or create it at developer.apple.com → **Certificates** → **+** →
   **Developer ID Application**, which needs a certificate signing request from Keychain Access →
   **Certificate Assistant** → **Request a Certificate From a Certificate Authority**.)
2. Keychain Access → **login** → **My Certificates** → right-click
   **Developer ID Application: <your name or company> (<TEAM_ID>)** → **Export…** → **.p12** → save as
   `developer-id.p12` → set a strong password.
3. Set the secrets, then delete the file:
   ```sh
   base64 -i "<path to developer-id.p12>" | gh secret set MAC_DEVELOPER_ID_P12_BASE64 -R KharagEdition/yigly-checker
   gh secret set MAC_DEVELOPER_ID_P12_PASSWORD -R KharagEdition/yigly-checker    # type the .p12 password
   rm "<path to developer-id.p12>"
   ```
4. Step A's three `ASC_*` secrets and `APPLE_TEAM_ID` are needed too.

Developer ID certificates last five years. Keep the exported `.p12` in your password manager if you
want a backup: a new certificate works too, as long as it is from the same team.

## D. Chrome Web Store

Uses the Chrome Web Store API v2 with a Google Cloud **service account**, so no personal Google
sign-in is stored. The extension's item must already exist in the Web Store dashboard (the first
upload was done by hand).

### D1. Google Cloud project

1. [Google Cloud console](https://console.cloud.google.com) → pick a project (the Firebase project is
   fine) or **New project**.
2. **APIs & Services** → **Library** → search **Chrome Web Store API** → **Enable**.

### D2. Service account and key

1. **IAM & Admin** → **Service accounts** → **+ Create service account**. Name: `yigly-webstore-release`
   → **Create and continue** → no role → **Done**.
2. Open it → **Keys** → **Add key** → **Create new key** → **JSON** → **Create**. A `.json` file downloads.
3. Copy the service account's **email** (`…@<project>.iam.gserviceaccount.com`) for D3.
4. Set the secret, then delete the file:
   ```sh
   gh secret set CWS_SERVICE_ACCOUNT_JSON -R KharagEdition/yigly-checker < "<path to the key .json>"
   rm "<path to the key .json>"
   ```

### D3. Let the service account publish

1. [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) → sign in as the
   publisher → **Account** (left menu).
2. The publisher account needs **2-step verification** on its Google account; the dashboard says so if
   it is off.
3. In the service accounts section, add the service account's email from D2 and **Save**. A publisher
   has one service account: replacing it locks out the old one.

### D4. Publisher ID and item ID

Neither is secret.

1. Publisher ID: on the dashboard's **Account** page (also the part of the dashboard URL after
   `/devconsole/`).
2. Item ID: **Items** → the extension → the 32-letter ID under its name (also in its store URL).
3. Set them:
   ```sh
   gh variable set CWS_PUBLISHER_ID -R KharagEdition/yigly-checker --body "<publisher ID>"
   gh variable set CWS_ITEM_ID -R KharagEdition/yigly-checker --body "<item ID>"
   ```

### D5. Before the first submit

`extension = submit` submits the uploaded draft for review. Google refuses it until the item's **Store
listing** (description, category, screenshots, icon) and **Privacy** tabs (single purpose, permission
justifications, data use) are complete; the run prints Google's reason. Fill them in once in the
dashboard. If you ever change the item's **visibility** (public, unlisted, private) in the dashboard,
publish once by hand there: until then the API refuses to submit.

## E. Check it

Run **Actions → Release → Run workflow** on `main`, one area at a time:

| Pick | Expect |
|---|---|
| `ios` = `testflight` | the *Check iOS setup* job passes, *Build & upload* (about 15–25 minutes on macOS) prints `Version 1.<n> (build <n>)` for both the app and the keyboard, and *TestFlight → testers* reports the group. The build appears in TestFlight once Apple has processed it |
| `extension` = `draft` | the summary shows the version and "uploaded … as a draft"; the dashboard shows the new draft under **Package**; a draft GitHub Release `extension/v1.<n>.0` holds the zip |
| `mac` = `draft` | the build checks the app is universal, signed, hardened and notarized, notarizes and staples the DMG, and a draft GitHub Release `mac/v1.<n>.0` holds `Yigly-1.<n>.0-universal.dmg` and its SHA-256 |

A failing check names the missing or wrong secret: fix it and run again. Nothing was published by
these runs. To go further: `ios` = `submit`, `extension` = `submit`, `mac` = `publish`.

## Renewing

| What | Lasts | When it runs out |
|---|---|---|
| Apple Distribution certificate | 1 year | B1, then new profiles (B2), because they name the certificate |
| App Store profiles | 1 year, or until the certificate is revoked | B2; the run warns 30 days ahead |
| Developer ID Application certificate | 5 years | C |
| App Store Connect API key | until revoked | A (a new key has a new ID and file) |
| Service account key | until deleted | D2 (step 2 and 4); delete the old key in Google Cloud |
