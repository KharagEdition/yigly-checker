# Payments plan: Premium is sold on the website, not in the stores (decided 2026-12-09)

**Decision (Tashi and team, 2026-12-09):** Yigly does **not** sell Premium through Google Play Billing
or the App Store for now. Premium will be sold on the **website** through a web payment provider
(Razorpay first). The store billing code we already built stays in the repo, **merged but switched off**,
so we can turn it on later if the numbers change (a big user base, another engineer, or a store rule
change).

**Later the same day:** when store billing is turned on, the apps sell Premium **in the app at about 15%
more** than the website, to cover the store fee (section 8.5). The website stays the cheaper place to buy;
the apps never say so. Prices, plans and allowances are in section 8.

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
| **Razorpay** (first) | India: UPI, cards, net banking, subscriptions. Also foreign cards, PayPal and some local methods abroad once **international payments** are activated | Activation needs KYC, a website with Terms, Privacy, **Refund and Cancellation** and Shipping policy pages, and the banking partners' approval. Its docs do not mention UnionPay, Alipay or WeChat Pay, so **no way to pay from China** |
| **Paddle** (merchant of record) | Buyers outside India, **including China**: cards including **UnionPay**, PayPal, **Alipay** (needs Paddle's approval), Apple Pay, Google Pay. Works with India-based companies | ~5% + fixed fee, but Paddle is the legal seller and files VAT / sales tax in each country |
| Lemon Squeezy | — | **Not an option:** no new sign-ups, shuts down 31 March 2027 |
| Stripe | — | Stripe India stopped most new Indian sign-ups in 2024 (invite-only) |

Recommendation: **Razorpay for India, Paddle for everyone else (China included).** Start with Razorpay
(India is most of the users); add Paddle before selling to Tier 1 and China. The code keeps the provider
behind one interface so a second provider is a new adapter, not a rewrite. Checked on the providers' own
pages 2026-12-09; confirm international activation and Alipay approval with Razorpay and Paddle directly.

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

## 8. Prices and allowances (decided 2026-12-09)

Costs below use the server's price list (`backend/src/providers/ai/ai.pricing.ts`) and the measured
DeepSeek 1017 prices from PR #470. They are **estimates** until the Tibetan study (prompt slimming,
cache-hit rate, rules-first) reports; section 8.7 says what gets recalculated then.

### 8.1 One allowance per month, counted in units

Every paid plan has **one monthly allowance** in units. AI checks and AI tools (tone, translate,
rewrite, reply) all draw from it.

| What the user writes | Units |
|---|---|
| 1 English (or other non-Tibetan) word | 1 |
| 1 Tibetan syllable (ཚེག་བར, the text between two ་) | **30** (the existing 3 words per syllable × a Tibetan weight of 10) |

Why the Tibetan weight: one Tibetan syllable costs the AI many times more than an English word (Tibetan
script is one or more tokens per character, and the Tibetan prompt is about 1,450 tokens against
about 250 for English). The weight is a setting (`TIBETAN_WORD_WEIGHT` today is 3; the plan weight 10 is
new) so it can be changed without a release when the study reports.

The rules-only checks (`/v1/grammar/quick`) stay free on every plan and use no units.

### 8.2 Plans

| | Free | **Starter** | **Premium** |
|---|---|---|---|
| Monthly allowance | 5,000 words a day (as today) | **3,000,000 units** | English: **unlimited** (fair use, 8.3) · Tibetan: **2,000,000 words = 666,667 syllables** a month |
| Shown to users | as today | "3 million English words (≈ 6,000 A4 pages) **or** 100,000 Tibetan syllables (≈ 330 A4 pages), or a mix" + one meter | "Unlimited English: up to 500,000 words a day (≈ 1,000 A4 pages a day)" + "666,000 Tibetan syllables a month (≈ 2,200 A4 pages)" + a Tibetan meter |
| Daily cap | as today | **none** (the monthly total is the ceiling) | English **500,000 words a day**, shown with its A4 pages; existing 5-hour fair-use window stays |
| Same allowance in every country | — | yes | **yes**: Tier 1 prices carry the margin |

A4 page sizes used: about **500 English words** or about **300 Tibetan syllables** (12 pt, single
spacing); estimates for showing users a size they can picture.

A user who writes only Tibetan on Starter uses the whole allowance on 100,000 syllables; a user who
writes only English uses it on 3 million words. The meter shows **what is left in both**: "62% used:
≈ 1.1 M English words or ≈ 38,000 Tibetan syllables left".

### 8.3 Most a user can cost (per month, if they use everything)

| Plan | Ling at today's discount | Ling at list price (discount ended) |
|---|---|---|
| Starter: 3 M English words | ~$0.45 | ~$1.20–1.55 |
| Starter: 100k Tibetan syllables (3 M units) | ~$0.25 cached / ~$0.65 uncached | same |
| Premium: 15 M English words (500k × 30 days) | ~$2.10–2.70 | ~$6.00–7.80 |
| Premium: 2 M Tibetan words | ~$1.60 cached / ~$4.30 uncached | same |
| **Premium worst case, both maxed** | **~$4–7** | **~$7.50–12** |

