# Yigly analytics: user activity tracking, safety records and our own dashboard

Status: **plan, approved in principle by the owner on 2026-11-27**. No code yet; build follows the PR order in §10.

## 1. Goal

Know, end to end, how people use Yigly so we can improve the tools, prevent churn and stop abuse:

- **Journey:** website visit → sign-up → first check → first accepted fix → coming back → paywall → payment.
- **Happiness and churn:** who uses Yigly less than they used to, who gives bad feedback, and what repeats in their behaviour.
- **Rules vs AI quality:** when the on-device / server rules ("layer 1") find a mistake, did the AI find the same one? Where the AI does better, which rule should we improve? This matters most for Tibetan.
- **Who and where:** what users tell us about themselves (age group, gender, country, …) versus where their requests actually come from (IP location), which countries need which server and at which hours.
- **Bots and abuse:** requests too fast for a human, many accounts on one IP, data-centre IPs, scripts that call the API without using an app.
- **Payments and bugs:** failed purchases, card declines (once billing exists), errors users see, AI failures.

We build it like Mixpanel, but on our own data and with our own dashboard, as we did for Kuration.

## 2. Decisions (owner, 2026-11-26/27)

| # | Decision |
|---|---|
| D1 | **Build our own dashboard** in this repo (`Analytics/`), not Metabase / Mixpanel. Data stays in our BigQuery. Looker Studio may be used for quick charts until the dashboard exists. |
| D2 | **Raw IP is kept**, with no deletion date for now (to decide later). Also stored: IP country/region/city, network (ASN), data-centre flag. |
| D3 | **The analytics consent rule stays as it is today**: users who turned analytics off, under-18s and users without a profile are counted in the analytics tables without a user id or other linkable ids. |
| D4 | **Everyone's typed text is kept** (safety records), on four conditions: (1) the privacy policy and store listings say so; (2) it is encrypted and only named staff can read it, every read written to the audit log; (3) only users who ticked "research" have their text used to improve rules or train models; (4) under-18s' text is kept for safety only, never for research. |
| D5 | **Rules vs AI** is recorded on the server when the AI answers: the rules run on the same original text and both results are saved side by side. |

D3 and D4 together mean **two layers**: an **analytics layer** that follows consent (funnels, retention, dashboards) and a **safety layer** that keeps everything for everyone, locked down (abuse, security, support, and research only with consent). §4 has the tables.

## 3. What exists today (origin/main, 2026-11-27)

Much of the base is built; the plan extends it, it does not replace it.

| Piece | Where | State |
|---|---|---|
| Event store | BigQuery `analytics.events`, `analytics.feedback` (`backend/src/analytics/bigquery.sink.ts`) | Partitioned by day, 400-day expiry, erased on account deletion. Written only when `ANALYTICS_SINK=bigquery`. |
| Event names | `backend/src/analytics/event-names.ts` | 41 client events + 5 server events (`user_signed_up`, `user_logged_in`, `api_request`, `feedback_submitted`, `analytics_selftest`). |
| Ingest | `POST /v1/events` (`backend/src/modules/events/`) | Batches of 50, 64 KB, rate limits and daily caps; props must be short codes, so no text gets in. |
| Consent | `backend/src/analytics/user-context.ts`, `allowsPersonalData` in `domain/profile.ts` | No profile / under-18 / analytics off → no user id, anon id, session id, device fields. |
| Per-request event | `backend/src/middleware/analytics.middleware.ts` | `api_request`: feature, path, status, latency, chars, language, model, provider, fallback. **Missing:** words charged, fix count, engine, IP/geo. |
| Clients | Web `src/lib/analytics.ts`, Android `data/analytics/` (+ Firebase Analytics, Amplitude, Crashlytics), iOS `YiglyCore/Analytics` | **Desktop and Extension send no events.** |
| Profile | `user_profiles` (Firestore) | ageGroup, gender, country, region, occupation, tibetanLevel, writesFor, heardFrom, interests, consent {analytics, marketing, research}. |
| User record | `users/{uid}` (Firestore) | createdAt, lastSeenAt, provider, role, tier. **No IP, platform, app version or location at sign-up.** |
| IP | rate-limit key only (hashed in Redis) | **Not stored.** |
| Bots | rate limiters, write caps, blocklist | **No App Check / Play Integrity / CAPTCHA, no bot scoring.** |
| Rules vs AI | `grammar.service.ts` runs Tibetan rules **on the model's output** and returns one diff | **Rule fixes and AI fixes cannot be told apart.** |
| Billing | none; tier set by `PATCH /admin/users/:uid/tier` | Only client events `plan_selected`, `purchase_started`, `purchase_failed`. |
| Admin | backend `/admin/*` with a shared `X-Admin-Key` | **No dashboard, no staff login.** |

