# TRACK — user tracking: events, identity, funnel, rules vs AI, aggregation

Audit 2026-11-27, main 3fce69ba. Read-only. Nothing was run against production.

Scope: every client's events, `POST /v1/events`, the BigQuery sink, consent and identity, funnel
coverage, `check_results` (rules vs AI), the snapshot and aggregate jobs and the dashboard screens.

How it was verified: I read the backend paths end to end myself (events router and schema,
analytics service, BigQuery sink, user context, the three middlewares, auth and feedback call sites,
rules-vs-AI capture and comparison, all aggregate SQL, snapshot, warehouse, screens). I read the web
tracker and the Android tracker's key parts myself. The per-client call-site tables in the appendix
were collected by two helper passes that read the client code; I spot-checked the lines every
finding below depends on. iOS lines were not re-checked by me (marked in the appendix).

Short answer to "is tracking correct, complete and lawful by our own rules?": **no on all three.**
- Correct: the AI-failure numbers, the accept rate, the cost figure and the web funnel are wrong by construction.
- Complete: two of five clients send nothing, most accounts are invisible at user level, and a write failure to BigQuery leaves no trace.
- Lawful by our own rules: account-deletion erasure and feedback-text retention depend on a job that nothing runs, and Android breaks the under-18 and sign-out rules.

---

## Findings

### TRACK-1 — A failing BigQuery write drops events with no signal at all in production
- Severity: High
- Status: CONFIRMED
- Where: `backend/src/analytics/analytics.service.ts:201-214, 240-264`; `backend/src/analytics/bigquery.sink.ts:252-262`; `backend/src/utils/logger.ts:19-27`; `backend/src/modules/events/events.router.ts:63-95`
- What happens: `track()` only queues. `flush()` takes up to 500 rows off the queue and calls `insert`. If the insert throws (missing dataset, service account lost a role, quota, a schema mismatch, or one invalid row, because `insert` is called without `skipInvalidRows` so one bad row rejects the request), the catch calls `logger.error('Analytics write failed; events dropped')` and the rows are gone. There is no retry and no re-queue. `logger` is silent when `NODE_ENV=production` (`logger.ts:19`), so nothing reaches Heroku logs or New Relic. `/v1/events` has already answered 202. The same is true for `check_results`, feedback rows and the safety layer (`safety.service.ts:200-209`).
- Impact: this is the same shape as the 5–26 Nov OpenRouter incident. Tracking can be fully dead for weeks while clients get 202 and nobody is told. The only check today is the manual `POST /admin/analytics/selftest`. Every decision made from the dashboard depends on it.
- Fix: in `analytics.service.ts` (and `safety.service.ts`) record a New Relic custom event on every flush, e.g. `AnalyticsWrite {table, ok, rows, errorCode}`, the way `utils/ai-monitor.ts` does for AI calls; print one fixed `lifecycleLog` line (rate-limited) when a write fails. Retry a failed batch once before dropping (put it back at the head of the queue; `event_id` is already the `insertId`, so a repeat is deduplicated). Pass `skipInvalidRows: true` and count the rejected rows. Add a New Relic alert: "no successful AnalyticsWrite for 30 minutes while requests > 0" and "any failed AnalyticsWrite".
- Test that would catch it: unit test with a sink whose `write` rejects once: rows are retried and a monitor event is recorded. Alert as above.

### TRACK-2 — Most accounts are invisible: no profile means no user id, and nothing makes a user create a profile
- Severity: High
- Status: CONFIRMED (mechanism); PLAUSIBLE (how many users: production data not queried)
- Where: `backend/src/domain/profile.ts:85-89`; `backend/src/analytics/user-context.ts:33-41, 58-63`; `backend/src/analytics/analytics.service.ts:167-199`; `backend/src/modules/auth/auth.service.ts:136-152`; `backend/src/analytics/snapshot/users-daily.ts:138-181`; `backend/src/modules/user/user.router.ts:222` (the only place a profile is written)
- What happens: `allowsPersonalData(null)` is false, so a signed-in user without a profile is stored with no `user_id`, `anon_id`, `session_id`, device or `request_id`. A profile is only created by `PATCH /v1/user/profile`, which the clients call from the optional profile page. No client has an onboarding step (no code sends `onboarding_age_selected`; the only screens with `ageGroup` are the profile pages). So a user who never opens the profile page is anonymous for ever. `user_signed_up` is emitted at account creation, before any profile can exist, so it never carries a user id (the funnel SQL says so itself, `funnel.sql.ts:57-58`). In `users_daily` such a user has `uid = NULL`, so `LATEST_USERS_CTE` (`sql/common.ts:58-66`) leaves them out of funnel, retention, health and who/where.
- Impact: funnel, retention, churn score, "active users" and plan-user counts describe only the users who chose to fill in a profile. They are a small, self-selected and more engaged group, so retention and conversion will look better than they are, and the totals will look smaller. Production logs show few profile calls (12 of 1,500 lines, mostly reads).
- Fix: this is an owner decision, not only code. Either (a) add a required age + consent step right after sign-up in every client, so the profile exists from minute one (the plan and `profile.ts:83` already assume "until onboarding is done"); or (b) change D3 so that "no profile" means "pseudonymous id allowed, no profile fields" for adults. Until then, show on every dashboard screen the share of accounts covered (`users_daily`: `COUNTIF(uid IS NOT NULL) / COUNT(*)`), so nobody reads a 5 % sample as the user base.
- Test that would catch it: an aggregate `agg_coverage` (accounts with id / all accounts, per day) with an attention item when coverage is under a threshold; a client test that sign-up leads to the consent step.

