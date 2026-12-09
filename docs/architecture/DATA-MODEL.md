# Yigly Checker — data model and architecture plan

Status: **proposal** (2026-10-30). Decisions needed are marked **DECIDE**.

Goal: one clean data design that covers what we have today (users, documents,
quotas, AI usage), what is asked for now (user groups with their own limits, user
profile for analysis, product analytics, admin tooling) and what comes later
(subscriptions, AI chat with web search) — and that can move from Firestore to
Postgres / Supabase / MongoDB without a rewrite.

## Build status

**Phase A (roles, groups, limits, profile) — built** on branch `feat/data-model-roles-groups`.
**Events backend — built** on the same branch: our own BigQuery store instead of a third-party tool
(decision 2026-10-31; this replaces the PostHog suggestion in §7). Everything else stays in Firestore.

Events, as built (`backend/src/analytics/`):
- Store: BigQuery `yigly-checker.analytics.events` (US), created on first write, partitioned by day,
  clustered by event/user/platform. Columns: ids, time, source, user/anon/session id, platform,
  app version, OS, device, locale, screen, role, tier, group, age group, country, request id, `props` (JSON).
- `POST /v1/events` — web and apps send batches (≤ 50) of events from the fixed list in
  `analytics/event-names.ts`; sign-in optional; 60 batches/min per IP; answers 202 at once.
- Server events: `api_request` (one per AI call: feature, status, latency, text length, language,
  tone/voice, model, provider, words charged, fix count, engine `ai` / `rules_fallback` / `quick` /
  `languagetool`, cache hit — never the text), `user_signed_up`, `user_logged_in`,
  `feedback_submitted`, and from `middleware/server-events.middleware.ts`: `word_limit_reached`
  (scope, plan), `rate_limited` and `blocked_request` (error code; once a minute per user or IP),
  `ai_failed` (error code, last provider and model tried, whether the rules answered).
- Rules vs AI: `analytics.check_results`, one row per AI grammar check (`/v1/grammar/check`,
  `/check-v2`, `/v1/try/grammar`): the quick check's rules run on the original text beside the model
  and are compared with the model's own edits by span and replacement — counts `both` / `differ` /
  `rules_only` / `ai_only`, `per_rule` JSON (rule id, error type, outcome), engine version, latencies,
  model, provider. No text. `backend/src/modules/grammar/rules-vs-ai.capture.ts`; switches
  `RULES_VS_AI_ENABLED`, `RULES_VS_AI_BUDGET_MS`. English is compared only when `QUICK_ENGLISH_ENABLED`.
- Consent: analytics off (or under-18 without opting in) → stored without user id, age group, country.
- Switch: `ANALYTICS_SINK=bigquery` (default `none`). Check: `POST /admin/analytics/selftest`.
- Feedback (`POST /v1/feedback`): thumbs up/down, issue list, comment, with the input text, the
  output text and the model on one record — Firestore `feedback/{id}` (review status for admins:
  `GET|PATCH /admin/feedback`) and BigQuery `analytics.feedback` (one row per feedback, joins to
  `events.request_id`). The model comes from the server's own record of the request id when it has one.
  UI and event plan for all apps: [`docs/design/FEEDBACK-AND-TRACKING.md`](../design/FEEDBACK-AND-TRACKING.md).
- Not built yet: sending events and feedback from the website, Android and iOS, dashboards, the analysis chat.

What exists now:
- `users.role` (`user | tester | support | analyst | admin | owner`) and `users.groupId`; older accounts without them are treated as `user`.
  `analyst` signs in to the analytics dashboard (`/v1/admin/analytics/*`, Firebase Google sign-in) and sees
  aggregates only: no user changes, no typed text, no extra features or limits. `admin`/`owner` can also use the
  dashboard and read one user's text with a reason (audited).
- `groups/{id}` with optional `limits` and `tier`; `user_limit_overrides/{uid}` (with reason and optional expiry);
  `user_profiles/{uid}`; `audit_log/{id}`.
- One rule decides limits (`backend/src/domain/access.ts`): **override → group → tier**, `null` = unlimited,
  admin/owner never limited, tester/admin/owner and members of a `tier: paid` group get paid features
  (e.g. the Humanizer). `accessService` (30 s cache) is used by the token quota and by `requirePaidTier`.
