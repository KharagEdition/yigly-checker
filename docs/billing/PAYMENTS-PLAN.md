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

### 8.0 Before this plan (what we are replacing)

| | Free | Starter | Premium |
|---|---|---|---|
| Price | $0 | $2 a month | $5 a month |
| Yearly | — | 50% off | 50% off |
| Allowance | 5,000 words a day, of which 200 for tone, translation and content | 200,000 words a month | "Unlimited", with hidden fair use: 25,000 AI words per 5 hours and 300,000 per 24 hours, then rules only |
| Tibetan | each syllable counted as 3 words, inside the same allowance | same | same |

How people paid: **no checkout.** The website's Upgrade buttons opened an email to support, and an admin
set the plan by hand. In the Android and iOS apps, Upgrade opened the website's pricing page (removed in
#437 and #469, section 2). One price everywhere, in US dollars.

Why it changes:
1. The stores take 15%, so we sell on the web (sections 1–4).
2. One world price is too high for India and nearby countries and too low for the US, Europe and East Asia.
3. Tibetan costs the AI more than English, so a flat "words" count either overcharges English users or
   loses money on Tibetan users.
4. "Unlimited" needs a known ceiling on what one user can cost.

### 8.1 What AI costs us (measured and benchmarked)

**What $1 buys in tokens** at a 60:50 input:output mix (server price list `ai.pricing.ts`):

| Model (used for) | $1 | $2 | $3 | $4 | $5 |
|---|---|---|---|---|---|
| Ling 3.0 Flash at today's discount (English, first) | 24.9 M | 49.9 M | 74.8 M | 99.8 M | 124.7 M |
| Ling 3.0 Flash at list price (if the 65% discount ends) | 8.7 M | 17.5 M | 26.2 M | 34.9 M | 43.6 M |
| DeepSeek V4 Flash (English backup) | 7.6 M | 15.3 M | 22.9 M | 30.6 M | 38.2 M |
| DeepSeek V4.1 Flash (final backup) | 3.7 M | 7.5 M | 11.2 M | 15.0 M | 18.7 M |
| DeepSeek 1017, old price list (Tibetan) | 3.6 M | 7.1 M | 10.7 M | 14.3 M | 17.8 M |

**What a word costs** (real checks are mostly input, because the instructions go with every check):