### TRACK-3 — The jobs that erase deleted users and strip old feedback text never run (no scheduler)
- Severity: High
- Status: CONFIRMED (code and `production-facts.md`: no add-ons, no Scheduler; no workflow runs them)
- Where: `backend/src/modules/user/account.service.ts:68-76, 101-114`; `backend/src/services/retention.service.ts:61`; `backend/src/jobs/retention.ts`; `backend/src/analytics/bigquery.sink.ts:286-314, 316-327`; `backend/src/jobs/analytics-snapshot.ts`, `analytics-aggregate.ts`; `docs/analytics/ANALYTICS-JOBS.md`
- What happens:
  1. Account deletion calls `analytics.eraseUser(uid)`, a BigQuery `DELETE`. BigQuery refuses DML on rows still in the streaming buffer (the sink's own comment: up to about 90 minutes). A user who deletes their account has just been active, so the first try is likely to fail. The code then writes a `pending_erasures` document and relies on `retryPendingErasures()`, which only `jobs/retention.ts` calls. Nothing runs that job. The first failing table also stops the loop, so feedback, `check_results`, `users_daily`, `identities` and the safety tables are not erased either.
  2. `stripOldFeedbackText()` (user-typed text in `analytics.feedback` and Firestore) runs only in the same job.
  3. `analytics-snapshot` and `analytics-aggregate` never run, so `users_daily`, `identities` and every `agg_*` table do not exist or are stale. The dashboard would show empty screens marked stale (`screens.ts:104`), which is at least honest.
- Impact: a deleted user's events and feedback text can stay in BigQuery for up to 400 days although the app told them the account was erased. Feedback text is kept past its stated retention. This breaks the product's own privacy promises.
- Fix: schedule the three jobs (Heroku Scheduler add-on, or a scheduled GitHub Actions workflow that runs `heroku run`, or a timer inside the web dyno guarded by a lock; an Eco dyno that sleeps is not a reliable timer). Also retry pending erasures on boot and every hour inside the web process, since that part is small. Add the job results to monitoring: a New Relic event per job run and an alert "no retention run in 36 h" and "pending_erasures older than 24 h".
- Test that would catch it: the alert above; an integration test that `erase` followed by the retry path empties all tables when the first `DELETE` throws.

### TRACK-4 — "AI failures" counts every refused request and counts real failures twice
- Severity: High
- Status: CONFIRMED
- Where: `backend/src/middleware/analytics.middleware.ts:89-92, 129`; `backend/src/middleware/server-events.middleware.ts:86-93`; `backend/src/analytics/agg/sql/kpis-daily.sql.ts:42-44`; `errors.sql.ts:23, 51-56`; `who-where.sql.ts:63, 96-101`
- What happens: `api_request` is emitted for every POST to an AI path, whatever the status, with `ok = status < 400 && fallback === null`. So a 401 (expired token), 400 (validation, unintelligible input), 403, and 429 (word limit, rate limit) all have `ok = false`. The KPI and the Errors and Who & where screens define an AI failure as `event = 'ai_failed' OR (api_request AND ok = 'false')`. Result: every refusal is an "AI failure", and a real AI failure is counted twice (its `ai_failed` event plus its `api_request`). In the Errors breakdown the `api_request` twin has no `code` and no provider, so the biggest row will be "unknown / unknown".
- Impact: the one number meant to show an AI outage is mostly noise from sign-in expiry and limits (production logs: 18 of 1,500 lines are 401s). A real outage is hidden in that noise, or a burst of expired tokens raises a false alarm. After the OpenRouter incident this metric will be watched closely.
- Fix: in the three SQL files define AI failure as `event = 'ai_failed'` only (it already covers AI_* errors and the rules fallback). Keep `api_request` as the denominator: requests with `status < 400 OR props.fallback = 'rules'` plus `ai_failed` rows. Add `error_code` to `api_request` props for refused requests so refusals can be shown on their own. Bump the SQL versions.
- Test that would catch it: aggregate unit test with a fixture of one 401, one word-limit 429, one AI_TIMEOUT (both events) and one rules fallback: expected AI failures = 2.

### TRACK-5 — A provider failing behind a working fallback is still not in the analytics events
- Severity: Medium
- Status: CONFIRMED
- Where: `backend/src/middleware/server-events.middleware.ts:86-93, 105-117`; `backend/src/analytics/ai-failure-meta.ts`; `backend/src/utils/ai-monitor.ts`
- What happens: `ai_failed` is emitted only when the whole request failed or the rules answered. When the first provider fails and a later one answers (the 5–26 Nov case), no analytics event is written; `aiFailureMeta.take()` throws the note away. The only signal is the New Relic custom events `AiAnswer`/`AiFailure` added after the incident. `api_request` has `provider` and `model` but no `attempts` or `fallback_used`.
- Impact: the dashboard's "AI failures by provider × hour" cannot show the incident that caused this audit. Detection rests on New Relic alerts alone (check that area's report for whether the alerts exist; `NEW_RELIC_ACCOUNT_ID` in production has the length of a UUID, not an account number).
- Fix: add `attempts`, `fallback_used` and `first_choice_provider` to `api_request` props (the executor already knows them: `recordAiAnswer` gets them), and add an aggregate "share of answers by a non-first-choice provider per day" with an attention item.
- Test that would catch it: unit test: first provider throws 401, second answers → the `api_request` event has `fallback_used: true`.

