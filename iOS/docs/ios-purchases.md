# iOS purchases

Moved: the server side (how an App Store JWS is trusted, account binding, the routes still to build,
config vars and the App Store Connect steps) is in
[`docs/billing/APP-STORE-BILLING.md`](../../docs/billing/APP-STORE-BILLING.md).

## The app side (built, behind a flag)

- `AppConfig.inAppPurchasesEnabled` (YiglyCore) is **false**. While false, Upgrade / Compare plans are hidden
  (no website pricing link: Apple's steering rule) and `PurchaseManager.start` returns at once (no StoreKit listener, nothing sent).
- Price page: `App/Plans/PlansView.swift` — Yearly and Monthly cards from the App Store's own prices
  (yearly price is the headline; per month rounded up; "Save N%" only when real; intro offer or free
  trial only when StoreKit says the Apple ID is eligible), the billing line, Terms · Terms of Use
  (EULA) · Privacy · Restore purchase, "You have Premium" + Manage subscription, three feature sheets.
  Rules in YiglyCore `Billing/PlanOffers.swift` (tested on Linux: `BillingTests`).
- `App/PurchaseManager.swift`: every purchase carries `appAccountToken` = `AppAccountToken.make(uid:)`
  (same algorithm as the server). Each StoreKit-verified transaction's `jwsRepresentation` goes to
  `POST /v1/billing/apple/verify`; it is finished only after a 2xx (or a final 400), so a purchase made
  while the server is down is delivered again (`Transaction.unfinished`, `Transaction.updates`).
- Invite card: `App/Plans/InviteCard.swift` (`GET /v1/referral`, `POST /v1/referral/claim`, backend
  #441). Sends only the typed code and `SHA-256("yigly-referral-device:" + identifierForVendor)`.

## Account deletion

In the app (`DELETE /v1/user`). An App Store subscription can't be cancelled by the server; the app
tells people to cancel it in their Apple ID settings.
