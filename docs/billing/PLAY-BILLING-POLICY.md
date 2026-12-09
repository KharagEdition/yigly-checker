# Google Play payments policy for Yigly Premium (checked 2026-12-07)

**Why this page exists:** plan item P0 in [`../design/KEYBOARD-FEATURE-PLAN.md`](../design/KEYBOARD-FEATURE-PLAN.md).
Today every Upgrade button in the Android app (`openPlansFrom` in `presentation/navigation/AppNavigation.kt`)
opens the website's pricing page. This page records what Google Play requires for an app that sells a
digital subscription, what that means for Yigly, and how the build follows from it.

**Not legal advice.** It is our reading of Google's own help pages on 2026-12-07. Google changes these
pages often (big changes in June 2026 and more planned for September 2027). Check the sources again
before each billing release.

---

## 1. Short answer

1. **The current Upgrade link to the website breaks Play's Payments policy.** Outside special programs an
   app "may not lead users to a payment method other than Google Play's billing system", and that
   includes buttons and links. A link to a page where the user can pay is steering. ([Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738), section 4; [FAQ](https://support.google.com/googleplay/android-developer/answer/10281818))
2. **Fix: sell Premium inside the app with Google Play Billing, in every country.** This is the one
   option that is allowed everywhere. Regional programs (India, US, EEA, UK, Korea, Japan) only *add*
   other options; none removes the need for an in-app way to buy that works worldwide, and each brings
   its own reporting, fee and support duties. We do not enrol in any of them now (see section 4).
3. **The website keeps its own pricing and payments for web users.** The app must not link to them or
   tell users to pay there. Premium bought on the website still works in the app (Play allows
   multi-platform access: "a user could log in when the app opens and access content paid for somewhere
   else"). One plan per account, wherever it was bought.
4. **The price page must follow Play's Subscriptions policy** (section 5): cost, billing frequency and
   auto-renewal shown before purchase; a yearly plan must not be shown mainly as a monthly price; an
   introductory price must show its length and the full price after; say how to cancel.

## 2. What is allowed to link out

| Link in the app | Allowed? |
|---|---|
| Website pricing page or any page that can lead to a payment | **No** (outside an enrolled regional program) |
| "Go to our website to upgrade" text without a link | Only for *consumption-only* apps that sell nothing in the app. Once we sell in the app this no longer applies, so **no** |
| Terms, Privacy policy, Help centre, account management | **Yes**, as long as that page never leads to a payment ([FAQ](https://support.google.com/googleplay/android-developer/answer/10281818)) |
| Play's own subscription centre (`https://play.google.com/store/account/subscriptions`) | **Yes** — this is how users cancel |
| Emails or messages outside the app about our offers | **Yes** ([FAQ](https://support.google.com/googleplay/android-developer/answer/10281818)) |

**Consequence for the website pages we link to:** the Terms, Privacy and Help pages opened from the app
must not carry a "Pricing" or "Upgrade" link that leads to a web payment. Today the website has no web
checkout (paid plans are upgraded by email, see `Web/landing/src/app/component/PricingSection.tsx`), so
nothing breaks today. **When web checkout is added, the pages the app opens must not link to it**
(follow-up for the web team).

## 3. Rules by region (as of 2026-12-07)

| Region | What is allowed besides Play Billing | Must Play Billing still be offered? | Source |
|---|---|---|---|
| **India** | *User choice billing*: our own billing shown **alongside** Play Billing; Play's fee is 4 points lower on those payments; needs PCI DSS (if we touch cards), fraud reporting, reporting each sale within 24 hours | **Yes** | [India changes](https://support.google.com/googleplay/android-developer/answer/13306652), [User choice billing](https://support.google.com/googleplay/android-developer/answer/13821247) |
| **United States** | While the court order (Epic v. Google) stays in effect: *external content links* and *alternative billing* programs, both "in lieu of or alongside" Play Billing; reporting and fees from 2026-10-01; 10% on auto-renewing subscriptions | No, if enrolled | [US external links](https://support.google.com/googleplay/android-developer/answer/16470497), [US alternative billing](https://support.google.com/googleplay/android-developer/answer/16497028) |
| **EEA** | *External offers* (links out, no Play Billing in the same flow) or *alternative billing*; 10% on auto-renewing subscriptions | No, if enrolled | [EEA external offers](https://support.google.com/googleplay/android-developer/answer/14372887), [Alternative billing](https://support.google.com/googleplay/android-developer/answer/12348241) |
| **UK** | User choice billing for non-gaming apps; an external web link program is announced but its details are "to be shared" | Yes (user choice) | [User choice billing](https://support.google.com/googleplay/android-developer/answer/13821247), [fee rollout](https://support.google.com/googleplay/android-developer/answer/16954621) |
| **South Korea** | Alternative billing alongside Play Billing, fee 4 points lower; new fee structure from 2026-12-31 | Yes | [FAQ](https://support.google.com/googleplay/android-developer/answer/10281818) |
| **Japan** | External payment links side by side with Play Billing; **closed to new enrolments since 2026-09-30**, ends after 2027-03-31, replaced by a "billing choice program" | Yes | [Japan program](https://support.google.com/googleplay/android-developer/answer/16787536) |
| **Rest of the world** | Nothing. Play Billing is required for digital goods and steering is prohibited. Fee and billing-choice changes are planned for 2027-09-30 | — | [Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738), [fee rollout](https://support.google.com/googleplay/android-developer/answer/16954621) |

**Fees (for the money plan, not the build):** since 2026-06-30 Google splits the fee into a service fee
and a billing fee in the US, UK and EEA; auto-renewing subscriptions are 10% in the programs above
(secondary report: [9to5Google, 2026-06-24](https://9to5google.com/2026/06/24/google-play-store-external-billing-june-30/)).
India still shows the older structure (15% for most developers on subscriptions). Tashi should read the
current numbers in Play Console before setting prices.

> **Superseded 2026-12-09:** Premium is sold on the website, not through the stores, and the store
> billing code stays merged but switched off. See [`PAYMENTS-PLAN.md`](PAYMENTS-PLAN.md). The research on
> this page still applies if store billing is turned on later.

## 4. Decision for Yigly

| Question | Decision | Why |
|---|---|---|
| Which billing in the Android app | **Google Play Billing only**, every country | Allowed everywhere; one code path; Play handles tax, refunds, card failures, grace period and cancellation |
| User choice billing in India | **Not now.** Revisit when the web has its own checkout | Needs Play Billing anyway, plus PCI scope, 24-hour reporting and our own refund support; saves 4 points of fee |
| US external links / EEA external offers | **Not now** | Each needs enrolment, reporting APIs and support duties; the fee saving on subscriptions is small |
| Upgrade buttons | Open the **in-app price page**, never the website | Section 2 |
| Website | Keeps its pricing page and (later) its own checkout for web users | Allowed; Play does not require price parity across platforms |
| A web subscriber opens the app | Sees Premium; the price page says they already have Premium | Multi-platform access is allowed |
| Plan per account | **One plan per account**, the highest active one wherever it came from (admin, website, Play, referral days) | Users must never lose Premium because a second source ends |
| Purchase tokens | Verified **on the server** with the Google Play Developer API; the app's word is never trusted | Security; Play recommends server verification |
| Renewals, cancels, refunds | Real-time Developer Notifications (Pub/Sub push) trigger a fresh check with Google | The notification only says *what changed*; Google's API is the truth |

## 5. What the price page must show (Subscriptions policy)

From the [Subscriptions policy](https://support.google.com/googleplay/android-developer/answer/9900533):

- **Before purchase, without extra taps:** the cost, how often it is billed, that it renews automatically,
  and whether a subscription is needed to use the app (it is not: Free stays free).
- **Yearly plans** must not be shown mainly as a monthly price. The Yearly card shows the yearly price
  large; "₹X a month" is the small second line.
- **Introductory price (B2):** show the intro price, how long it lasts, and the full price after it,
  together. Never only the intro price. Do not call an auto-renewing offer "Free trial" unless it is one.
- **Cancel:** say how to cancel ("Cancel any time in Google Play") and link to Play's subscription centre.
- **Prices** must match what Play's purchase sheet shows: always use the formatted price from Play
  (`ProductDetails`), never a number from our code.
- **Localised:** language and currency. We ship English and Tibetan strings; Play formats the currency.
- **No accidental purchases:** one clear button; the Play sheet confirms.

Our own rules on top (plan section 3, P0): never say "Unlimited" (Premium has a fair-use limit of 25,000 AI
words every 5 hours, then rules-only); no user counts, ratings, countdowns or "before you go" discounts.

## 6. What this changes in the build

The plan's design stands. Two details come from this research:

1. The Yearly card shows the **yearly price as the main number** and the per-month price small
   (the plan said "with the per-month price"; it must not be the headline).
2. The intro offer line always shows the full price after the intro period.

Nothing else on the app links to the website pricing page after the price page lands. `AppConstant.PricingUrl`
is removed from the app.

## 7. Sources

- Payments policy: https://support.google.com/googleplay/android-developer/answer/9858738
- Understanding the Payments policy (FAQ): https://support.google.com/googleplay/android-developer/answer/10281818
- Subscriptions policy: https://support.google.com/googleplay/android-developer/answer/9900533
- India billing changes: https://support.google.com/googleplay/android-developer/answer/13306652
- User choice billing: https://support.google.com/googleplay/android-developer/answer/13821247
- US external content links: https://support.google.com/googleplay/android-developer/answer/16470497
- US alternative billing: https://support.google.com/googleplay/android-developer/answer/16497028
- EEA external offers: https://support.google.com/googleplay/android-developer/answer/14372887
- EEA alternative billing: https://support.google.com/googleplay/android-developer/answer/12348241
- Japan external payments: https://support.google.com/googleplay/android-developer/answer/16787536
- Fee and program rollout table: https://support.google.com/googleplay/android-developer/answer/16954621
- Secondary: 9to5Google, 2026-06-24: https://9to5google.com/2026/06/24/google-play-store-external-billing-june-30/