### TRACK-6 — The web funnel cannot join a visitor to the account, and counts the same person twice
- Severity: High
- Status: CONFIRMED
- Where: `Web/landing/src/lib/analytics.ts:55-77, 183-194, 308-330`; `backend/src/modules/events/events.schema.ts:42`; `backend/src/analytics/snapshot/identities.sql.ts`; `backend/src/analytics/agg/sql/funnel.sql.ts:23-52, 75-104`
- What happens: the web tracker deliberately makes a new `anonId` when the identity changes ("so anonymous browsing can't be joined to the account") and sends the signed-out events without the token. The backend plan, the schema comment ("kept across sign-in so funnels can join up") and the funnel SQL assume the opposite. So for web: `identities` never maps the visitor's id to the account; the visitor (`anon:A`, did `cta_clicked`, `signup_started`) and the account (`uid`) are two "people". `visit` counts both. `signup_started` on the anonymous person never becomes `signed_up`. Step 2 for the account is filled by `did_signup_started OR has_account`, which hides the gap.
- Impact: the first question of the plan (website visit → sign-up) cannot be answered for web. The funnel looks consistent (steps only go down) but visit → sign-up is not a real conversion rate. `utm_source` is also never sent (see TRACK-9), so "by source" is empty.
- Fix: decide which rule wins. To keep the privacy choice: send one link event at sign-in for consenting users only (after the profile says consent is on, post `{anonId: old, …}` with the token once), which is exactly what `identities` needs and still links nothing for no-consent users. Then fix the schema comment. Otherwise drop the `visit` and `signup_started` steps from the account funnel and show them as a separate anonymous funnel.
- Test that would catch it: web unit test "a consenting sign-in sends one event carrying the pre-sign-in anonId with the token"; SQL fixture test where one visitor signs up and the funnel shows visit = 1.

### TRACK-7 — Desktop and Extension send no events
- Severity: Medium
- Status: CONFIRMED
- Where: `Extension/src/bg/api.ts:9-18` (no `/v1/events`), `Desktop/src-tauri/src/api.rs` (no events endpoint); `docs/analytics/ANALYTICS-PLAN.md` §10 steps 8–9
- What happens: neither client calls `/v1/events` (no call site, no tracker module, no analytics dependency). Their users appear only through server events (`api_request`), with `platform = 'server'`.
- Impact: for two of five clients there is no `suggestion_accepted`, `paywall_viewed`, `error_shown`, app open or session. In the funnel their users never reach "first accepted fix" or "saw the paywall", so the all-platform funnel under-states those steps. Errors and crashes on Desktop and Extension are unknown.
- Fix: build the two trackers (plan steps 8 and 9) on the web tracker's design. Until then label funnel steps 5–7 "web, Android, iOS only".
- Test that would catch it: a contract test per client that a check produces `check_requested` and an accept produces `suggestion_accepted`.

### TRACK-8 — One bad event name throws away the whole batch, and Android sends one
- Severity: Medium
- Status: CONFIRMED
- Where: `Android/.../presentation/screens/profile/ProfileViewModel.kt:264` (`account_deleted`); `backend/src/analytics/event-names.ts` (not in `CLIENT_EVENTS`); `backend/src/modules/events/events.schema.ts:26-54`; `Android/.../data/analytics/EventTracker.kt:157-160`; `Web/landing/src/lib/analytics.ts:303`
- What happens: the schema rejects the whole batch (400) when any event name is unknown or any top-level field is unexpected. Android sends `account_deleted`, so every batch that holds it is rejected, retried once with the same content and dropped. All clients treat a 400 as final and say nothing (web counts any 4xx except 429 as success). Web and iOS type-check names; Android passes free strings.
- Impact: today a few events around each Android account deletion are lost. The real risk is the next new event name shipped in a client before the backend: every batch from that client version would be dropped and nobody would know (see TRACK-1: no signal on the server either, a 400 is not an error there).
- Fix: in `events.schema.ts` validate events one by one: keep the valid ones, drop the unknown ones, and answer `202 {accepted, rejected}`. Emit a server counter for rejected names. Add `account_deleted` to `CLIENT_EVENTS` or remove the call. On Android, make the event name an enum generated from the shared list.
- Test that would catch it: router test: a batch of two valid and one unknown event stores two. A CI check that every string passed to `Analytics.track(` in Android is in `CLIENT_EVENTS`.

### TRACK-9 — Suggestion events cannot give an accept rate, and the Overview "accept rate" divides fixes by checks
- Severity: High
- Status: CONFIRMED
- Where: `Web/landing/src/components/editor/useReview.ts:540, 736, 762, 784`; `Android/.../assistant/CheckSession.kt:239, 364, 401, 440`; iOS `Keyboard/AssistantModel.swift:243-294` (not re-checked by me); `backend/src/analytics/agg/sql/kpis-daily.sql.ts:49-51`; `agg/attention.ts:109-126`; `agg/sql/rules-vs-ai.sql.ts:35-47, 73-79`; `agg/screens.ts:227-257`
- What happens:
  - `suggestion_shown` is sent once per check with a `count` prop. `suggestion_accepted` is sent once per accepted fix. The KPI counts rows of both (`COUNT(*)`) and divides. A check with 8 suggestions and 6 accepts gives a 600 % "accept rate".
  - `suggestion_shown` is sent only for AI answers, not for instant rule checks or cached results, while accepts of rule fixes are sent. So accepts can exceed shown even after fixing the unit.
  - The rules-vs-AI accept table keeps only events whose `source` is `rules` or `ai`. No client sends `source` on `suggestion_shown`; web sends `source: "rules"` on some accepts and nothing for AI; Android and iOS never send it; nobody sends `rule_id`. So `acceptRules`, `acceptAi` and per-rule `shown/accepted` are always empty or zero.
  - The prop is called `type` in all clients; the plan and SQL expect `error_type`.
- Impact: "do users accept rule fixes or AI fixes more" is the user's verdict the plan wanted for Tibetan rules. It cannot be answered, and the one accept-rate number shown is wrong.
- Fix: clients: send `suggestion_shown` per check with `count` split by source (`count_rules`, `count_ai`), and on accept/reject always send `source` (`rules`|`ai`), `rule_id` when known, and `error_type`. SQL: accept rate = `COUNT(accepted) / SUM(shown.count)` per source. Update `event-names.ts` documentation with the required props per event.
- Test that would catch it: a shared fixture (like `shared/keyboard-fixtures`) of expected event payloads that web, Android and iOS tests must produce; SQL test with one shown(count=8) and six accepts → 0.75.

