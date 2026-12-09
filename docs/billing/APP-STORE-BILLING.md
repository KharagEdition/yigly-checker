# App Store purchases for Yigly Premium (iOS) — server side

**Why this page exists:** plan item P0 in [`../design/KEYBOARD-FEATURE-PLAN.md`](../design/KEYBOARD-FEATURE-PLAN.md)
says iOS gets "the same page with StoreKit". As on Android ([`PLAY-BILLING-POLICY.md`](PLAY-BILLING-POLICY.md) §4),
**the app is never trusted about a purchase**: the server decides Premium only from data Apple signed.

> **Superseded 2026-12-09:** Premium is sold on the website, not through the stores, and the store
> billing code stays merged but switched off. See [`PAYMENTS-PLAN.md`](PAYMENTS-PLAN.md). The research on
> this page still applies if store billing is turned on later.

## 1. What is built (and what is not)

| Piece | Where | State |
|---|---|---|
| Verify an Apple-signed JWS (StoreKit 2 transaction, renewal info, Server Notification V2) | `backend/src/providers/apple/signed-data.ts` | built, unit-tested, **not wired** |
| Read a verified transaction → Premium until …; read a notification; `appAccountToken` from the uid | `backend/src/domain/app-store-subscription.ts` | built, unit-tested, **not wired** |
| `POST /v1/billing/apple/verify` and `POST /v1/billing/apple/notifications`, storing a grant | — | **waits for #422** (the shared `premiumGrants` model and `billing.router`); see §4 |
| iOS price page (StoreKit 2) | `iOS/App/Plans/` | behind `AppConfig.inAppPurchasesEnabled` (off) until App Store Connect products and the routes exist |

Nothing in this page's code runs in production until the routes are added: no route imports it.

## 2. How a JWS is trusted

`verifyAppleSignedData` does the checks of Apple's own `SignedDataVerifier` (App Store Server Library)
with online (OCSP) checks off, using only `node:crypto` (no new dependency):

1. `alg` is `ES256`; `x5c` holds exactly three certificates (leaf, intermediate, root).
2. The root's SHA-256 equals a pinned fingerprint (default: **Apple Root CA - G3**,
   `63343ABF…3E9179`) and the root signed itself.
3. Root signed the intermediate (which is a CA); intermediate signed the leaf.
4. Leaf has Apple's receipt-signing extension `1.2.840.113635.100.6.11.1`; intermediate has
   `1.2.840.113635.100.6.2.1`.
5. All three certificates were valid at the payload's `signedDate`.
6. The leaf's P-256 key verifies the signature.
7. Each x5c entry is exactly one DER certificate: Node's parsed `raw` must equal the input byte for
   byte. (Node falls back to a PEM block found inside the bytes and ignores trailing bytes, so without
   this a genuine Apple certificate could carry another one that the signature check would use while
   the extension check read Apple's. Found by the security review; regression tests in
   `apple-signed-data.test.ts`.)

Then `entitlementFrom(tx, config, { uid, renewal })` gives Premium only when the transaction's
`appAccountToken` is this account's (a missing token is refused too), bundle id, environment and
product id match, the transaction is an auto-renewable subscription and is not revoked, and
`expiresDate` (or the billing grace period's end, or — Production only — `expiresDate` + 6 h while
auto-renew is on) is in the future.

The tests sign with a throw-away chain built in memory (`backend/tests/helpers/apple-test-chain.ts`);
nothing calls Apple.

## 3. Account binding

Every purchase in the app carries `appAccountToken` = SHA-256 of the Firebase uid, first 16 bytes,
version-5/variant bits, lower-case UUID (`appAccountTokenFor`; same algorithm as iOS
`PurchaseManager`, shared test vector `uid-123` → `23481502-b488-5b15-91cc-3216f86b19af`). The route
must refuse a transaction whose token is another account's, and bind `originalTransactionId → uid`
on first verify (as `play_purchases` does for Play tokens), so one subscription gives Premium to one
account. A transaction with no token, or another account's token (an offer code redeemed in the App Store,
Family Sharing), gives nothing: fail closed. Supporting those cases is a later decision.