| | English (Ling) | Tibetan (DeepSeek 1017) |
|---|---|---|
| Instructions sent with each check | ~250 tokens ([`grammar.prompt.en.ts`](../../backend/src/modules/grammar/grammar.prompt.en.ts), PR #276) | ~1,450 tokens: shared prompt ~500 + Tibetan checklist with honorific word lists ~950 ([`grammar.prompt.ts`](../../backend/src/modules/grammar/grammar.prompt.ts), PR #73) |
| Prompt cache | 80% off cached input | measured 7 of 8 checks hit the cache, 97% off (PR #470) |
| **Cost per 1 M counted words** | **$0.14–0.18** today, **$0.40–0.52** at list price | **~$0.60** today (measured, host discount 51%), **~$1.25** if that discount ends (PR #471) |
| 1 M words worth of A4 pages | ~2,000 pages | 1 M counted words = 333,000 syllables ≈ 1,100 pages |

Tibetan study results (PR #471, judged by Claude, waiting for native review): DeepSeek 1017 leads because
it came 4th of 44 models in October at about 1/20th of the top model's price, with the best exact-fix
rate. The same model on other hosts costs ~$0.35–0.50 per 1 M words at equal accuracy (PR #472, off by
default). A rules-first pipeline was 0.6 points worse and only 8% cheaper. A shorter Tibetan prompt gave
no gain because the cache already makes it nearly free. Cheaper models score 2–6 points lower.

### 8.2 One allowance, counted in units

| What the user writes | Units |
|---|---|
| 1 English (or other non-Tibetan) word | 1 |
| 1 Tibetan syllable (ཚེག་བར: the text between two ་) | 3 × the **Tibetan weight** |

A Tibetan syllable already counts as 3 words today (`utils/word-count.ts`). The **Tibetan weight** is a
server setting on top of that. It started at **10** (1 syllable = 30 units) on estimates; the measured
cost in 8.1 shows Tibetan costs only ~1.3–3× English, so it is set to **4** (1 syllable = 12 units;
decided 2026-12-09). Some tables below still show 10 for comparison. Changing it never changes prices, only how much Tibetan fits.

Users never see units. They see English **words**, Tibetan **syllables**, and **A4 pages** (about 500
English words or about 300 Tibetan syllables a page). AI checks and AI tools (tone, translate, rewrite,
reply) all draw from the allowance. The rules-only checks stay free and unlimited on every plan.

### 8.3 Plans

| | **Free** | **Starter** | **Premium** |
|---|---|---|---|
| English | **5,000 words a day** (≈ 10 A4 pages) | shared allowance: **3,000,000 units a month**, at most **200,000 units a day** | **Unlimited**: up to **500,000 words a day** (≈ 1,000 A4 pages a day); 5-hour fair-use window stays |
| Tibetan | **1,000 syllables a day** (≈ 3 A4 pages), its own counter | from the same allowance | **2,000,000 counted words a month = 666,667 syllables** (≈ 2,200 A4 pages), own meter |
| Starter in pictures | — | 3 M English words (≈ 6,000 pages) **or** 250,000 Tibetan syllables (≈ 830 pages), or a mix. 200k a day means a full month lasts at least 15 days | — |
| Characters per check | 500 | 2,000 | endpoint maximum |
| Same in every country | yes | yes | yes (Tier 1 prices carry the margin) |

The meter shows what is left in both languages: "62% used: ≈ 1.1 M English words or ≈ 38,000 Tibetan
syllables left".

**Free is generous on purpose for the launch** (Tashi, 2026-12-09) and will be reviewed later. Most it can
cost per Free user per month: English 150,000 words (~$0.02–0.08) + Tibetan 30,000 syllables = 90,000
counted words (~$0.05–0.11).

### 8.4 Most one user can cost (per month, if they use everything)

| | Today's AI prices | If the Ling and DeepSeek host discounts end |
|---|---|---|
| Free | ~$0.07 | ~$0.19 |
| Starter, all English (3 M words) | ~$0.45 | ~$1.20–1.55 |
| Starter, all Tibetan (weight 10: 300k counted words / weight 4: 750k) | ~$0.18 / ~$0.45 | ~$0.38 / ~$0.94 |
| Premium English (15 M words) | ~$2.10–2.70 | ~$6–7.80 |
| Premium Tibetan (2 M counted words) | ~$1.20 | ~$2.50 |
| **Premium, both maxed** | **~$3.30–3.90** | **~$8.50–10.30** |

How the Premium English row is worked out: 500,000 words × 30 days = 15 M words. With checks of about
100 words, each check sends ~250 tokens of instructions + ~133 of text + ~10 of template and gets ~155
back: ~59 M input and ~23 M output tokens. At Ling's list price ($0.06 in, $0.012 cached, $0.18 out per
1 M) that is input $1.70–3.55 + output $4.20. Output is the larger part, so caching helps English less
than Tibetan. Typical Premium use is about $0.05–0.30 a month.

### 8.5 Website prices by country

Prices are charged by the **country of the card or bank**, not the visitor's IP (a VPN changes the price
shown, not the price paid). Three ways to pay: **monthly**, **3 months at 20% off**, **yearly at 50%
off**. Shown per month; tax added at checkout (8.7).

| Tier | Countries | Starter: month / 3 months / year | Premium: month / 3 months / year |
|---|---|---|---|
| **1** | US, Canada, UK, EU, Switzerland, Australia, NZ, Japan, Taiwan, Hong Kong, Singapore, Korea, Gulf, China | $4 / $3.20 / $2 ($24 a year) | **$10 / $8 / $5** ($60 a year) |
| **2** | India | ₹149 / ₹119 / ₹75 (₹899 a year) | **₹349 / ₹279 / ₹175** (₹2,099 a year) |
| **3** | Nepal, Bhutan, Bangladesh, Sri Lanka, Mongolia and other lower-income countries | $1.50 / $1.20 / $0.75 | **$3.50 / $2.80 / $1.75** |
| Middle | Everyone else (Brazil, Mexico, Thailand, …) | $2 / $1.60 / $1 | $5 / $4 / $2.50 |

Exchange rate used: ₹88 = $1; prices are set by hand per currency, not converted live. For comparison,
Grammarly (2026-12-09): Pro $30 / $20 / $12 a month in the US and most of Asia, €30 in Europe, ₹2,499
in India; Plus ₹1,000 in India.

### 8.6 App prices (when store billing is on)

App price ≈ website price × **1.15**, rounded to each store's price points per country. Tier 1 Premium
≈ $11.50 a month (≈ $9.80 after the store's 15%, about what the web keeps after its ~3% fees); India
Premium ₹399. Same allowances. The apps never say the web is cheaper (section 2).

### 8.7 Tax, providers, existing users

- **Tax** is added at checkout and shown before the Pay button ("₹349 + ₹63 GST = ₹412"), as Indian
  consumer rules expect. Paddle adds and files VAT and sales tax abroad.
- **Providers:** Razorpay for India, Paddle for everyone else including China (UnionPay, Alipay). See
  section 4.
- **People already on paid plans** (set by an admin after an email) move to the new plans when they take
  a higher plan; no special old price.
- **iOS** shows what Premium includes, never a price or where to buy.

### 8.8 What gets built for this section

All of it ships switched off behind `NEW_PLANS_ENABLED` (server) and the matching web flag, until web
checkout works in test mode.

| Piece | Where |
|---|---|
| Units allowance: Tibetan weight setting, Starter monthly + daily, Premium English daily + Tibetan monthly, Free English + Tibetan daily | backend `domain/plans.ts`, `domain/access.ts`, `domain/fair-use.ts`, `utils/word-count.ts`, admin settings |
| Quota API: per counter used / left / reset, and "≈ English words / Tibetan syllables / A4 pages left" | backend `GET /v1/user/quota` (fields only added) |
| Country tiers and prices: one table on the server, public read-only endpoint for the website | backend config + `GET /v1/pricing` |
| Pricing page: tiers by country, monthly / 3 months / yearly, A4 pages, "+ tax at checkout" | `Web/landing` `PricingSection.tsx` |
| Meters: one bar, English words and Tibetan syllables left | web, Android, iOS, desktop, extension |
| Web checkout + webhooks (Razorpay, then Paddle) | section 5, after #422 merges |

### 8.9 Decided 2026-12-09

1. Premium English: 500,000 words a day; Tibetan 2 M counted words a month; same in every country.
2. Starter: 3 M units a month, **200,000 a day**.
3. Free: **5,000 English words and 1,000 Tibetan syllables a day**, high for the launch.
4. Discounts: **3 months 20% off**, **yearly 50% off**.
5. China: Tier 1, through Paddle.
6. App prices: website + **15%**.
7. Tax added at checkout, shown before paying.
8. Existing paid users move when they take a higher plan.
9. iOS: features only, no price.
10. **Tibetan weight 4** (1 syllable = 12 units).
11. Free Tibetan is **1,000 syllables** a day.

### 8.10 Also decided

- **Premium Tibetan stays at 2 M counted words** a month (≈ 667,000 syllables).
- **Cheaper Tibetan host** (#472, Sail or Cohere): switch **after the native review** of the Tibetan
  results. Measured speed on 734 checks (PR #471, one run): today's host median 2.7 s / 90th percentile
  3.3 s; Sail 2.3 s / 3.2 s; Cohere 2.8 s / 3.6 s; no retries on any. Re-measure at busy hours before
  switching.