**Check before building (owner):** is `ANALYTICS_SINK=bigquery` set on the live backend, and is data arriving? `heroku config:get ANALYTICS_SINK -a yiglychecker-api`, then `POST /admin/analytics/selftest`. If it is off, turning it on is step 0.

### What we take from Kuration ("Krunch")

`kuration-crunch` is Kuration's dashboard (the trackers live in other repos). **Copy:** the explainable customer health score, two-proportion A/B statistics with "too early" verdicts, the staff filter, the hourly pre-computed results with a freshness label, small pure logic modules with unit tests, the read-only database login. **Avoid:** events spread over many stores with no shared envelope and no anonymous → user merge; heavy queries on the live database; a hand-kept list of ~200 proxy routes; two dashboards side by side (~150k lines).

## 4. Data model

All in BigQuery (project = the Firebase project). Firestore stays the live database; nothing in the dashboard queries Firestore directly.

### 4.1 Analytics layer (dataset `analytics`, follows consent D3)

| Table | One row per | Key columns | New? |
|---|---|---|---|
| `events` | event | existing columns + **new:** `ip_country`, `ip_region`, `ip_city`, `client_tz`, `server_region`, `user_agent_family` | extend |
| `feedback` | feedback | as today | — |
| `check_results` | AI check (grammar) | `request_id`, `ts`, `user_id` (consent), `platform`, `language`, `engine_version`, `rules_count`, `ai_count`, `both_count`, `rules_only_count`, `ai_only_count`, `per_rule` JSON `[{rule_id, error_type, outcome: both / rules_only / ai_only}]`, `latency_rules_ms`, `latency_ai_ms`, `model`, `provider` | new |
| `users_daily` | user per day (snapshot from Firestore) | `uid` (consent) , `created_at`, `tier`, `role`, `age_group`, `gender`, `country_stated`, `region_stated`, `occupation`, `tibetan_level`, `writes_for`, `heard_from`, `consent_*`, `signup_platform`, `signup_ip_country`, `last_seen_at`, `words_today`, `words_month` | new |
| `identities` | (anon_id, user_id) pair | first seen, platform; links website visits before sign-up to the account | new |
| `billing_events` | payment event from a provider | provider, product, amount, currency, status, **decline_code**, `user_id` | new (when billing exists, §8) |
| `agg_*` | pre-computed results | funnel, retention, health score, rules quality, geo, risk (§6) | new |

### 4.2 Safety layer (dataset `safety`, everyone, locked down — D2, D4)

Separate dataset so access can be granted separately: the backend writes; only the backend's admin endpoints read; no person gets direct BigQuery access to it.

