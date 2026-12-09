# Payments plan: Premium is sold on the website, not in the stores (decided 2026-12-09)

**Decision (Tashi and team, 2026-12-09):** Yigly does **not** sell Premium through Google Play Billing
or the App Store for now. Premium will be sold on the **website** through a web payment provider
(Razorpay first). The store billing code we already built stays in the repo, **merged but switched off**,
so we can turn it on later if the numbers change (a big user base, another engineer, or a store rule
change).

This page replaces the decision tables in [`PLAY-BILLING-POLICY.md`](PLAY-BILLING-POLICY.md) §4 and
[`APP-STORE-BILLING.md`](APP-STORE-BILLING.md) §1 "iOS price page". Their research (rules by region, what
a price page must show) is still correct and is what we follow if store billing is ever turned on.

**Not legal advice.** Store rules changed many times in 2025–26 (US court orders, EU DMA, India). Check
the store pages again before each release that touches upgrading or pricing.

---

## 1. Why

| | Store billing | Web payments |
|---|---|---|
| Fee on a subscription | **15%** (Google Play, all subscriptions; Apple Small Business Program or from year two) | about **2–5%** (Razorpay ~2–3%; a merchant of record such as Paddle ~5% + a fixed fee). Check current prices |
| Who handles tax, refunds, failed cards | The store | Us, or the merchant of record |
| Who owns the customer | The store | Us |

On ₹1,000 a month we keep about ₹850 through a store and about ₹950–980 on the web.

## 2. The one rule the apps must follow: no steering

Selling on the web is allowed. **Pointing app users at the web to pay is not**, in most countries:

- **Google Play:** an app "may not lead users to a payment method other than Google Play's billing
  system", and this includes links, buttons and "language that encourages a user to purchase the digital
  item outside of the app" ([Payments policy FAQ](https://support.google.com/googleplay/android-developer/answer/10281818)).
  **Exception we use:** a *consumption-only* app (one that sells nothing inside the app) "may choose to
  provide additional information about purchasing options without direct links", and Google's own example
  is "Go to our website to upgrade your subscription to Premium". This exception ends the day the app
  sells anything through Play Billing.
- **App Store:** guideline 3.1.1 requires in-app purchase to unlock features, and 3.1.3 lets an app use
  what was bought elsewhere only in narrow cases. The closest fit for Yigly is 3.1.3(f) (a free companion
  app to a paid web tool), and that only holds with **no purchasing in the app and no call to action to
  buy outside it**. So iOS gets no "go to our website" text (US storefront link-outs, allowed since the
  2025 court order, are a later option). Apple applies this unevenly, so expect questions at review.
- Exceptions exist (US court orders, EEA, India alternative billing, Korea, Japan), each with its own
  fee and reporting. We do not enrol in any of them now.

So:

| | Android (consumption-only) | iOS app and keyboard |
|---|---|---|
| Plan status ("Free", "Premium until 12 Jan") | Yes | Yes |
| Unlock Premium paid on the web | Yes | Yes |
| Plain text "Go to our website to upgrade to Premium" (no link, no button, no QR code) | **Yes** | No |
| The price ("₹X a month") | **No (to be safe).** Google's pages do not say; a price next to "go to our website" can read as encouragement. Prices stay on the website | No |
| "Cheaper on the website" or any price comparison | No | No |
| A link, button, webview or QR code to pricing or checkout | No | No |
| Links to Terms, Privacy, Help, account deletion | Yes, **only if those pages have no pricing or checkout link** | Same |
| Fair-use / limit messages that say what happened ("AI checks pause until 14:00") | Yes; may add the plain upgrade text | Yes, without upgrade text |

Prices and "cheaper on the web" can be said **outside** the apps: on the website, in emails, social
posts and referral messages. Both stores allow this.

**Desktop (Windows, macOS outside the Mac App Store) and the browser extension** are not store-billed
and **may** link to the website pricing page.

**Fixes owed now** (today's apps already link out, which breaks the rule above):

- Android: `openPlansFrom` in `presentation/navigation/AppNavigation.kt` opens `AppConstant.PricingUrl`.
  It must open the in-app Account screen instead (plan status, no link; the plain upgrade text above may be added). Being done in the Android
  billing PR #437 while it is switched off.
- iOS: `ProfileView.swift` and the keyboard's `AssistantPanel.swift` open `AppConfig.pricingURL`.
  They must show plan status without a link, and the keyboard's Upgrade opens the app. Separate small PR.
- Web pages that the apps open (Help, Terms, Privacy) must not show pricing or checkout links. Web team
  follow-up when web checkout lands.


## 3. How people will buy

1. A visitor or a signed-in user opens **yiglychecker.kharagedition.com/#pricing** on the web (from
   search, social posts, email, referral messages, the desktop app or the browser extension).