### TRACK-10 — Rules vs AI treats the model's raw output as the truth and drops half the comparison
- Severity: Medium
- Status: CONFIRMED (code); PLAUSIBLE (size of the effect on real data)
- Where: `backend/src/modules/grammar/grammar.service.ts:306, 344-356`; `backend/src/modules/grammar/rules-vs-ai.capture.ts:106-119, 136-141, 172-184`; `backend/src/analytics/rules-vs-ai.ts:84-97`; `backend/src/analytics/agg/sql/rules-vs-ai.sql.ts`; `agg/screens.ts:232-264`
- What happens (text and offsets are handled correctly: both sides index the text the client sent; what follows is about meaning):
  1. The AI side is the diff of the raw model text, before `vetoModelEdits` removes the model's known wrong Tibetan edits. Those wrong edits are counted as `ai_only` and shown on the screen as "misses" of the rules.
  2. `rules_only` is shown as "possible false alarms, the rules to look at", sorted to the top. When the model is weak (for three weeks every answer came from the fallback model) a correct rule that the model missed looks like a false alarm.
  3. The aggregate does not keep `model`, `provider`, `engine_version` or `ai_cached`. A change of model or a new rules version is mixed into the same 90-day numbers, and repeated checks of the same text (cache hits) are counted every time.
  4. `differ` (the AI changed the same place differently) is stored but used nowhere. The model's fixes come from a word-level diff that merges neighbouring edits, so "the AI made the rule's fix and also changed the next syllable" is `differ`, and disappears from both agreement and disagreement.
  5. An advice-only flag counts as `both` whenever the AI changed anything that touches those words.
  6. Rows exist only when the AI answered, the rules finished within 3 s (`RULES_VS_AI_BUDGET_MS` is unset in production, default 3000), fewer than 4 runs were in flight, and the rules read the text. `QUICK_ENGLISH_ENABLED` is unset in production, so there are no English rows; in mixed text the model's edits that contain no Tibetan character (for example removing a space) are dropped, which can turn a `both` into `rules_only`. Long texts are under-represented.
  7. `check_results.platform` is always null (`rules-vs-ai.capture.ts:205`), and `language` is the AI path's detected language, not the rules engine that ran.
- Impact: read at face value, the screen pushes towards switching off Tibetan rules that are right and towards adding rules for things the model does wrong. It measures agreement with one model, not correctness.
- Fix: rename the columns on the screen and in the contract to "agree", "AI did something else", "AI did nothing", "AI only" and say "agreement with the model, not correctness". Compare against the model's edits after the veto, or store both. Group the aggregate by `engine_version`, `provider`, `model` and exclude `ai_cached` rows by default. Show `differ`. Use the user's verdict (TRACK-9) and feedback as the judge of a rule; use native-speaker review before removing a rule. Fill `platform` from `requestContext(req).platform`.
- Test that would catch it: unit tests for `compareFixes` with (a) rule fix inside a larger AI edit, (b) a vetoed AI edit; aggregate test that two engine versions give two rows.

### TRACK-11 — Usage & cost shows $0 cost and "server" for every platform
- Severity: Medium
- Status: CONFIRMED
- Where: `backend/src/analytics/agg/sql/usage.sql.ts:36-49`; `backend/src/middleware/analytics.middleware.ts:120-146`; `backend/src/analytics/analytics.service.ts:179`; `backend/src/analytics/agg/screens.ts:345-349, 369`
- What happens: the usage SQL reads `props.client_platform`, `props.input_tokens`, `props.output_tokens` and `props.estimated_tokens` from `api_request`. The middleware writes none of them. `platform` on a server event is the literal `'server'`. So `byPlatform` is one row "server", `tokens` is always null, and `cost()` turns a missing token count into 0, so the screen shows a cost of $0.00 (the SQL comment says "reads as unknown"; the code does not).
- Impact: the owner asked for wasted money to be visible. The cost screen will say zero. Usage, latency and errors cannot be split by client app, although the clients already send `X-Client-Platform`.
- Fix: in `analytics.middleware.ts` add `client_platform: requestContext(req).platform`, `client_version`, and the token counts of the call (the executor reports usage through `onTokenUsage`; put them in `res.locals`). In `screens.ts` return `costUsd: null` when no row has tokens.
- Test that would catch it: middleware test asserting the `api_request` props include `client_platform` and token counts; `usageFrom` test: rows without tokens → `costUsd` null.

### TRACK-12 — Android: install id never changes, under-18 users can reach Firebase and Amplitude, Crashlytics ignores consent
- Severity: Medium
- Status: CONFIRMED (code); the share of affected users is not known
- Where: `Android/.../data/analytics/Analytics.kt:108-112, 195-227, 230-241`; `Android/.../data/local/AppPreferences.kt:141`; `Android/.../data/analytics/EventTracker.kt:140-160`; `backend/src/analytics/snapshot/identities.sql.ts`; `backend/src/analytics/agg/sql/funnel.sql.ts:23-37`
- What happens:
  1. The `anon_id` is "kept for good": not reset on sign-out, account switch, consent change or account deletion (web and iOS reset it). A consenting user's events carry both ids, so `identities` maps the install to the account. After sign-out, and after the user turns consent off and signs out, events still arrive with that `anon_id`, are stored with it (signed-out events are linkable), and the funnel joins them to the account through `id_map`. A second person using the same phone is joined to the first account.
  2. Third-party gating is `consent.analytics == true` only. The server rule is "never for under-18". An under-18 user who switches analytics on (the profile allows the switch; web shows it) gets events sent to Firebase Analytics and Amplitude, with the install id as Amplitude's device id. iOS checks age; Android does not.
  3. Crashlytics is on in every release build with no consent or age check and gets `error_shown` breadcrumbs.
  4. Android sends the token, OS version and device model to our backend for everyone; the server strips them for no-consent users, so that part is correct only while the token is valid (see TRACK-13).