| Table | One row per | Key columns |
|---|---|---|
| `requests` | API call (grammar, tone, translation, humanize, content, try, quick, auth, events) | `request_id`, `ts`, `uid`, `anon_id`, **`ip`**, `ip_hash`, `ip_country/region/city`, `asn`, `asn_org`, `is_datacenter`, `user_agent`, `platform`, `app_version`, `endpoint`, `status`, `latency_ms`, `words_charged`, `text_chars`, `text_hash` (HMAC, to find the same text sent by many accounts), `language`, `model`, `provider`, `fallback`, consent snapshot (`analytics`, `research`, `age_group`) |
| `texts` | AI request with user text | `request_id`, `ts`, `uid`, `input_enc`, `output_enc`, `rules_enc` (rule fixes with spans), `ai_enc` (AI fixes with spans), `key_version`, **`research_ok`** (adult and research consent at the time), `under_18` |
| `signins` | sign-up / login | `uid`, `ts`, `kind`, `provider`, `ip`, geo, `asn`, `user_agent`, `platform`, `app_version` |
| `text_access_log` | staff read of a text | who, when, which request, reason (also mirrored to Firestore `audit_log`) |

**Encryption:** AES-256-GCM in the backend with a key from a new config var (`SAFETY_TEXT_KEY`, versioned so it can rotate). BigQuery only ever sees ciphertext. Losing the key makes the texts unreadable, so the key is backed up with the other secrets. Owner's guide (key format, rotation, decrypting for analytics or training): [TEXT-ENCRYPTION.md](../privacy/TEXT-ENCRYPTION.md).

**Retention:** none set for now (D2, D4); the tables are built so a retention period can be added later as a partition expiry. **Account deletion** still erases the user's rows in both layers (as `eraseUser` does today), unless a row is under a safety hold (a later decision; until then, delete erases).

### 4.3 Location: IP → country, region, city, network