**Apple's JWS never expire.** A transaction saved before a refund still verifies, and Apple retries
notifications out of order. The route must store the newest `signedDate` it applied per
`originalTransactionId` and ignore anything older (`isStale`), or an old JWS would bring Premium back
after a refund. Compare the **transaction's** `signedDate` (`signedTransactionInfo` inside a
notification, the app's `jwsRepresentation` on verify), never the notification's own, on both routes.

## 4. Remaining server work (after #422 merges)

1. `premium-grants.ts`: add source `apple`, key `apple:<originalTransactionId>`.
2. `app_store_purchases/{originalTransactionId}`: `{ uid, productId, environment, until, updatedAt }`;
   account deletion clears the uid (as #422 does for Play).
3. `POST /v1/billing/apple/verify` (auth, own rate limit) with
   `{ signedTransaction, appAccountToken }` → `verifyTransaction` → check token → bind → grant
   → `200 { success, data: { plan, premiumGrantUntil } }`. Errors: `400 INVALID_TRANSACTION`, `403 ACCOUNT_MISMATCH`,
   `409 PURCHASE_BELONGS_TO_OTHER_ACCOUNT`, `503 BILLING_NOT_CONFIGURED` (no `APPLE_BUNDLE_ID`).
   A stale transaction (`isStale` against the stored `lastSignedDate`) changes nothing and answers the
   current grant.
4. `POST /v1/billing/apple/notifications` (no auth: Apple's signature is the auth) →
   `verifyNotification` → look up the owner by `originalTransactionId` → `entitlementFrom` → update
   the grant. `TEST` → 200. Unknown subscription → 200 (the app's verify binds it). Bad signature → 400.
5. Config vars (all optional; without `APPLE_BUNDLE_ID` the routes answer 503 and nothing changes):

| Var | Meaning | Default |
|---|---|---|
| `APPLE_BUNDLE_ID` | turns the routes on | — (off) |
| `APPLE_APP_APPLE_ID` | numeric app id from App Store Connect, checked on Production notifications | — |
| `APPLE_PREMIUM_PRODUCT_IDS` | comma list | `com.kharagedition.yiglychecker.premium.monthly,com.kharagedition.yiglychecker.premium.yearly` |
| `APPLE_ALLOW_SANDBOX` | accept Sandbox (TestFlight, App Review, testers). App Review buys in Sandbox against the production server, so it must be on during review. Sandbox purchases are free: grants are tagged `apple-sandbox` and logged; Sandbox subscriptions expire within minutes to an hour and get no renewal slack | `true` |
| `APPLE_ROOT_CA_SHA256` | override the pinned root fingerprint(s), comma list | Apple Root CA - G3 |

No secret is needed to **verify** (Apple's public chain). An App Store Server API key (`.p8`) is only
needed later for "look up a subscription by id" calls; not planned now.

## 5. What Tashi must set up (App Store Connect)

1. Apple Developer Program membership; app record for `com.kharagedition.yiglychecker`.
2. Agreements, Tax and Banking: the **Paid Apps** agreement active (products do not load without it).
3. Subscriptions → group **Yigly Premium** → products
   `com.kharagedition.yiglychecker.premium.monthly` (1 month) and `…premium.yearly` (1 year), prices,
   localisations (English + Tibetan names), review screenshot of the price page. Optional:
   introductory offer (B2) on either; billing grace period on (16 days).
4. App Information → App Store Server Notifications: **Version 2**, Production and Sandbox URL
   `https://yiglychecker-api-db06ea020fe1.herokuapp.com/v1/billing/apple/notifications` (once §4 ships).
5. Confirm the pinned root: download `AppleRootCA-G3.cer` from
   <https://www.apple.com/certificateauthority/> and check
   `certutil -hashfile AppleRootCA-G3.cer SHA256` equals `APPLE_ROOT_CA_G3_SHA256` in `signed-data.ts`.
6. Sandbox testers (Users and Access → Sandbox) to buy on TestFlight.
   Leave **Family Sharing off** for both products: a family member's transaction carries no Yigly
   account token, so the server gives it nothing (by design, §3) and they would write to support.
7. Heroku config vars from §4 table once the routes ship.