- Impact: breaks rule D3 on one client: activity that should be unlinkable is joined to an account, and minors' usage can go to two outside processors.
- Fix: reset `anon_id` and the session on sign-out and when consent turns off (as iOS `resetIdentity`). Gate third parties on `ageGroup != under_18 && consent.analytics == true` (reuse the iOS rule). Gate Crashlytics on the same, or state it in the privacy policy and Play Data safety form as owner decision. In `identities`, do not map an `anon_id` seen with more than one account.
- Test that would catch it: Android unit tests: sign-out changes the anon id; a cached profile with `under_18` and `analytics = true` leaves the third-party destinations off.

### TRACK-13 — The "no id" rule is skipped whenever the token is missing or expired
- Severity: Medium
- Status: CONFIRMED (server path); PLAUSIBLE (how often clients send events with an expired token)
- Where: `backend/src/utils/optional-uid.ts`; `backend/src/modules/events/events.router.ts:67-88`; `backend/src/analytics/user-context.ts:58-60`; `backend/src/analytics/analytics.service.ts:169-198`
- What happens: `optionalUid` returns undefined for an expired or invalid token. `userFields(undefined)` returns `{}` with no `consent` field, and `toRow` treats "consent not false" as linkable. So the batch of a signed-in under-18 or no-consent user whose access token has just expired is stored with `anon_id`, `session_id`, device model, OS version and IP city. The web tracker does not refresh the token for events. The same applies to every signed-out person: a signed-in user without a profile is stripped ("age unknown"), but a signed-out visitor, whose age is just as unknown, keeps all linkable ids.
- Impact: the consent rule holds only on the happy path. For Android (persistent install id, TRACK-12) this gives a stable pseudonymous record for users who must have none.
- Fix: in `events.router.ts`, when an `Authorization` header is present but does not verify, store the batch as `consent: false`. Decide and write down the rule for signed-out visitors (owner): either keep ids for them and say so in D3, or strip device model and city for them too. Clients: no-consent users should not send `anonId`, `deviceModel`, `osVersion` at all (iOS already does this).
- Test that would catch it: router test: a batch with an expired Bearer token is stored without `anon_id`, `session_id`, `device_model`.

### TRACK-14 — Analytics batches share the 60-per-minute per-IP API limit with real requests
- Severity: Medium
- Status: CONFIRMED
- Where: `backend/src/app.ts` (`app.use('/v1', apiRateLimiter)` before the routers); `backend/src/middleware/rateLimit.middleware.ts:14-28`; `backend/src/modules/events/events.router.ts:33-40`
- What happens: `/v1/events` passes the general limiter (60 requests a minute per IP, production default) and then its own (60 batches a minute per IP). Clients flush every 10 s and on every 20 events. `/v1/events` is already 25 % of production log lines. Several users behind one address (office, school, monastery, mobile carrier NAT) share the 60.
- Impact: tracking uses up the budget of grammar checks and quota calls, so real users get 429 sooner. When the budget is gone, event batches get 429, are retried once at once and dropped, so heavy-use moments are the ones missing from the data.
- Fix: exempt `/v1/events` from `apiRateLimiter` (it has its own limiter and daily caps) by mounting the events router before the limiter or adding `skip`. Key the events limiter by uid when signed in. Clients: back off on 429 using `Retry-After` instead of an instant retry.
- Test that would catch it: app test: 61 event batches from one IP do not make the next `/v1/user/quota` call return 429.

### TRACK-15 — The same action is measured differently per client, and some props are always lost
- Severity: Medium
- Status: CONFIRMED for web and Android lines I checked; iOS lines from the helper pass
- Where: see the appendix flags; main places: `Web/.../useReview.ts:482, 780-787`; `Web/.../editor/common.tsx:83` with `selection/SelectionAssist.tsx:185`; `Web/.../lib/profile-store.ts:66, 89`; `Android/.../assistant/CheckSession.kt:201, 437-440`; `Android/.../assistant/AssistantController.kt:550`; iOS `Keyboard/AssistantModel.swift:231, 442`, `App/ProfileModel.swift:156`
- What happens:
  - `check_requested` fires before the request on every client, also when the check then fails; there is no success event. `text_chars` is UTF-16 units on web and Android and grapheme clusters on iOS (very different for Tibetan). `trigger` is `button|auto` on web and Android, `keyboard` on iOS.
  - `profile_updated.fields` is comma-joined on web and iOS; a comma fails the server's token pattern, so every save of two or more fields is stored as null. Android's `translate_pair_selected` for "chinese (traditional)" is stored as null for the same reason.
  - Web `error_shown` from the selection popup fires on every re-render while the error is visible (a new error object each render); web and Android `suggestion_rejected` is sent inside a state updater that can run twice.
  - `app_opened` means page load (web), every return to foreground (Android), every `.active` (iOS). `screen_viewed` is de-duplicated on web and Android, not on iOS. `document_created` is before success on web, after on Android.
  - iOS sign-in `error_shown` code is always `auth`; Android sends the specific error name.
  - No client sends `clientTz` or `X-Client-TZ`, so `client_tz` is always null and the "says India, connects from US, time zone" view has no time zone.
  - Web never sends `page_viewed`, `utm_*` or the referrer host (plan §5); `utm_source` in the funnel is always null.
  - Android events from the keyboard and the floating pill carry the last app screen as `screen`.
- Impact: cross-platform comparisons (errors per client, checks per user, accept and reject counts) are not like for like, and several dashboard cuts are empty.
- Fix: write the props, units and firing moment of each event next to its name in `event-names.ts` and add a shared fixture of example payloads that each client's tests must match. Change the multi-value separator to `+` or `.` (allowed by the pattern). Fire `error_shown` once per error instance. Add `check_completed {ok, count_rules, count_ai, latency_ms}`.
- Test that would catch it: the shared fixture test; a server test that `fields: "ageGroup+country"` survives.