- Look-up in the backend with **DB-IP Lite** databases (City and ASN, CC BY 4.0 — attribution on the website's third-party notices) read by the `maxmind` npm reader (MIT). No call to an outside service per request.
- The database files are downloaded at image build time (monthly refresh by redeploying) and never committed.
- `is_datacenter`: ASN in a list of hosting providers (AWS, GCP, Azure, Hetzner, OVH, DigitalOcean, …), kept in the repo.
- The client sends its time zone (`client_tz`); stated country (profile) vs IP country vs time zone gives the "says India, connects from US" view.
- `server_region` is the backend's region (one Heroku region today); with latency by IP country and hour it shows where a second server would help.

## 5. Events: what is added

New or changed names go into `event-names.ts` first (one list for all apps).

| Area | Add |
|---|---|
| Desktop and Extension | Trackers like web's: `app_opened`, `check_requested`, `suggestion_shown/accepted/rejected`, `paywall_viewed`, `sign_in_method_selected`, `error_shown`, keyboard-like actions (`assistant_pill_shown/opened`), settings changes. |
| All apps, suggestions | Props on `suggestion_shown/accepted/rejected`: **`source`** (`rules` / `ai`), `rule_id`, `error_type`, `language`, time from shown to action. This is the user's verdict on rules vs AI. |
| All apps, instant check | `instant_check_ran` (sampled): language, fix count, time taken, engine version. Counts only. |
| Website | `page_viewed` with first-touch `utm_*` and referrer host; `signup_started` already exists. |
| Server | `api_request` gains `words_charged`, `fix_count`, `engine` (`ai` / `rules_fallback` / `quick`), `cache_hit`. New: `word_limit_reached`, `rate_limited`, `blocked_request`, `ai_failed` (provider, error code). |
| Errors | `client_error` (code, screen, app version; no text) from every app; backend 5xx counted from `safety.requests`. |
| Payments | `purchase_completed`, `purchase_failed` with `reason` code, `subscription_renewed/cancelled/expired` (server-side from provider webhooks, §8). |

Rule: events never carry typed text (they go to the analytics layer). Text only ever goes to `safety.texts`, encrypted.

Rule (owner, 2026-11-30): only the **final** text of a draft is stored. Checks run on every typing pause, so one sentence reaches the server as "i", "i wnat", … "i wnat to go to delhi and visit india gate."; the safety layer holds such rows per source and keeps the last version only (`safety.hold`, `backend/src/safety/same-draft.ts`; `superseded` = versions replaced). Applies to `safety.texts` of grammar checks and `safety.requests` of the rules-only quick check.

Rule (owner, 2026-12-02): **rules run on the device are stored too.** When a signed-in client is online it sends the final text it checked locally with the rule results (`POST /v1/rules/results`, contract `shared/basic-check/rules-upload.ts`): only once the text settles (12 s idle, leaving the field, an AI check of the same text, accept or close), only paragraphs not sent before, never queued offline. The server encrypts them into the same account's waiting AI check row of a text that has the paragraph (`rules_enc` = `{ device: [{ offset, text_chars, platform, engine, engine_version, trigger, language, fixes }] }`, joined within 10 minutes), else into a `safety.texts` row with `feature = 'rules'` (`input_enc` = the text). Drafts are coalesced by `safety.hold` per account, platform and field. Same consent as every text row: kept for everyone (D2/D4), `research_ok` only for adults with research consent, under-18 never research.

## 6. Analysis (computed hourly by the backend, stored in `agg_*`)

| View | How |
|---|---|
| **Funnel** | website visit → `signup_started` → `user_signed_up` → first `check_requested` → first `suggestion_accepted` → active on day 2–7 → `paywall_viewed` → `purchase_completed`. By platform, country, `heard_from`, UTM source, week. Two-proportion test for A/B variants (from Krunch). |
| **Retention** | weekly cohorts by sign-up week: share active in week 1…12. "Active" = at least one check. |
| **Churn risk / health score** | explainable points-off score per user (Krunch idea): checks this week vs the user's own 4-week baseline, days since last check, words used vs plan limit, bad feedback, errors seen, failed payment. Shows *why* a user is at risk. |
| **Repeat behaviour** | most common event sequences per user type; features used together; time of day / day of week by country. |
| **Rules vs AI (Tibetan first)** | per language and per `rule_id`: agreement rate (`both / rules`), possible false alarms (`rules_only`), misses (`ai_only` grouped by error type); users' accept rate for rule fixes vs AI fixes. Examples (decrypted text) only from `research_ok` rows. |
| **Who and where** | stated country vs IP country vs time zone; users by age group, gender, occupation, Tibetan level, writes-for; latency by IP country × hour; AI failures by provider × hour. |
| **Bots and abuse (risk flags)** | per IP and per account: requests per minute; checks closer together than typing allows (chars per second between consecutive checks); many accounts per IP or per device; data-centre ASN; same `text_hash` from many accounts; API calls with no app events; sign-up bursts. Each flag says which rule fired; blocking stays manual through the existing blocklist. |
| **Usage and cost** | words by plan, feature, platform; AI cost per user and per plan (from `ai_usage`); heavy users near the fair-use limit. |
| **Errors** | `client_error` by app version and screen; `ai_failed` by provider; 5xx by endpoint. |
| **Payments** | (when billing exists) conversion by plan and country, failure and decline reasons, renewals and cancellations. |
| **Attention list** | the few things that changed most since yesterday / last week, each against its baseline (Krunch idea). |

Queries live in the backend as versioned SQL files with unit tests on the pure parts (score maths, flag rules); BigQuery cost stays inside the free 1 TB a month by querying only recent partitions and reading `agg_*` in the dashboard.

## 7. The dashboard: `Analytics/`

- **Where:** new top-level folder `Analytics/` (next to `Web/`, `Desktop/`, …). A Vite + React + TypeScript single-page app (same stack as `Desktop/`), charts with Chart.js (MIT), data with TanStack Query (MIT). Deployed as its **own Netlify site** (staff only, `noindex`, strict CSP).
- **Data:** the dashboard never touches BigQuery. It calls new backend endpoints `GET /v1/admin/analytics/*`, which read `agg_*` tables (fast) and, for drill-downs, run bounded queries.
- **Login:** staff sign in with Firebase (Google); the backend accepts only accounts whose role is `admin` or `owner` (or a new `analyst` role that can see analytics but not change users). The `X-Admin-Key` secret never goes to a browser.
- **Text access:** reading a user's text is a separate action with a reason field, allowed only for `owner`/`admin`, logged in `safety.text_access_log` and `audit_log`.
- **Screens:** Overview (+ attention list) · Funnel · Retention & churn · Users (search, per-user timeline: events, checks, words, plan, IP/location history, risk flags, feedback) · Rules vs AI · Who & where · Bots & abuse · Usage & cost · Errors · Payments (later).
- **Look:** the Yigly design tokens (`docs/design/COLORS.md`), light and dark.

## 8. Payments

There is no payment provider yet (plans are set by hand). When billing is built (Play Billing, App Store, and a web provider), each provider's webhook writes `billing_events` (including decline codes) and the server events in §5. Until then the dashboard shows the client events `plan_selected` / `purchase_started` / `purchase_failed`.

## 9. Privacy and legal work (owner, before the safety layer goes live)

1. **Privacy policy** (external site): we keep typed text and IP addresses, why (safety, abuse, support, service quality), who can read them, that research use needs consent, how to delete.
2. **Store declarations:** Google Play Data safety, Chrome Web Store privacy practices, App Store privacy labels, Microsoft Store (desktop): user content and IP collected.
3. **Children:** under-18 text is safety-only (D4); check India's DPDP Act and other markets' rules for minors before launch there.
4. **DB-IP attribution** in the third-party notices.
5. Every PR that adds a new place user text or IP goes states it in its Security & privacy section (AGENTS.md).

## 10. Build order (one concern per PR)

| # | PR | Area |
|---|---|---|
| 0 | Turn on / verify the BigQuery sink in production (owner + config) | ops |
| 1 | This plan (docs) | docs |
| 2 | Request context: IP, geo (DB-IP), ASN / data-centre flag, user agent, `client_tz`; `safety.requests` and `safety.signins`; new `events` columns; sign-up context on the user record | backend |
| 3 | Encrypted text store `safety.texts` + key handling + erase on account deletion | backend |
| 4 | Rules vs AI capture on grammar checks → `check_results` + `texts.rules_enc/ai_enc` | backend |
| 5 | `api_request` gains words, fix count, engine, cache hit; new server events (`word_limit_reached`, `rate_limited`, `ai_failed`, …) | backend |
| 6 | Event names for §5 + `source`/`rule_id` on suggestion events: web | web |
| 7 | Same for Android / iOS | android, ios |
| 8 | Desktop tracker | desktop |
| 9 | Extension tracker | extension |
| 10 | Users snapshot + identity map jobs (Firestore → BigQuery) | backend |
| 11 | Staff login for analytics (`analyst` role, Firebase token) + `/v1/admin/analytics/*` skeleton | backend |
| 12 | Aggregation jobs: funnel, retention, health score, rules vs AI, who & where, risk flags, errors | backend |
| 13 | `Analytics/` app scaffold, login, Overview, Funnel | analytics |
| 14 | Users + per-user timeline (+ text viewer with audit) | analytics |
| 15 | Rules vs AI, Who & where, Bots & abuse, Usage & cost, Errors screens | analytics |
| 16 | Gate and deploy: `Analytics/*` area in `pr-gate.sh`, Netlify deploy (`gate-change`) | ci |
| later | Billing events when a payment provider exists | backend |

Steps 2–5 can start at once; 6–9 run in parallel once 2 is in; the dashboard (13–15) can start on fake data while 10–12 are built.

## 11. Open questions (later)

- How long to keep raw IP and texts (D2, D4 say "decide later").
- Whether a safety hold can keep rows after an account is deleted.
- Which payment providers (§8).
- Whether to add Play Integrity / App Check / Turnstile once the risk flags show real bot traffic.