How the English Premium row is worked out (the largest one):

- Most English a Premium user can send: 500,000 words a day × 30 days = **15 M words a month**.
- Tokens, assuming checks of about 100 words: per check about 250 tokens of instructions + 133 of text +
  10 of template in, and about 155 out. For 15 M words (150,000 checks): **~59 M input tokens and ~23 M
  output tokens**.
- Ling at list price ($0.06 in, $0.012 cached in, $0.18 out per 1 M): input ~$1.70 (instructions cached)
  to ~$3.55 (not cached) + output ~$4.20 = **~$6–7.80**. At today's 65% discount: **~$2.10–2.70**.
- Output is the larger part, so caching helps English less than Tibetan. Longer checks (fewer, bigger
  requests) send the instructions fewer times and cost less.

Typical real use is far lower (Premium about $0.05–0.30 a month).

### 8.4 Website prices by country (price by the **payment's** country)

Three ways to pay: monthly, **3 months at 40% off**, **yearly at 50% off** (per-month prices shown).

| Tier | Countries | Starter: month / 3 months / year | Premium: month / 3 months / year |
|---|---|---|---|
| **1** | US, Canada, UK, EU, Switzerland, Australia, NZ, Japan, Taiwan, Hong Kong, Singapore, Korea, Gulf, **China** | $4 / $2.40 / $2 ($24 a year) | **$10 / $6 / $5** ($60 a year) |
| **2** | India | ₹149 / ₹89 / ₹75 (₹899 a year) | **₹349 / ₹209 / ₹175** (₹2,099 a year) |
| **3** | Nepal, Bhutan, Bangladesh, Sri Lanka, Mongolia and other lower-income countries | $1.50 / $0.90 / $0.75 | **$3.50 / $2.10 / $1.75** |
| Middle | Everyone else (Brazil, Mexico, Thailand, …) | $2 / $1.20 / $1 | $5 / $3 / $2.50 |

China is Tier 1 and is paid through Paddle (UnionPay cards, Alipay), since Razorpay has no Chinese
payment methods (section 4).

**Tax:** prices are shown **before tax** and tax is added at checkout (Indian GST 18%; VAT and sales tax
abroad, which Paddle adds and files). Indian consumer rules expect the full amount before paying, so the
checkout shows e.g. "₹349 + ₹63 GST = ₹412" before the Pay button.

- The page **shows** prices by the visitor's IP country, but the checkout **charges by the card's or
  bank's country** (Razorpay takes Indian cards and UPI; the merchant of record checks card country).
  A VPN changes the price shown, not the price paid (Grammarly shows the same behaviour).
- Exchange rate used for the table: ₹88 = $1. Prices are set by hand per currency, not converted live.

Worst-case check: Tier 1 Premium monthly ($10) covers the worst case at today's prices. India and Tier 3 Premium
lose money only on a user who maxes both English and Tibetan, which almost no one does; Tier 1 carries
the margin (decision: same allowance everywhere).

### 8.5 App prices (when store billing is on)

App price ≈ website price × **1.15**, rounded to the store's price points per country (Play and App Store let
us set each country). Example: Tier 1 Premium about $11.50 a month in the app (after the 15% fee ≈ $9.80,
about what the web keeps after its ~3% fees); India Premium ₹399 a month. Allowances are the same as on the web. The apps never
mention that the web price is lower (section 2).

### 8.6 What has to be built (all switched off until web checkout)

| Piece | Where |
|---|---|
| Units allowance: monthly units per plan, Tibetan weight setting, Premium Tibetan meter, English daily cap 500k | backend `domain/access.ts`, `domain/fair-use.ts`, `utils/word-count.ts`, settings |
| Quota API: units used and left, "≈ English words / Tibetan syllables left" | backend `/v1/user/quota` |
| Meter in every app: one bar, both "left" numbers, Tibetan in syllables | web, Android, iOS, desktop, extension |
| Pricing page by country tier, yearly toggle | `Web/landing` `PricingSection.tsx` |
| Country tier table on the server (one source for web and checkout) | backend config |
| Checkout charges by payment country | web checkout (section 5) |

### 8.7 Recalculate when the Tibetan study reports

The study (PR #470 and its follow-ups) measures the DeepSeek 1017 cache-hit rate, a shorter Tibetan
prompt and a rules-first Tibetan pipeline. When it lands, recalculate the cost per 1 M Tibetan words and
set the **Tibetan weight** from it (likely lower than 10, e.g. 5). Allowances shown to users then grow
(e.g. Starter 200,000 syllables instead of 100,000); prices do not change.

### 8.8 Decided 2026-12-09

1. **China:** Tier 1, paid through Paddle (section 4).
2. **Starter daily cap:** none for now.
3. **Discounts:** 3 months 40% off, yearly 50% off.
4. **Tax:** added at checkout, shown before paying.
5. **People already on paid plans** (upgraded by email): they move to the new plans when they take a
   higher plan; no special old price.
6. **iOS:** the app shows what Premium includes (features), never a price or where to buy (section 2).