2. They sign in with the same Yigly account they use in the apps.
3. They pay on the payment provider's hosted checkout page. **We never see or store card numbers.**
4. The provider calls our server's **webhook**. The server checks the provider's signature, then records
   a Premium grant for that account with source `web`.
5. Every app reads the plan from the server (it already does) and shows Premium. No app update needed.

Emails to users (receipts, renewal reminders, our newsletter) **may** mention web pricing: Play and Apple
allow offers sent outside the app.

## 4. Payment provider

| Option | Good for | Watch out |
|---|---|---|
| **Razorpay** (first) | India: UPI, cards, net banking; recurring payments (UPI AutoPay, card mandates) | International cards need separate approval; we handle GST invoices ourselves |
| **Paddle** or **Lemon Squeezy** (merchant of record) | Buyers outside India | ~5% + fixed fee, but they are the legal seller and file VAT / sales tax in each country, so we do not have to register abroad |
| Stripe | — | Stripe India stopped most new Indian sign-ups in 2024 (invite-only). Check before choosing |

Recommendation: **Razorpay for India at launch**, add a merchant of record for international buyers
when they become a real share of sign-ups. Tashi's team picks the accounts; the code keeps the provider
behind one interface so a second provider is a new adapter, not a rewrite.

Every provider account, key and webhook secret is set up by Tashi's team and stored only in Heroku config
vars. Never commit, log or paste them in chat.

## 5. What gets built (all switched off until we say so)

| Piece | Where | Flag (default) | State |
|---|---|---|---|
| Premium grants: one plan per account from any source (admin, web, Play, App Store, referral) | backend, PR #422 | — (data model only) | built, merging |
| Google Play purchase check + notifications | backend, PR #422 | `PLAY_BILLING_ENABLED` (false): routes not mounted | built, being switched off |
| Android Play price page | Android, PR #437 | BuildConfig `PLAY_BILLING_ENABLED` (false): page and Play library calls never reached | built, being switched off |
| App Store verify + iOS price page | backend `providers/apple`, iOS `App/Plans` | `AppConfig.inAppPurchasesEnabled` (false); routes not added | built, off |
| Referral: invite a friend, both get Premium days | backend PR #441, Android PR #440 | `REFERRAL_ENABLED` (false) on server and app | built, being switched off |
| **Web checkout + webhook** | backend `modules/billing/web` (new), web pricing page | `WEB_BILLING_ENABLED` (false) | **to build** |
| **Account page on the web**: plan, renewal date, cancel, invoices | Web | same flag | **to build** |
| No-steering fixes (section 2) | Android, iOS | — (always on) | in progress |

Referral does not depend on who takes the money: it grants Premium days through the same grants model.
It can be turned on before any payment method.

### Web checkout design notes (for the build PR)

- **Server decides Premium, never the browser.** The success page only says "thanks"; Premium starts when
  the signed webhook arrives (or when the server asks the provider directly).
- Verify the webhook signature on the **raw** request body; reject anything unsigned or old; make each
  event idempotent (store the provider's event id).
- Link the payment to the account with our own id (Firebase uid in the order notes / customer
  reference), set by the server when it creates the order. Never trust an id sent back by the browser.
- Renewals, failed payments, cancels and refunds update the grant's end date; a refund ends it.
- Prices live in the provider's dashboard and are read by the server; the website shows what the server
  returns, never a number hard-coded in the page.
- Account deletion cancels any active web subscription and deletes our stored payment records (provider
  ids only; we hold no card data).
- Privacy: we store the provider's customer and subscription ids, plan, dates and amounts. No card data,
  no address unless the tax invoice needs it. State this in the privacy policy before turning it on.

## 6. Turning things on later

| To turn on | Needs first |
|---|---|
| Referral | Abuse limits reviewed (`REFERRAL_MAX_*`), Tashi's go |
| Web checkout | Provider account and KYC, webhook secret in Heroku, privacy policy and Terms updated, a test payment in the provider's test mode |
| Google Play billing | Store prices set about 15–18% above the web price to cover the fee (allowed: no price parity required), the `yigly_premium` subscription in Play Console, the server's Play service-account key and RTDN token, a decision on the 15% fee, and **removing** the "go to our website" text from the app (the app is no longer consumption-only, so the exception ends) |
| App Store | Products in App Store Connect, the Apple routes added, a Mac build |

When store billing is on, web-bought Premium still works in that app (one plan per account, whichever
source is active).

## 7. Order of work

1. Merge the switched-off billing PRs: #422 → #441 → #437 → #440 (Tashi's word per PR).
2. Merge the no-steering fixes (Android inside #437; iOS small PR). Ship Android.
3. Pick the provider and open its account (Tashi's team).
4. Build web checkout + webhook + web account page behind `WEB_BILLING_ENABLED`.
5. Turn on referral when ready; turn on web checkout after a test-mode payment works end to end.
