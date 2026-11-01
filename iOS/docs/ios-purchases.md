# iOS purchases: proposed backend endpoint

**Status:** proposal. The backend has no purchase endpoint for any store, and the
iOS app does not change the backend. The client side is built
(`App/PurchaseManager.swift`, `APIClient.verifyAppStorePurchase`) and waits for
this endpoint.

## Today

- The plan lives in Firestore: `users/{uid}.tier` (`free` | `paid`) with an
  optional `tierExpiresAt`. `tokenQuotaRepository.getUserTier` already reverts
  an expired `paid` tier to the default.
- Only admins change it: `PATCH /admin/users/:uid/tier` → `tokenQuotaRepository.setUserTier(uid, tier, expiresAt?)`.
- Android has no Play Billing either: "See plans" opens the website
  (`AppConstant.PricingUrl`).
- `GET /v1/user/quota` returns `tier`, so as soon as the tier is set, the iOS
  Account screen, the token limits and the Humanizer (`tier.middleware.ts`) all
  follow without further work.

## What the app does

1. StoreKit 2 subscriptions, one group "Yigly Premium":
   `com.kharagedition.yiglychecker.premium.monthly` and `…premium.yearly`
   (create them in App Store Connect).
2. Every purchase carries an `appAccountToken`: a UUID made from the Firebase
   uid (SHA-256 of the UTF-8 uid, first 16 bytes, then
   `b[6] = b[6] & 0x0F | 0x50`, `b[8] = b[8] & 0x3F | 0x80`). The server can
   recompute it from `req.user.uid`.
3. For each verified transaction (purchase, renewal, restore, launch) the app
   sends StoreKit's signed JWS to the endpoint below.
   - 2xx: the transaction is finished and the Account screen reloads the quota.
   - 404 (endpoint not deployed yet): the screen says *waiting for the server*;
     the transaction stays unfinished, so StoreKit delivers it again and it
     syncs once the endpoint ships.

## Proposed endpoint

```
POST /v1/billing/apple/verify        (authMiddleware, userRateLimiter)
{ "signedTransaction": "<JWS>", "appAccountToken": "<uuid, lowercase>" | null }

200 { "success": true, "data": { "tier": "paid", "tierExpiresAt": "2026-12-01T00:00:00.000Z" } }
400 INVALID_TRANSACTION   bad signature, wrong bundle ID or product, or revoked
403 ACCOUNT_MISMATCH      appAccountToken doesn't match the caller
```

Server steps:

1. Verify the JWS with Apple's library
   (`@apple/app-store-server-library`, `SignedDataVerifier` with Apple's root
   certificates, `bundleId = com.kharagedition.yiglychecker`, environment
   Sandbox or Production). Don't call the deprecated `verifyReceipt`.
2. Check `productId` is one of the two above, `revocationDate` is absent, and
   `appAccountToken` equals the token recomputed from `req.user.uid`.
3. `setUserTier(uid, 'paid', expiresDate)`, using `expiresDate` from the
   transaction plus a short grace period (e.g. 3 days, covering billing retry).
4. Save `originalTransactionId → uid` in a new `app_store_subscriptions`
   collection so a second account can't claim the same subscription.
5. Must be idempotent: the app re-sends current entitlements on launch.

Also needed, so renewals, refunds and cancellations work without the app being opened:

```
POST /v1/billing/apple/notifications   (no auth; Apple's signed payload)
```

App Store Server Notifications V2: verify the `signedPayload` the same way, look
up the uid by `originalTransactionId`, then on `DID_RENEW` extend
`tierExpiresAt`; on `EXPIRED`, `REFUND` or `REVOKE` set the tier back to `free`.
Set the URL in App Store Connect › App › App Information.

Config: `APPLE_BUNDLE_ID`, `APPLE_APP_ID` (needed for Production verification),
and `APPLE_ENVIRONMENT`.

## Also missing: account deletion

App Store Review Guideline 5.1.1(v) requires apps that create accounts to let
people start account deletion in the app. There's no endpoint, so for now
Settings › Delete account opens an email to support. Proposal:

```
DELETE /v1/user        (authMiddleware)
200 { "success": true }
```

It should delete `users/{uid}`, `user_token_quotas/{uid}`, the user's documents
and refresh tokens, and the Firebase Auth user (`admin.auth().deleteUser(uid)`).
The app then signs out. An App Store subscription can't be cancelled by the
server; the app tells people to cancel it in their Apple ID settings.