- Admin API (header `X-Admin-Key`): groups CRUD + members, `PATCH /admin/users/:uid` (role/group),
  `PUT|DELETE /admin/users/:uid/limits`, `GET /admin/users?email=`, `GET /admin/audit`. Every change is audited.
- User API: `GET /v1/user/me` (role, group, tier, `needsOnboarding`), `GET|PUT /v1/user/profile`.
- Not changed: the existing `tier` field and `/admin/users/:uid/tier` still work exactly as before.

Set up the testing team (replace `$KEY` and the host):
```bash
# 1. a group with unlimited tokens and paid features
curl -X POST $HOST/admin/groups -H "X-Admin-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"id":"qa-team","name":"QA team","tier":"paid","limits":{"tokensPerDay":null,"maxRequestTokens":null}}'
# 2. add people (they must have signed in once)
curl -X POST $HOST/admin/groups/qa-team/members -H "X-Admin-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"emails":["tester1@example.com","tester2@example.com"]}'
# 3. make someone an admin (never limited)
curl -X PATCH $HOST/admin/users/<uid> -H "X-Admin-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"role":"admin","reason":"founder"}'
```

Related: `backend/src/repositories/*` (today's data access), `backend/src/config/schema.ts`
(today's limits), `docs/seo/PLAN.md`.

---

## 1. What we have today (and what is wrong with it)

| Today | Problem |
|---|---|
| `users/{uid}` with `tier: free \| paid` | One field mixes *who the user is* (admin, tester) with *what they pay for*. No groups. |
| `users/{uid}/documents` sub-collection | Firestore-only shape; hard to copy to SQL. |
| `user_token_quotas/{uid}` = one doc with a field per day | Grows forever; cannot answer "which feature used the most tokens". |
| `user_quotas/{uid}` (request counts) | Old system, duplicated by the token system. |
| `ai_usage/{provider}` totals | Fine — keep. |
| `config/settings` | Fine — keep; add groups and plans to it. |
| `fcmToken` on the user | One token per user: a user with phone + tablet loses notifications on one. |
| No profile fields, no events, no subscriptions, no chat | Nothing to analyse; nothing to bill. |
| Free-try counters in server memory | Reset on every Heroku restart. |

---

## 2. Principles (so we never have to "mix up" later)

1. **The backend is the only writer.** Website and Android never touch the database
   directly. Firestore security rules: deny all client access (`firebase/firestore.rules`,
   tested on the emulator). This is what makes a
   later database move invisible to the apps.
2. **One repository interface per collection**, with the database-specific code behind it
   (`backend/src/repositories/`). Swapping Firestore for Postgres = writing a second
   adapter, not touching modules. (We already do this; we make it formal: an
   `interface UserRepository { … }` and a `FirestoreUserRepository` that implements it.)
3. **Flat collections = tables.** No sub-collections for new data. Every row has
   `id`, `userId` (where relevant), `createdAt`, `updatedAt`. Documents move from
   `users/{uid}/documents` to a flat `documents` collection with a `userId` field.
4. **Portable types only.** Timestamps as ISO-8601 strings (`"2026-10-30T09:00:00Z"`),
   ids as strings, money as integer cents, enums as short lowercase strings. No
   Firestore `Timestamp`, `FieldValue`, `GeoPoint` inside stored documents.
5. **Separate the three things that are easy to confuse:**
   - **role** – what you are allowed to do (`user`, `tester`, `support`, `analyst`, `admin`, `owner`)
   - **plan** – what you pay for (`free`, `starter`, `premium`)
   - **group** – a named set of users with their own limits (`qa-team`, `beta-schools`, `partners`)
   Effective limit = user override → group → plan. Never hard-code limits in code.
6. **Never store user text we don't need.** AI requests store *counts* (characters,
   tokens), never the text. Text lives only in `documents` and (later) `chat_messages`,
   which the user can see and delete.
7. **Product analytics (clicks, screens) do not go in the main database.** They go to
   an analytics tool built for it (§7). The main database stores only *business facts*
   (one row per AI request, per payment, per document).
8. **Soft delete + account deletion job.** `deletedAt` on users; a job that really
   erases everything 30 days later (Google Play and GDPR both require a working
   "delete my account").
   *Built so far:* `DELETE /v1/user` erases at once (no soft delete), and the retention rules
   are in `docs/privacy/RETENTION.md`. A new collection or store must be added to
   `account.service.ts` and to that page.
9. **Every collection has `schemaVersion`** so old rows can be migrated lazily.

---

## 3. Collections (= tables)

Names are `snake_case`, plural. Fields are `camelCase` in JSON, which maps 1:1 to
Postgres columns later.

### 3.1 Identity and access

**`users`** — one row per account (core identity only)
```
id             string   = Firebase uid (becomes a plain id later)
email          string   unique
name           string
photoUrl       string?
authProvider   "google" | "apple" | "email"
role           "user" | "tester" | "support" | "analyst" | "admin" | "owner"   (default "user")
groupId        string?  → groups.id
planId         "free" | "starter" | "premium"                      (default "free")
planSource     "none" | "manual" | "play" | "appstore" | "stripe"
planExpiresAt  string?  ISO
status         "active" | "blocked" | "deleted"
blockedReason  string?
locale         string   e.g. "en", "bo"
createdAt, updatedAt, lastSeenAt, deletedAt?
schemaVersion  number
```
`role`, `planId`, `status` replace today's `tier` and `blocked_users`.

**`user_profiles`** — one row per user, the analysis fields (kept apart from identity so
it can be exported/erased separately and so analytics never needs the email)
```
userId         string   = users.id
ageGroup       "under_18" | "18_24" | "25_34" | "35_44" | "45_54" | "55_plus" | "undisclosed"   ← asked at sign-up
gender         "female" | "male" | "non_binary" | "undisclosed"?                              ← profile edit, optional
country        string?  ISO-3166 ("IN", "NP", "US")
region         string?  free text ("Dharamshala")
occupation     "student" | "teacher" | "monastic" | "writer" | "translator" | "office" | "other"?
tibetanLevel   "native" | "fluent" | "learning" | "beginner"?
writesFor      string[]  e.g. ["school", "work", "social", "religious"]
heardFrom      string?   how they found us
interests      string[]
consent        { analytics: bool, marketing: bool, research: bool, consentedAt: ISO }
updatedAt
```
Rule: at sign-up only `ageGroup` is required (one tap). Everything else is optional
and editable in Profile. Under-18 users: `consent.analytics` defaults to false.

**`groups`** — named sets of users with their own limits
```
id             string   slug ("qa-team")
name           string
description    string?
limits         LimitSet?         ← overrides the plan for members (see §4)
features       string[]?         ← early-access flags ("chat", "humanize")
createdBy      string
createdAt, updatedAt
```

**`user_limit_overrides`** — per-user exceptions (one tester with unlimited tokens)
```
userId, limits: LimitSet, reason, setBy, expiresAt?, createdAt
```

**`devices`** — replaces the single `fcmToken`
```
id, userId, platform "android"|"ios"|"web", pushToken?, appVersion, osVersion,
model?, lastSeenAt, createdAt
```

**`auth_sessions`** — refresh tokens so we can revoke one device
```
id, userId, deviceId?, refreshTokenHash, expiresAt, revokedAt?, createdAt
```
Until this exists, `users/{uid}.tokenGen` (a random string) is copied into each refresh token.
Logout replaces it, so logout revokes the refresh tokens of every device at once.

**`audit_log`** — every admin action (who changed whose plan/role/limit and why)
```
id, actorUserId, action, targetType, targetId, before?, after?, reason?, createdAt
```

### 3.2 Plans and billing (ready for later, design now)

**`plans`** (or in `config/settings.plans`) — the catalogue
```
id "free"|"starter"|"premium", name, priceMonthlyCents, priceYearlyCents,
limits: LimitSet, features: string[], storeProductIds: { play?, appstore?, stripe? }
```

**`subscriptions`** — one row per purchase
```
id, userId, planId, provider "play"|"appstore"|"stripe"|"manual",
providerSubscriptionId, status "active"|"grace"|"cancelled"|"expired"|"refunded",
period "monthly"|"yearly", startedAt, currentPeriodEnd, cancelledAt?, raw? (provider payload), createdAt, updatedAt
```

**`payments`** — one row per charge
```
id, subscriptionId, userId, amountCents, currency, status, providerPaymentId, paidAt, createdAt
```

### 3.3 Content

**`documents`** (flat; migrated from `users/{uid}/documents`)
```
id, userId, title, content, preview (100 chars), language "bo"|"en"|…,
wordCount, correctionsApplied, source "web"|"android"|"ios",
lastEditedAt, createdAt, updatedAt, deletedAt?
```

**`suggestion_feedback`** — what Grammarly tracks that we don't yet: did the user take
the suggestion? This is the single most useful signal for improving the Tibetan model.
```
id, userId, requestId (→ usage_events.id), feature, suggestionType ("spelling"|"grammar"|…),
action "accepted"|"rejected"|"ignored"|"edited",
originalLen, replacementLen, language, createdAt
```
(no text — only the type and the action; optional `original`/`replacement` only
when `user_profiles.consent.research = true`).

### 3.4 Usage (business facts — in the main database)

**`usage_events`** — **one row per AI request**. This replaces the per-day fields in
`user_token_quotas` and is the source for every usage number we show or bill.
```
id, userId? (null for free-try), anonId? (free-try visitor hash),
feature "grammar"|"tone"|"translate"|"humanize"|"content"|"chat"|"try_grammar"|…,
provider, model, inputTokens, outputTokens, totalTokens, costMicros (USD×1e6),
inputChars, outputChars, language, targetLanguage?, tone?, voice?,
status "ok"|"error"|"rejected_quota"|"rejected_budget", errorCode?, latencyMs,
platform "web"|"android"|"ios", appVersion?, requestIp hash?, createdAt
```

**`usage_daily`** — rollup per user per day (what the quota check reads; cheap)
```
id = `${userId}_${YYYY-MM-DD}`, userId, date, tokens, requests,
byFeature: { grammar: {tokens, requests}, … }, updatedAt
```
Written in the same transaction as `usage_events`; rebuildable from it.

**`usage_monthly`** — same per month (plans are "2M tokens / month").

**`ai_usage`** — keep as is (per-provider totals + budget cap).

**`free_try_counters`** — move the in-memory free-try counters here
(`id = ipHash_date`, `count`) so Heroku restarts don't reset them.

### 3.5 AI chat (future — design now so ids/fields fit)

**`conversations`**
```
id, userId, title, model, systemPromptId?, tokensTotal, messageCount,
lastMessageAt, pinned, archivedAt?, createdAt, updatedAt, deletedAt?
```
**`chat_messages`**
```
id, conversationId, userId, role "user"|"assistant"|"tool",
content (text/markdown), contentParts? (for images/files later),
toolCalls? [{ name:"web_search", args, resultRef }],
sources? [{ title, url, snippet, fetchedAt }],       ← web search citations
model?, inputTokens?, outputTokens?, costMicros?, latencyMs?,
feedback? "up"|"down", feedbackNote?,
seq (order within conversation), createdAt
```
**`chat_attachments`** (later): id, messageId, userId, kind, storagePath, bytes, mime.
**`web_search_cache`** (later): queryHash, results, fetchedAt, expiresAt.

Each assistant message also writes a `usage_events` row with `feature: "chat"`, so
chat is billed and limited by the same system as everything else.

### 3.6 Config

**`config/settings`** — keep; add `plans`, `defaultLimits`, `featureFlags`
(`{ chat: { enabled, roles:["tester"], groups:["beta"] } }`).

---

## 4. Limits: one `LimitSet` type, three layers

```ts
interface LimitSet {
  tokensPerDay?: number | null;      // null = unlimited
  tokensPerMonth?: number | null;
  requestsPerMinute?: number;
  maxRequestTokens?: number;
  maxTextChars?: number;
  features?: string[];               // what is switched on
}
```
Resolution (first match wins per field):
```
user_limit_overrides → groups.limits → plans[user.planId].limits → config.defaultLimits
```
Role `admin` / `owner` ignores limits. Role `tester` gets whatever its group says, so
"testing team unlimited" is: create group `qa-team` with `tokensPerDay: null`, add the
users. One admin endpoint, no deploy.

Admin API to add: `GET/POST/PATCH /v1/admin/groups`, `POST /v1/admin/groups/:id/members`,
`PATCH /v1/admin/users/:uid` (role, planId, groupId), `PUT /v1/admin/users/:uid/limits`,
`GET /v1/admin/usage?from&to&groupBy=feature|plan|group|day`, `GET /v1/admin/audit`.
Every call writes `audit_log`. (Needs `ADMIN_SECRET` set on Heroku — still missing.)

---

## 5. Which database? Stay on Firestore now; Postgres when we outgrow it

| | Firestore (now) | Postgres / Supabase | MongoDB |
|---|---|---|---|
| Cost at today's size | ~$0 (free tier) | Supabase free tier, then $25/mo | Atlas free tier |
| Reporting ("tokens by feature by plan last month") | Poor — needs rollups | Excellent — plain SQL | OK — aggregation pipeline |
| Transactions / counters | OK | Excellent | OK |
| Auth | Firebase Auth (keep anyway) | Supabase Auth or keep Firebase | — |
| Move effort with the design above | — | low: one adapter + a copy script | low |

**Recommendation:** keep Firestore for the next 6–12 months (it is free and already
wired), but build **all new collections flat and portable** (§2) and add the
`usage_events` table from day one. When reporting needs grow or chat arrives, move to
**Postgres on Supabase** (same company owns auth, storage and DB; SQL makes the admin
dashboard trivial). Not MongoDB: it gives us nothing Firestore doesn't, and SQL is the
better fit for usage/billing reporting. **DECIDE**: agree with "Firestore now, Postgres
later" or move now (≈1–2 weeks of work either way, cheaper later with the adapter).

---

## 6. Sign-up and profile flow

1. Google sign-in (as today) → backend creates `users` row (`role: user`, `planId: free`).
2. **One onboarding screen**: "Which age group are you in?" (required, 6 buttons)
   + a line "You can add more in Profile". Writes `user_profiles.ageGroup` and
   `consent.analytics` (true unless under 18).
3. Profile page (web + Android): gender, country, occupation, Tibetan level, what you
   write, where you heard about us — all optional, each a single select.
4. Settings → "Download my data" (JSON export) and "Delete my account" (soft delete,
   purge after 30 days). Both are required for Play Store data-safety compliance.

---

## 7. Analytics: how we track like Grammarly without building Grammarly

Two streams, two stores:

| Stream | Examples | Store | Why |
|---|---|---|---|
| **Business facts** | AI request made, suggestion accepted, document saved, payment | main DB (`usage_events`, `suggestion_feedback`, `payments`) | We bill and report on them; must be exact |
| **Behaviour events** | screen viewed, button clicked, pill opened, paywall seen, feature discovered | **PostHog** (free up to 1M events/month; EU/US cloud or self-hosted on a $6 VPS) | Built for funnels, retention, session replay; writing clicks to Firestore costs money and gives no charts |

Why PostHog over Google Analytics / Firebase Analytics: one tool for web **and**
Android with the same user id, funnels + retention + feature flags + A/B tests built
in, raw event export if we ever want our own warehouse, and no ad-tracking baggage.
Firebase Analytics stays acceptable for the Android app store reports, but PostHog is
the one we analyse. **DECIDE**: PostHog cloud (easiest) vs self-hosted.

**Event taxonomy** (`object_action`, lowercase, fixed list in `shared/analytics-events.ts`
used by web and Android so names never drift):

```
app_opened, screen_viewed {screen}, signup_started, signup_completed {method},
onboarding_age_selected, profile_updated {fields},
check_requested {feature, platform, chars, language}, check_completed {feature, latencyMs, issues},
suggestion_shown {type}, suggestion_accepted {type}, suggestion_rejected {type},
assistant_pill_shown, assistant_pill_opened, assistant_sheet_action {action},
document_created, document_opened, document_exported,
tone_selected {tone}, humanize_voice_selected {voice}, translate_pair_selected {from,to},
paywall_viewed {trigger}, plan_selected {plan, period}, purchase_started, purchase_completed, purchase_failed {reason},
quota_exceeded {feature, plan}, error_shown {code},
free_try_used {tool}, free_try_limit_hit, cta_clicked {cta, page}
```
Every event carries automatically: `userId` (or anonymous id), `platform`, `appVersion`,
`plan`, `role`, `group`, `ageGroup`, `country`, `locale`. **Never** the text being checked.

Server-side: the backend sends `check_completed`, `quota_exceeded`, `purchase_*` itself
(trustworthy); clients send UI events. Under-18 or `consent.analytics = false` → the
client SDK is disabled and the server sends only anonymised events.

**Dashboards to build first** (PostHog): sign-up funnel, day-1/7/30 retention, checks per
user per week by platform, suggestion acceptance rate by type (quality metric),
paywall → purchase funnel, which tool pages bring sign-ups.

---

## 8. Code structure in the backend

```
backend/src/
  domain/            types only (User, Profile, Group, LimitSet, UsageEvent, …) — no DB imports
  repositories/
    interfaces.ts    UserRepository, ProfileRepository, GroupRepository, UsageRepository, …
    firestore/       FirestoreUserRepository, … (today's code, moved)
    postgres/        (later) same interfaces, pg/drizzle
    index.ts         picks the adapter from env DB_DRIVER=firestore|postgres
  services/
    limits.service.ts     resolves LimitSet (§4) — the only place that knows the layers
    usage.service.ts      writes usage_events + rollups in one transaction
    analytics.service.ts  server-side PostHog events
  modules/           (unchanged) controllers call services, never repositories directly
```
Plus `shared/` (a small package used by backend, web and Android codegen):
`analytics-events.ts`, `enums.ts` (ageGroup, gender, roles, plans) so all three apps use
the same values.

---

## 9. Migration plan (from today's data)

| Step | What | Risk |
|---|---|---|
| 1 | Add new collections alongside old; no reads change | none |
| 2 | Dual-write: `tier` → `planId`/`role`; `blocked_users` → `users.status`; `fcmToken` → `devices` | low |
| 3 | Script: copy `users/{uid}/documents/*` → `documents` (keep ids) | low, reversible |
| 4 | Switch reads to new collections; keep old for 30 days | medium — test on a copy project first |
| 5 | Delete `user_quotas`, old fields | — |

Run against a **second Firebase project (`yigly-checker-staging`)** first — we have
none today and should (**DECIDE**: create it; it is free).

---

## 10. Delivery phases

| Phase | Scope | Size |
|---|---|---|
| **A** | Repository interfaces; `users` (role/plan/status), `user_profiles`, `groups`, `user_limit_overrides`, `LimitSet` resolution; admin endpoints; audit log; onboarding age screen (web + Android); profile page | ~1.5–2 weeks |
| **B** | `usage_events` + daily/monthly rollups replacing per-day fields; `free_try_counters`; `suggestion_feedback` (accept/reject buttons in web + Android); admin usage report | ~1 week |
| **C** | PostHog in web + Android + backend; event taxonomy in `shared/`; consent handling; first 5 dashboards | ~1 week |
| **D** | `devices`, `auth_sessions`, data export + account deletion (Play compliance) | ~3–4 days |
| **E** | `plans`, `subscriptions`, `payments` + Play Billing (and Stripe for web) | ~2 weeks, needs payment accounts |
| **F** | AI chat: `conversations`, `chat_messages`, web search tool, streaming | ~2–3 weeks |
| **G** | Postgres/Supabase adapter + data copy (when needed) | ~1 week |

A → B → C can start now and need no payment or store decisions.

---

## Decisions needed (DECIDE)

1. Firestore now + Postgres/Supabase later (recommended) — or move now?
2. PostHog cloud (recommended) or self-hosted?
3. Age groups and the profile field list in §3.1 — add/remove anything?
4. Plans: `free / starter / premium` with monthly token budgets (2M / 10M as on the
   website) — confirm, and confirm that free stays per-day (5,000 tokens).
5. Create the `yigly-checker-staging` Firebase project (free) so migrations are tested
   on a copy.
6. Who are the first admins/testers (emails) so Phase A can seed roles and the
   `qa-team` group.