### TRACK-16 — Latency and activity numbers mix things that should be apart
- Severity: Low
- Status: CONFIRMED
- Where: `backend/src/analytics/agg/sql/kpis-daily.sql.ts:31-33, 45-47`; `who-where.sql.ts:57-64, 88-95`; `health-features.sql.ts:27-37`; `usage.sql.ts:83-90`
- What happens: p95 and p50 latency are over every `api_request`: rules-only `/quick` calls, cache hits (near 0 ms), and requests refused in a few milliseconds are in the same number as real AI calls. `active_users` counts `COALESCE(user_id, anon_id)`, so a web user is counted twice on the day they sign in (two ids), and users without ids are not counted at all. `plan_users` divides all words (every user) by distinct ids (consenting users only). Health "checks" include refused requests (word-limit 429s carry the uid). All days are UTC days; the owner works in IST, so "yesterday" ends at 05:30 local time (the contract says UTC, the screens should too).
- Impact: latency looks better than users feel; per-user figures are off.
- Fix: latency only where `engine = 'ai' AND cache_hit = false AND status < 400`; count checks where `status < 400`; label UTC on the screens.
- Test that would catch it: SQL fixture tests per metric.

### TRACK-17 — Smaller gaps in the consent and safety paths
- Severity: Low
- Status: CONFIRMED
- Where: `backend/src/middleware/safety.middleware.ts:138`; `backend/src/modules/feedback/feedback.router.ts:91-104, 142-156, 190-192`; `backend/src/analytics/user-context.ts:34-37`; `backend/src/analytics/bigquery.sink.ts:292-301`
- What happens:
  - `safety.requests.words_charged` reads `res.locals.wordsCharged`, which nothing sets (the quota middleware sets `req.chargedWords`). It will always be null once the safety sink is on.
  - The feedback comment (text the user typed) is always stored, also for under-18 and no-consent users, in `analytics.feedback`. The row has no user id, but its `feedback_id` is the Firestore document id, and that document keeps `uid` and `requestId` for everyone. D4 says under-18 text is "safety only".
  - `role`, `tier` and `group_id` stay on no-consent events. A small group id plus country, app version and time can point to one person.
  - Account deletion removes rows by `user_id` only. Rows of the same person stored without a user id (signed-out, expired token) stay.
- Impact: small, but each is a place where the stated rule and the code differ.
- Fix: set `res.locals.wordsCharged` in `word-quota.middleware.ts` (or read `req.chargedWords`); do not copy the comment to BigQuery when `personal` is false; drop `group_id` when consent is false; say in the privacy text that anonymous rows cannot be erased per person.
- Test that would catch it: unit tests on each call site.

---

## Funnel coverage: what the owner can and cannot answer today

No billing provider exists (plans are set by hand through the admin route), so there are no payment,
decline, renewal or cancel events anywhere. `purchase_started`, `purchase_failed` and
`purchase_completed` are in the lists or SQL but no client or server code sends them.

| Question | Today | Why / what is missing |
|---|---|---|
| Website visit → sign-up | No | Web rotates the anon id at sign-in (TRACK-6); no `page_viewed`, UTM or referrer |
| Sign-ups per day | Yes, as a count | `user_signed_up` rows, but with no user id (TRACK-2); platform only in `props.client_platform` |
| Sign-up → first check | Only for users with a profile | TRACK-2. Works server-side (`api_request`) for all five clients for that subset |
| First check → accepted fix | Web, Android, iOS only, subset | Desktop and Extension send nothing (TRACK-7) |
| Accept rate, rules vs AI | No | TRACK-9 |
| Return on day 2–7, weekly retention | Only for users with a profile | TRACK-2; also needs the snapshot job (TRACK-3) |
| Hit the limit | Partly | Server `word_limit_reached` exists (at most one per user per minute); linked to a user only with a profile |
| Saw the paywall → picked a plan | Partly | `paywall_viewed` on web/Android/iOS; `plan_selected` web only; then the trail ends |
| Upgrade, pay, decline, renew, cancel | No | No billing provider. An admin tier change emits no event; add `plan_changed` server event now |
| Errors per client | Partly | `error_shown` on web/Android/iOS with gaps (profile, document, deletion errors); none on Desktop/Extension; server 5xx by feature only, not by client (TRACK-11) |
| Crashes per client | Android only | Crashlytics on Android; no crash reporting on iOS, Desktop, Extension, web |
| AI failures | Wrong number | TRACK-4, TRACK-5 |
| Latency | Rough | Server-side only, mixed (TRACK-16); no client-side "time to suggestions" |
| AI cost | No | Tokens not in events (TRACK-11) |
| Bot signals, IP, sign-in history | No | `SAFETY_SINK` is not set in production, so `safety.requests` / `signins` are not written; the `risk` aggregate will fail on every run and make the job exit 1 |
| Where users are (IP country) | Unknown | Depends on the GeoIP files being in the production image (not verified) |

Missing events to add: `check_completed`, `page_viewed` (+ first-touch UTM, referrer host), a
consented identity-link event at sign-in, `plan_changed` (server), `client_error`/crash events for
iOS, Desktop, Extension and web, `instant_check_ran`, `account_deleted` (allow-list), suggestion
props `source`/`rule_id`/`error_type`, `api_request` props `client_platform`/tokens/`fallback_used`.

---

## All findings by severity

| # | Severity | Status | Title |
|---|---|---|---|
| TRACK-1 | High | CONFIRMED | Failed BigQuery writes drop events with no signal in production |
| TRACK-2 | High | CONFIRMED / share PLAUSIBLE | No profile → no user id; nothing creates a profile; user-level analytics cover a small subset |
| TRACK-3 | High | CONFIRMED | Erasure retry, feedback-text retention, snapshot and aggregate jobs never run |
| TRACK-4 | High | CONFIRMED | "AI failures" counts all refusals and double counts real failures |
| TRACK-6 | High | CONFIRMED | Web funnel cannot join visitor to account; visit counted twice |
| TRACK-9 | High | CONFIRMED | Accept rate wrong (fixes ÷ checks); rules-vs-AI accept rates always empty |
| TRACK-5 | Medium | CONFIRMED | Provider failing behind a fallback is not in analytics events |
| TRACK-7 | Medium | CONFIRMED | Desktop and Extension send no events |
| TRACK-8 | Medium | CONFIRMED | One unknown event name drops the batch; Android sends `account_deleted` |
| TRACK-10 | Medium | CONFIRMED / effect PLAUSIBLE | Rules vs AI can mislead decisions about Tibetan rules |
| TRACK-11 | Medium | CONFIRMED | Cost shows $0; platform always "server" |
| TRACK-12 | Medium | CONFIRMED | Android: permanent install id, under-18 to third parties, Crashlytics without consent |
| TRACK-13 | Medium | CONFIRMED / frequency PLAUSIBLE | Expired or missing token bypasses the "no id" rule |
| TRACK-14 | Medium | CONFIRMED | Events share the per-IP API rate limit |
| TRACK-15 | Medium | CONFIRMED (iOS lines not re-checked) | Same action measured differently per client; props silently nulled |
| TRACK-16 | Low | CONFIRMED | Latency and activity metrics mix unlike things; UTC days |
| TRACK-17 | Low | CONFIRMED | `words_charged` never set; feedback comment for minors; `group_id`; anonymous rows not erased |

None of these was listed in `docs/audits/FULL-AUDIT-2026-11-17.md` (searched for scheduler, erasure,
anon id, dropped events); most of the code is newer than that audit.

## Checked and found fine

- No user-typed text in events: prop values must match `^[A-Za-z0-9_.:/+-]{1,64}$` or become null, keys are limited, 20 props, no nesting (`events.schema.ts`); server events build props from codes. No client call site passes text, an error message or a document title. The Extension and Android keyboard do not send host page or app names.
- Ingest limits: 64 KB body, 50 events a batch, strict schema, own rate limit and daily caps per IP, per user and global.
- Client clock: `ts` is kept unless more than 24 h off; `received_at` is the server time; both stored.
- Duplicates: client `eventId` becomes the BigQuery `insertId`; retries reuse it. Server events get a fresh id.
- Consent on the server's main path: with a valid token and no consent / under 18 / no profile, `user_id`, `anon_id`, `session_id`, device, `request_id`, age group, stated country, IP region and city are dropped, for client events, `api_request`, refusal events, feedback and `check_results`. The raw IP is never in the analytics dataset.
- `users_daily` writes no-consent accounts without uid, dates or profile answers and with word buckets; aggregates read only the newest snapshot, so an older row cannot bring a uid back.
- Logs: the app logger is silent in production, so no uid, email or text reaches Heroku logs or New Relic logs. New Relic custom events carry model names and error codes only. New Relic excludes request parameters and auth headers.
- Web: ids reset on sign-in, sign-out and consent off; Global Privacy Control honoured for signed-out visitors; no third-party analytics on the website.
- iOS (from the helper pass): ids reset on sign-out; consent and age checked on the client; no third-party analytics SDK.
- Rules vs AI offsets: both sides use UTF-16 offsets into the text the client sent; the capture never delays or fails the answer; rows carry no text.
- Shutdown: `SIGTERM` flushes both queues before exit.
- Aggregation SQL safety: fixed SQL, values as parameters, table allow-list, bytes cap, recent partitions only. The retention screen hides weeks that have not started. Stale or missing tables are reported as `stale: true`.
- Feedback request metadata is taken from the server's record only for the same user.

## Not checked

- Anything in production: whether the `analytics` dataset exists, whether rows are arriving, real table schemas, volumes, the share of users with a profile, whether GeoIP files are in the image.
- The `Analytics/` dashboard front end against `contract.ts` (I read the backend response builders only).
- `health.ts` and `risk.ts` scoring maths, `stats.ts`, the staff login and the text-reader route (security area).
- iOS call sites line by line; Amplitude's default auto-capture on Android; what Firebase Analytics collects by default once enabled.
- The v1 `/grammar/check` and `/try/grammar` capture call sites (I read the v2 controller and the shared capture).
- Whether BigQuery refuses the erasure `DELETE` in practice for this table (taken from the code's own comment and BigQuery's documented streaming-buffer rule).
- Store listings and the privacy policy text against what is collected.
- New Relic transaction and error traces for ids in URLs or error messages; the New Relic alert set-up.

---

## Appendix — event inventory

Flags: **N** = named or shaped differently per client; **M** = missing on clients that have the action;
**2** = can fire twice; **B** = fires before the action succeeds; **U** = defined but never sent;
**T** = type/unit differs; **X** = value lost on the server (fails the token pattern).
Desktop and Extension send no events at all, so every row is "M" for them and that is not repeated.
iOS lines come from the helper pass and were not re-checked.

### Client events (`POST /v1/events`)

| Event | Web | Android | iOS | Props | When fired | Flags |
|---|---|---|---|---|---|---|
| `app_opened` | yes | yes | yes | `cold_start` bool | web: first screen after sign-in state known; Android: each foreground; iOS: each `.active` | N |
| `screen_viewed` | yes | yes | yes (6 screens) | `from`; `screen` | route change; iOS on every appear, not de-duplicated | N, 2 (iOS) |
| `cta_clicked` | yes | – | – | `cta`, `location` | click on `data-cta` element | web only by nature |
| `signup_started` | yes (email create mode only) | yes | yes | – | switching to "create account" | M (Google sign-ups never send it), B |
| `onboarding_age_selected` | – | – | – | – | – | U |
| `profile_updated` | yes | yes | yes | `fields` | after save | X (comma-joined on web/iOS → null), N (Android one field) |
| `check_requested` | yes | yes | yes | `trigger`, `language`, `text_chars` | before the request | B, T (`text_chars` UTF-16 vs graphemes), N (`trigger` values) |
| `suggestion_shown` | yes | yes | yes | `count`, `language` | after an AI answer with count > 0; not for instant rules or cached | N (one event per check, see TRACK-9), no `source` |
| `suggestion_accepted` | yes | yes | yes | `type`, `language`; web also `source: rules`, `bulk` | per accepted fix | N (`type` not `error_type`; iOS raw model type; `source` web only) |
| `suggestion_rejected` | yes | yes | yes | as accepted | per dismissed fix | 2 (web, Android: inside a state updater) |
| `tone_selected` | yes | yes | yes | `tone` | on tap | – |
| `humanize_voice_selected` | yes | yes | yes | `voice` | on select | – |
| `translate_pair_selected` | yes | yes | yes | `source`, `target` | on change | X (Android "chinese (traditional)"), N (iOS source always `auto`) |
| `text_copied` | yes | yes (translation only) | yes (translation only) | `feature` | on click, before the copy resolves | M (partly) |
| `document_created` | yes | yes | – | – | web before success, Android after | N, B (web) |
| `document_opened` | yes | yes | – | – | web before success, Android after | N, B (web) |
| `document_exported` | yes | – | – | `format` | after download click | M |
| `assistant_pill_shown` / `_opened` | – | yes | – | – | pill shown / tapped | Android only by nature; high volume |
| `assistant_sheet_action` | – | yes | – | `action` | in the assistant sheet | Android only |
| `assistant_permission_granted` | – | yes | – | `permission` | on resume after the setting flips | Android only |
| `keyboard_enabled` | – | – | yes | – | once | M (Android) |
| `keyboard_opened` | – | yes | yes | – | at most every 10 min | – |
| `keyboard_action` | – | yes (`open_panel`) | yes (`check`/`rewrite`/`humanize`/`translate`) | `action` | Android before the blocker check | N, B |
| `ui_language_changed` | yes | yes | yes | `from`, `to` | on change (Android/iOS before save) | B |
| `writing_language_selected` | yes | – | yes | `language` | web on click; iOS on any script change | M (Android), N |
| `paywall_viewed` | yes | yes | yes | `trigger` (`limit`/`menu`/`feature`/`landing`) | web: pricing 30 % visible; apps: before opening the pricing URL | N |
| `plan_selected` | yes | – | – | `plan`, `period` | link click; nothing follows | M |
| `purchase_started` | – | – | – | – | – | U (no billing) |
| `purchase_failed` | – | – | – | – | – | U (no billing; read by the health score) |
| `free_try_used` / `free_try_limit_hit` | yes | – | – | `tool` | after success / after the limit error | web only by nature |
| `feedback_prompt_shown` / `_opened` / `_dismissed` | yes | yes | yes | `feature`, `entry` | prompt de-duplicated | – |
| `sign_in_method_selected` | yes | yes | yes | `method` | before the auth call; Android also on invalid submits | B |
| `error_shown` | yes | yes | yes | `code` (+ `screen`) | after a failure | 2 (web selection popup: every re-render), N (iOS sign-in always `auth`), M (profile, document, deletion errors) |
| `account_deleted` | – | yes | – | – | after deletion | **not in the allow-list → batch rejected** (TRACK-8) |
| `purchase_completed`, `client_error`, `page_viewed`, `instant_check_ran` | – | – | – | – | – | read by SQL or named in the plan, never sent, not in the allow-list |

Batch fields: `platform`, `anonId`, `sessionId`, `appVersion`, `osVersion`, `deviceModel`, `locale`;
`clientTz` is accepted but no client sends it. Web: queue in memory (500), flush at 20 events / 10 s /
page hide, one instant retry, then drop. Android and iOS: the same shape (Android retries once after
2 s). No client keeps the queue across a restart.

Third parties: Android also sends to Firebase Analytics and Amplitude (behind the consent switch) and
Crashlytics (always). Web, iOS, Desktop, Extension: none.

### Server events

| Event | Where emitted | Props | When | Notes |
|---|---|---|---|---|
| `user_signed_up` / `user_logged_in` | `modules/auth/auth.service.ts:136-152` | `provider`, `client_platform`, `client_version` | after login, by "created = last seen" | never has a user id at sign-up (TRACK-2); `platform` column = `server` |
| `api_request` | `middleware/analytics.middleware.ts` | `feature`, `path`, `status`, `ok`, `fallback`, `latency_ms`, `text_chars`, languages, `tone`, `voice`, `model`, `provider`, `words_charged`, `fix_count`, `engine`, `cache_hit`, `signed_in` | after every POST to grammar, tone, translation, humanize, content, try (any status) | no `client_platform`, tokens or error code (TRACK-4, TRACK-11); not emitted when the general rate limiter refuses |
| `word_limit_reached` | `middleware/server-events.middleware.ts` | `area`, `scope`, `plan` | 429 `WORD_LIMIT_REACHED`, at most once a minute per user or IP | – |
| `rate_limited` | same | `area`, `code` | any other 429, same throttle | – |
| `blocked_request` | same | `area`, `code` | 403 `ACCOUNT_SUSPENDED`, same throttle | – |
| `ai_failed` | same | `area`, `feature`, `error_code`, `answered_by_rules`, `provider`, `model` | AI_* error or rules fallback | not for a failure hidden by a fallback provider (TRACK-5) |
| `feedback_submitted` | `modules/feedback/feedback.router.ts:175-205` | `feedback_id`, `feature`, `rating`, `issues`, flags, `model`, `provider`, languages | after the feedback is stored | signed-out feedback is stored unlinkable (unlike signed-out client events) |
| `analytics_selftest` | `analytics.service.ts:311-327` | `note` | admin health check | – |

Other stores: `analytics.check_results` (one row per compared AI grammar check), `analytics.feedback`
(one row per feedback, written at once), `safety.requests` / `signins` / `texts` (off in production:
`SAFETY_SINK` unset).
