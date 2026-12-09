# Silent failures — audit 2026-11-27 (area: SILENT)

Reviewed at main `3fce69ba`, read-only. Question asked of every fallback, default and swallowed
error in the backend and of the clients' error paths: **if this breaks in production, who finds
out, and how fast?**

Inputs: `docs/audits/2026-11-27/raw/production-facts.md` (15 config vars set, no add-ons, one Eco
dyno), `docs/engineering/AI-PROVIDER-MONITORING.md`, the code. No production or outside service was
called, so everything about the *state* of production (budget spent, BigQuery contents, New Relic
alert set-up) is marked as not verified.

## The short version

The OpenRouter incident had three ingredients: a fallback that answers, a logger that prints
nothing in production, and no alert. Two of the three are still true for most of the backend:

1. **Production writes no logs.** `utils/logger.ts` is silent unless `NODE_ENV=development`. There
   are 75 `logger.error` / `logger.warn` call sites in `backend/src`; in production all of them
   print nothing. Only 5 fixed sentences can reach the Heroku log (`lifecycleLog`).
2. **New Relic gets two custom events** (`AiAnswer`, `AiFailure`) and HTTP status codes. Statuses
   401, 403, 404, 422 and 429 are excluded from its error list (`backend/newrelic.js:42`).
3. **Everything else that can fail has no signal at all**: the AI budget cap, the BigQuery writes,
   the scheduled jobs (which are not scheduled), the word-limit check, the content stream, the
   event contract with the apps.

The findings below are ordered by how much damage each can do before anyone notices.

---

## Findings

### SILENT-1 — A lifetime AI budget cap per provider turns English and Tibetan off, with no fallback and no alert

- Severity: High
- Status: CONFIRMED (code path). How much of the budget is already spent in production is NOT
  verified (it is in Firestore `ai_usage/*`).
- Where: `backend/src/repositories/ai-usage.repository.ts:59-92` (check; default limit `10.00` at
  :79), `:99-120` (spend only ever increments; nothing resets it),
  `backend/src/repositories/config.repository.ts:383-386` (`getAiBudgetLimitUsd()` returns the
  constant 10.00), `backend/src/providers/ai/usage-tracking.provider.ts:181` and `:218` (checked
  before every call), `backend/src/utils/ai-executor.ts:136-138` and `:269-270`
  (`isChainStopper`), `backend/newrelic.js:42` (429 ignored).
- What happens: every provider (`openrouter`, `gemini`) has one Firestore document with
  `budgetConsumedUsd` (a running total since the document was created, never reset) and
  `budgetLimitUsd` (10 USD unless someone raised it with `PATCH /admin/ai-usage/:provider/budget`).
  When the total passes the limit, `assertBudgetNotExceeded` throws `AI_BUDGET_EXCEEDED` (429).
  In the model chain this error is a "chain stopper": the chain stops at once, does **not** try
  Gemini (which has its own, separate budget and could answer), and does **not** call
  `recordAiFailure`. So the day the `openrouter` total reaches its limit:
  - every English grammar / tone / humanize and every Tibetan grammar / tone / humanize /
    translation request answers 429 "The service has reached its limit for now";
  - no `AiFailure` event, no `AiAnswer` event, no Heroku log line (the `logger.warn('AI budget
    exceeded')` is silent), and New Relic does not count 429 as an error;
  - alert 2 in AI-PROVIDER-MONITORING.md ("percentage not on OpenRouter") is computed over
    `AiAnswer` events; with none, it has nothing to evaluate and does not fire.
  The only traces are `ai_failed` / `api_request status=429` rows in BigQuery, which nobody watches
  (see SILENT-3) and users complaining.
  At the measured prices (about 0.16–0.24 USD per 1,000 checks) 10 USD is roughly 40,000–60,000
  checks per provider over the whole life of the app. It is a question of when, not if.
- Also: the check reads Firestore every 5 minutes. If that read fails, the raw error is thrown from
  `provider.invoke`, the chain records it as a failure *of the AI provider* (`AiFailure`,
  `errorCode=AI_PROVIDER_ERROR`) and every model in the chain fails the same way. A Firestore
  problem is then reported as an OpenRouter problem.
- Impact: full outage of the main features for all users, found only when users write in. The
  opposite of the OpenRouter incident: here the fallback exists and is deliberately skipped.
- Fix (in this order):
  1. `ai-usage.repository.ts`: make the cap a rolling one (per calendar month: key the counter by
     `YYYY-MM`, or store `budgetPeriod` and reset when it changes). A lifetime cap can only end in
     an outage.
  2. `ai-executor.ts`: when one provider's budget is spent, continue to the next step whose
     provider is different (Gemini) instead of stopping; stop only when every provider is over.
  3. `ai-monitor.ts`: record the refusal (`AiFailure` with `errorCode=AI_BUDGET_EXCEEDED`,
     `provider`) and print one fixed `lifecycleLog` sentence, like the "refused our account" line.
  4. Record `budgetConsumedUsd / budgetLimitUsd` as a New Relic event when the 5-minute cache
     refreshes, and alert at 80 %.
  5. If the Firestore read fails, keep the last known answer (fail open for 5 more minutes) instead
     of failing the model call.
- Test that would catch it: unit test "openrouter over budget → the chain answers from Gemini and
  an AiFailure with errorCode AI_BUDGET_EXCEEDED is recorded"; unit test "a new month resets the
  consumed total"; New Relic alert `budget used > 80 %`.
- Owner action today (cannot be done from code): look at `GET /admin/ai-usage` and compare
  `budgetConsumedUsd` with `budgetLimitUsd` for `openrouter` and `gemini`.

### SILENT-2 — No scheduler exists, so the retention, erasure-retry, snapshot and aggregate jobs never run

- Severity: High (privacy promises not kept; analytics dashboard has no data)
- Status: CONFIRMED (production has no add-ons; no workflow has a `schedule:` trigger; the three
  job files say "Heroku Scheduler"). Whether somebody runs them by hand is not verified.
- Where: `backend/src/jobs/retention.ts:4`, `backend/src/jobs/analytics-snapshot.ts:5`,
  `backend/src/jobs/analytics-aggregate.ts:5`, `backend/src/services/retention.service.ts`,
  `backend/src/modules/user/account.service.ts:69-77` and `:103-116`,
  `docs/privacy/RETENTION.md:47-50`, `docs/analytics/ANALYTICS-JOBS.md:10-11`.
- What happens:
  - **Feedback text is never removed.** RETENTION.md promises the text of a feedback record is
    nulled after 180 days in Firestore and BigQuery. Only `retentionService.run()` does that. It
    never runs. (Security audit 2026-11-04 DATA-11 "no retention" was fixed in code but is still
    open in production.)
  - **Deleted accounts keep their BigQuery rows.** `accountService.erase` deletes the user's rows
    from BigQuery; BigQuery refuses a DELETE that touches rows still in the streaming buffer, which
    is the normal case for a user who used the app in the last hour or so. The failure is caught,
    written to `pending_erasures` and the user is told the account is deleted. Only the retention
    job retries `pending_erasures`. It never runs, so those rows (events with the user id, feedback
    with text) stay for the 400-day partition life.
  - **Audit log entries older than 2 years** are never deleted (not urgent yet).
  - **`users_daily`, `identities` and every `agg_*` table are never built**, so every dashboard
    screen shows "Not computed yet" (see SILENT-12 and the switchboard).
- Impact: users who deleted their account still have identifiable rows in BigQuery; the privacy
  policy's retention statement is not true; the analytics work merged in #300–#318 produces nothing
  anyone can read.
- Fix: add the Heroku Scheduler add-on (free; the jobs run as one-off dynos and Eco dyno hours are
  used) with the three commands and times from ANALYTICS-JOBS.md and RETENTION.md, and run
  `node dist/jobs/retention.js --backfill` once. Because GitHub Actions is not usable for cron
  here, Scheduler is the simplest place. Then make the jobs prove they ran: at the end of each job
  write one row (`job`, `finished_at`, `ok`) to a small `analytics.job_runs` table or record a New
  Relic event `JobRun`.
- Test that would catch it: alert "no successful `retention` run in 36 h", "no `analytics-aggregate`
  run in 3 h", "any `pending_erasures` document older than 24 h". A unit test cannot catch a job
  that is never started.

### SILENT-3 — BigQuery writes can fail 100 % of the time and nothing shows it

- Severity: High (this is the OpenRouter incident's shape for tracking)
- Status: CONFIRMED that there is no signal. Whether writes are failing now is NOT verified.
- Where: `backend/src/analytics/analytics.service.ts:247-258` (events: failed batch is logged to
  the silent logger and dropped, not retried), `:202-213` (check_results), `:279-291` (feedback
  copy), `backend/src/modules/events/events.router.ts:91` (always 202),
  `backend/src/safety/safety.service.ts:200-209` (same pattern for the safety tables),
  `backend/src/analytics/bigquery.sink.ts:211-246` ("the dataset must exist already").
- What happens: `POST /v1/events` answers 202 before anything is written. Rows are queued in
  memory and written every 5 seconds. If the insert fails — dataset missing, the service account
  lost a role, a schema mismatch, a quota, one invalid row (a streaming insert with one bad row
  rejects the whole request, up to 500 events) — the batch is dropped and the only record is
  `logger.error('Analytics write failed; events dropped')`, which prints nothing in production.
  No counter, no New Relic event, no log line. In production 25 % of all requests are `/v1/events`
  and all of them return 202 whether or not a single row lands.
  The same is true of the feedback copy (Firestore keeps the original, so no data loss there) and
  of `check_results` (rules vs AI).
- Impact: funnels, retention, payments analysis and the rules-vs-AI comparison can be empty or
  partial for weeks without anyone knowing, then decisions are made on the gap.
- Fix: in `analytics.service.ts` `flush()` and `writeChecks()` and in `safety.service.ts`
  `flushTable()`: on success and on failure record a New Relic custom event `SinkWrite`
  `{ sink: 'analytics'|'safety', table, ok, rows }` (names and counts only), and on failure print
  one fixed `lifecycleLog('Analytics write to BigQuery failed', 'error')` at most once per 10
  minutes (same throttle as `ai-monitor.ts`). Keep dropping the batch (bounded memory is right),
  but count it.
- Test that would catch it: unit test "a sink that throws → a `SinkWrite ok=false` event is
  recorded"; alerts `SinkWrite WHERE ok IS FALSE > 0` and "no `SinkWrite ok=true` for 2 h while
  `/v1/events` transactions > 0". A daily probe: `POST /admin/analytics/selftest` (exists,
  `admin.router.ts:542`) and fail loudly when `ok` is false.

### SILENT-4 — Production keeps no record of why anything failed

- Severity: High
- Status: CONFIRMED for the logger. PLAUSIBLE for what New Relic keeps (the agent's behaviour for
  errors handled by an Express error middleware was not checked against the installed version).
- Where: `backend/src/utils/logger.ts:20-27` (`silent: !LOGGING_ENABLED`),
  `backend/src/middleware/error.middleware.ts:59-106` (unexpected errors: logged to the silent
  logger, answered as `INTERNAL_ERROR` 500), `backend/src/server.ts:122-125` (unhandled rejection:
  one fixed sentence, no cause), `backend/newrelic.js:40-43`.
- What happens: the privacy decision "the app writes no logs in production" was applied to the
  whole logger. So:
  - an unexpected exception (a bug) reaches `errorMiddleware`, which answers 500 and logs the
    stack to nothing. `newrelic.noticeError` is never called anywhere in `backend/src`, and because
    the error middleware handles the error, the agent most likely records only "HTTP 500" for the
    transaction: a count, with no message and no stack;
  - 44 `logger.error` and 31 `logger.warn` sites are dead in production. Many code comments and
    `.env.example` lines say "logged once" (missing GeoIP databases `safety/geo.ts:96`, invalid
    `SAFETY_TEXT_KEY` `safety/text-crypto.ts:59`, Redis errors `utils/cache.ts:161`, blocklist
    refresh failure, word-limit check failure, audit-log write failure
    `repositories/audit.repository.ts:28`, daily cap reached). None of them is logged;
  - 401, 403, 404, 422 and 429 are excluded from New Relic's error collector, so a wave of 401s
    (for example after `JWT_SECRET` changes), 422s (a client sending a body the server no longer
    accepts) or 429s (SILENT-1, rate limits hitting real users) does not raise the error rate.
- Impact: any new bug that returns 500 can be counted but not diagnosed without reproducing it
  locally; every "fail open" in this report is invisible for the same reason.
- Fix: keep the privacy rule (no user text, no ids) but stop being blind:
  1. `error.middleware.ts`, non-`AppError` branch: call `newrelic.noticeError` with a *new* Error
     carrying only `err.name`, the constructor name and the stack (stacks hold file names and
     lines, not user text; drop `err.message`, which can echo input), plus the route pattern.
  2. Add a small `opsSignal(name, attrs)` helper next to `ai-monitor.ts` (New Relic custom event
     `OpsSignal`, constant names and numbers only) and call it at each fail-open / dropped-write
     site listed in the inventory below instead of relying on `logger`.
  3. Remove 422 and 429 from `ignore_status_codes`, or alert on them by NRQL on `Transaction`
     (`httpResponseCode`), which still has them.
- Test that would catch it: unit test "an unexpected error in a route calls noticeError with no
  message text"; a lint rule or test that fails when a comment claims "logged once" on a path that
  only uses `logger`.

### SILENT-5 — A dead first-choice model inside OpenRouter is still hidden by the next model

- Severity: Medium (same class as the incident, smaller: latency, cost and quality drift, not
  the provider)
- Status: CONFIRMED (code and the documented alert queries). Whether the two alerts exist in New
  Relic is NOT verified.
- Where: `docs/engineering/AI-PROVIDER-MONITORING.md` (alert 1 and 2),
  `backend/src/utils/ai-monitor.ts:22` (`REFUSED_STATUSES = [401, 402, 403]`),
  `backend/src/config/models.ts:106` (Ling pinned to one host, `allow_fallbacks: false`).
- What happens: alert 1 fires only on 401 / 402 / 403. Alert 2 fires only when the answering
  *provider* is not `openrouter`. If the first model stops working for any other reason — its only
  pinned host drops it (this already happened once: "Novita stopped serving Ling"), the model id is
  retired (404), the host is slow and every call hits the 4-second attempt cap, or the model
  starts returning broken JSON — then `deepseek-v4-flash` answers every English request. Provider
  is still `openrouter`, nothing is "refused", so neither alert fires. Every request first pays for
  the failed attempt (up to the 4-second attempt cap when the cause is slowness), then runs on a
  model that costs about 3 to 4 times more per token (`ai.pricing.ts`), and the benchmarked quality
  no longer applies.
  The monitoring doc says alert 2 "also catches … a removed host"; that is only true if *all*
  OpenRouter models fail.
  Also: both alerts are silent when there are no events at all (agent down, license key wrong,
  budget stop of SILENT-1, dyno asleep). The doc's manual post-deploy check is the only guard.
- Fix: add two NRQL conditions (and correct the sentence in the doc):
  - first model not answering:
    `SELECT percentage(count(*), WHERE fallbackUsed IS TRUE) FROM AiAnswer WHERE language IN ('en','bo') FACET language`
    above 20 % for 30 minutes;
  - failures by model: `SELECT count(*) FROM AiFailure FACET model, errorCode` above a small number
    in 30 minutes;
  - loss of signal: with the probe of SILENT-6 running every 15 minutes, "no `AiAnswer` in 45
    minutes" is critical.
- Test that would catch it: the alerts above; in code, a test that the doc's NRQL attributes
  (`fallbackUsed`, `lastResort`, `provider`, `model`, `refused`) are exactly the ones
  `ai-monitor.ts` records (so a rename cannot silently break an alert).

### SILENT-6 — `/health`, the boot test and the deploy checks prove only that the process is listening

- Severity: Medium
- Status: CONFIRMED
- Where: `backend/src/app.ts:175-182` (`/health` returns a constant),
  `backend/src/server.ts:49-90` (every start-up task is `required: false`),
  `backend/src/providers/ai/ai.factory.ts:340-362` (`initAiProvider` builds an object and never
  calls a model), `.github/scripts/heroku.sh:120-121` (the boot test passes only the Firebase vars
  and the `AI_PROVIDER` key into the container; no `OPENROUTER_API_KEY`),
  `scripts/deploy-local/deploy-backend.ps1:47-54` (local deploy: `/health` = 200 is the whole check).
- What happens: the server starts listening first and initialises afterwards. If Firestore is
  unreachable, "Configuration initialization failed" is printed (one of the 5 lifecycle sentences)
  and the server keeps running half-working; `/health` still says `ok`. "AI Provider ready" only
  means a Gemini client object was constructed: a wrong key, a wrong option name (the cause of the
  3-week incident) or an OpenRouter account with no credit all pass. The CI boot test would catch
  a Firestore failure; the local deploy script (the one actually used while Actions is blocked)
  checks only `/health`. The check that would have caught the incident
  (`backend/scripts/check-ai-models.js`, and the two-sentence manual check) is a manual step in a
  document.
- Impact: a deploy that breaks AI, Firestore access or BigQuery is reported as "OK: /health is 200".
- Fix:
  1. Add `GET /health/deep` behind the admin key (or a separate probe secret), which reports
     `true/false` only for: Firestore read of `config/settings`; each provider key present; last
     successful model call per provider (timestamp kept in memory by `recordAiAnswer`); last
     successful BigQuery write (SILENT-3); budget headroom (SILENT-1); the switchboard (which
     optional features are on). No values, no model output.
  2. `scripts/deploy-local/deploy-backend.ps1`: after `/health`, run
     `backend/scripts/check-ai-models.js` on a one-off dyno (already documented) and fail the
     deploy when it exits 1; then call `/health/deep`.
  3. Run the same probe on a schedule (Heroku Scheduler, every 15 minutes: one English and one
     Tibetan sentence through `/v1/grammar/check-v2` with a test account, assert
     `meta.provider = openrouter`, the expected first model and no `fallback`).
- Test that would catch it: the scheduled probe itself; a unit test that `/health/deep` reports
  `firestore: false` when the config read throws.

### SILENT-7 — The Gemini last resort only works when OpenRouter fails fast; when OpenRouter is slow it gets 1.6–4.6 seconds

- Severity: Medium
- Status: CONFIRMED (arithmetic from the constants)
- Where: `backend/src/utils/ai-executor.ts:102-104` (`CHAIN_ATTEMPT_SHARE = 0.4`,
  `CHAIN_MIN_ATTEMPT_MS = 4000`, `CHAIN_MIN_START_MS = 1500`), `:161-165`, `:183-196`,
  `backend/src/utils/ai.error.ts:19-28` (`calcAiTimeout`).
- What happens: the whole chain shares one deadline counted from when the request arrived: 10 s
  for texts up to 100 characters, 12 s up to 500, 18 s up to 1,500, 25 s above. One attempt may
  use 40 % of it (at least 4 s). The plan is 3 calls (SILENT-17): model 1, model 2, Gemini. If
  OpenRouter does not refuse but hangs (network trouble, an overloaded host), the two OpenRouter
  attempts time out and Gemini is left with: 10 − 4 − 0.2 − 4 − 0.2 = **1.6 s** for a short text,
  2.0 s for a medium one, 3.2 s for a long paragraph and 4.6 s for the longest texts — less than a
  normal Gemini answer for those sizes. So in exactly the outage the last resort was built for,
  most requests end as 504 `AI_TIMEOUT`. (Not silent to users, but the design looks safer than it
  is, and nobody has seen it fail because the incident's 401s failed in milliseconds.)
- Fix: in `executeAiChain` reserve time for the last step: cap each earlier attempt at
  `(remaining − reserve) / attemptsLeftBeforeLast` with `reserve` about 40 % of the total (at least
  4 s), and skip straight to the last resort when an earlier step timed out and the same provider
  is next. Also remember per provider "timed out N times in the last minute" and start with the
  last resort while that is true (a small circuit breaker), so not every user pays 8 s first.
- Test that would catch it: unit test with fake timers "two OpenRouter models hang → the Gemini
  attempt gets at least 4 s and its answer is returned"; alert on `AiFailure WHERE errorCode =
  'AI_TIMEOUT'` by provider.

### SILENT-8 — A failed "Write" (content) stream is recorded as a success everywhere

- Severity: Medium
- Status: CONFIRMED
- Where: `backend/src/modules/content/content.controller.ts:62-76` (HTTP 200 is already sent; the
  failure travels as an SSE `error` event), `backend/src/middleware/server-events.middleware.ts:98-110`
  (reads the body only from `res.json`, which a stream never calls),
  `backend/src/middleware/analytics.middleware.ts:129` (`ok: status < 400 && fallback === null`),
  `backend/src/modules/content/content.service.ts` (calls the provider directly: no
  `recordAiAnswer` / `recordAiFailure`).
- What happens: Gemini is the only model for content. If it fails (bad key, quota, timeout, budget
  cap, no free AI slot), the user sees an error, but: the HTTP status is 200, so New Relic counts
  a success; the `api_request` event says `status: 200, ok: true`; no `ai_failed` event is written
  because the classifier never sees a body; no `AiFailure` event exists for content at all. The
  only trace is `words_charged: 0` on a 200. AI-PROVIDER-MONITORING.md says a content failure
  "reaches users as an error instead of being hidden": hidden from us it is.
- Impact: the Write feature can be down for every user and every dashboard shows it healthy.
- Fix: in `content.controller.ts` catch block set `res.locals.aiErrorCode = code` (the existing
  `AI_ERROR_CODE_LOCAL`) and in `server-events.middleware.ts` `classify` treat a set
  `aiErrorCode` as `ai_failed` even without a JSON body; in `analytics.middleware.ts` make `ok`
  false when `res.locals.wordQuotaAiFailed` is true. In `content.service.ts` call
  `recordAiAnswer` after the stream ends and `recordAiFailure` in the catch.
- Test that would catch it: integration test "content stream whose provider throws → one
  `ai_failed` event, `api_request.ok = false`, one `AiFailure`".

### SILENT-9 — Gemini calls retry by themselves inside our timeout, so a rate-limited or overloaded Gemini looks like "timeouts"

- Severity: Medium
- Status: PLAUSIBLE. The provider is built without `maxRetries`
  (`backend/src/providers/ai/gemini.provider.ts:23-28`; the OpenRouter provider sets
  `maxRetries: 0` on purpose, `openrouter.provider.ts`). LangChain's default is 6 retries with
  growing waits for errors such as 429 and 503. `node_modules` is not present in this worktree, so
  the default of the installed `@langchain/core` / `@langchain/google-genai` was not read.
- What happens: Gemini is the model for other languages, translation from non-Tibetan text and
  content, and the last resort for English and Tibetan. On 429 (rate or quota) or 503 the library
  waits and retries silently until our own timeout aborts it. We then record
  `AiFailure errorCode=AI_TIMEOUT` with no `httpStatus`, and the user is told "That took too
  long". The real cause (quota exhausted, free-tier limit, overload) never appears in any signal,
  and "attempts: 1" in `AiAnswer` can hide several billed calls.
- Fix: `gemini.provider.ts`: pass `maxRetries: 0` (the chain and the user's retry are the retry
  policy), exactly as the OpenRouter provider does. Same for `anthropic.provider.ts` and
  `openai.provider.ts` if they are kept.
- Test that would catch it: unit test that the Gemini model is constructed with `maxRetries: 0`;
  a mocked 429 produces `AiFailure` with `errorCode = AI_QUOTA_EXCEEDED` and `httpStatus = 429`
  within one call.

### SILENT-10 — `REDIS_URL` is not set: the AI answer cache is off and every limit lives in one dyno's memory

- Severity: Medium (money and abuse limits; nothing crashes)
- Status: CONFIRMED
- Where: `backend/src/utils/cache.ts:119-131` (`initCache` returns when `REDIS_URL` is missing;
  also when `CACHE_KEY_SECRET` is missing — both are unset), `:234-239` (`cacheGet` counts a miss),
  `backend/src/utils/shared-counter.ts:38-50` and `:66-82` (memory fallback),
  `backend/src/middleware/rateLimit.middleware.ts`, `backend/src/modules/try/try.router.ts:30-31`
  and `:58-67`, `backend/src/middleware/write-caps.middleware.ts`, `.github/README.md:52` (still
  lists `REDIS_URL` as synced production config).
- What silently degrades:
  - **Answer cache: off.** No grammar or translation answer is ever reused; every repeated check
    is a paid model call. `meta.cached` is always false and `cache_hit` in analytics is always
    false, which reads like "no repeats" rather than "no cache". The start-up line "Cache ready"
    is printed anyway (the task returns without error), so the boot output says the cache is fine.
    The hit/miss counters (`getCacheMetrics`) are never read by anything.
  - **Rate limits and daily caps: per process, reset on every restart.** Per-IP and per-user rate
    limits, the free-try limit (5 per visitor per day, 1,000 site-wide per day), the events and
    feedback daily caps and the staff dashboard limits are counted in memory. An Eco dyno restarts
    on every deploy (4 deploys in the last 2 days), every config change, once a day by Heroku and
    after sleeping. "Per day" therefore means "since the last restart". With one dyno the limits
    still work between restarts.
  - Not affected: word quotas and plans (Firestore), sign-in sessions (JWT), in-flight
    de-duplication of identical requests (memory, fine on one dyno).
- Impact: higher model spend than planned for; the site-wide free-try ceiling is softer than its
  number; if a second dyno is ever added every limit doubles without notice.
- Fix: decide and write it down. Either set `REDIS_URL` and `CACHE_KEY_SECRET` (the code is ready
  and refuses to cache without the secret), or delete the stale claim in `.github/README.md` and
  make `initCache` report the truth: `lifecycleLog('Cache off: REDIS_URL not set')` instead of
  "Cache ready". Add the state to `/health/deep`.
- Test that would catch it: unit test that boot prints "Cache off" (not "Cache ready") without
  `REDIS_URL`; New Relic event with cache hits/misses so a 0 % hit rate is visible.

### SILENT-11 — `/admin/config` accepts and stores settings that nothing reads; "reset" deletes the word limits

- Severity: Medium
- Status: CONFIRMED (searched every reader of `configRepository`)
- Where: `backend/src/config/schema.ts:9-34`, `backend/src/repositories/config.repository.ts:305-360`,
  `backend/src/modules/admin/admin.router.ts:104-146`. Readers of the config: only
  `getDefaultTier`, `getTokenLimitsForTier`, `getTokenMultiplier`, `getWordLimits`
  (`services/access.service.ts`, `repositories/token-quota.repository.ts`,
  `utils/token-estimator.ts`, `analytics/snapshot/firestore-user-source.ts`).
- What happens: `PATCH /admin/config` validates, stores and returns `ai` (provider, model,
  temperature…), `limits` (daily quota, max text length…), `features` (`grammar.enabled`,
  `tone.enabled`…) and `rateLimits`. No request path reads any of them. An admin who sets
  `features.content.enabled = false` to stop a feature during an incident, or lowers a rate limit,
  gets `success: true` and the new value echoed back, and nothing changes.
  `POST /admin/config/reset` writes the default document without merge: it removes any custom
  `wordLimits` (the real plan limits) and sets the token tiers back to defaults, with no warning.
  Related: `GET /admin/token-usage` and `GET /admin/users/:uid/quota` report token counters that
  nothing updates any more (`req.tokenReservation` is always undefined,
  `middleware/word-quota.middleware.ts:44-48`), so they show old or zero usage as if it were
  current.
- Impact: the kill switches an operator would reach for in an incident do not exist; a reset can
  change every user's plan limits.
- Fix: remove `ai`, `limits`, `features`, `rateLimits` from the schema, the validation and the
  Firestore document (or wire the ones that are wanted, starting with `features.*.enabled` as a
  real kill switch in each router); make `reset` keep `wordLimits` unless asked; remove or relabel
  the token-usage admin routes.
- Test that would catch it: test "features.grammar.enabled=false → POST /v1/grammar/check-v2
  answers 503 FEATURE_DISABLED" (fails today); test "reset keeps wordLimits".

### SILENT-12 — Server events cannot tell which app made a request; Desktop and Extension are invisible in analytics

- Severity: Medium (broken tracking)
- Status: CONFIRMED (no file outside `backend/` contains `X-Client-Platform`, `X-Client-Version` or
  `X-Client-TZ`; no file in `Desktop/` or `Extension/` calls `/v1/events`)
- Where: `backend/src/safety/request-context.ts:62-80` (reads the headers),
  `backend/src/analytics/analytics.service.ts:179` (`platform ?? 'server'`),
  `backend/src/middleware/analytics.middleware.ts:119-147`,
  `backend/src/modules/grammar/rules-vs-ai.capture.ts:205` (`platform: null`), `backend/src/app.ts:107`
  (CORS allows the headers).
- What happens: the backend was prepared to read three client headers, and CORS allows them, but
  no client sends them. So every `api_request`, `ai_failed`, `rate_limited` and
  `word_limit_reached` row has `platform = 'server'` and no app version, and every
  `check_results` row has `platform = NULL`. Web, Android and iOS send client events with their
  platform, so sessions can be counted there; Desktop and the browser extension send no client
  events at all, so their only trace is server rows that look like every other app's.
- Impact: "which app is failing / slow / growing" cannot be answered from the data; a broken app
  release (for example an extension build that gets 422 on every check) cannot be seen as such.
- Fix: send `X-Client-Platform` and `X-Client-Version` (and `X-Client-TZ` where cheap) from every
  client's one API module (`Web/landing/src/lib/api-client.ts`, `Extension/src/bg/api.ts`,
  `Desktop/src-tauri/src/api.rs`, the Android OkHttp interceptor, iOS `APIClient.swift`); in
  `analytics.middleware.ts` and `server-events.middleware.ts` pass `platform` and `app_version`
  from `requestContext(req)` into `analytics.track`; in `rules-vs-ai.capture.ts` fill `platform`.
- Test that would catch it: backend test "api_request carries the platform header"; one test per
  client that its request builder sets the header; dashboard check "share of api_request rows with
  platform = server" (should be near 0).

### SILENT-13 — One unknown event name makes the server reject the whole batch, and the apps then drop it without a trace

- Severity: Medium
- Status: CONFIRMED
- Where: `backend/src/modules/events/events.schema.ts:26-38` (`event: z.enum(CLIENT_EVENTS)`,
  strict objects), `backend/src/analytics/event-names.ts:10-60`,
  `Android/YiglyChecker/app/src/main/java/com/kharagedition/yiglychecker/presentation/screens/profile/ProfileViewModel.kt:264`
  (`Analytics.track("account_deleted", …)` — not in the list),
  `Android/.../data/analytics/EventTracker.kt` (`flushNow`: retry once, then drop),
  `Web/landing/src/lib/analytics.ts:303` (a 4xx other than 429 counts as sent),
  `backend/newrelic.js:42` (422 ignored).
- What happens: a batch holds up to 50 events. If one of them has a name the deployed backend does
  not know, validation answers 422 for the whole batch. Android retries once and drops all of it;
  the website treats the 422 as success and drops it; the server logs the validation error to the
  silent logger and New Relic ignores 422. Today the one confirmed case is Android's
  `account_deleted` (it takes the user's last batch with it). The larger risk is ordering: any
  client release that ships a new event name before the backend that knows it (or after a backend
  rollback) loses most of its analytics, silently. Android's event names are free strings, so the
  compiler does not help (iOS and web use a fixed list).
- Fix: in `events.schema.ts` accept the batch and drop unknown events one by one (parse each event
  with `safeParse`, keep the valid ones, answer `202 { accepted, rejected }`), and record the
  number rejected as a signal (SILENT-4's `opsSignal`). Add `account_deleted` to `CLIENT_EVENTS`
  or remove the call. In Android make event names an enum generated from, or tested against, the
  same list.
- Test that would catch it: backend test "a batch with one unknown event stores the other 49 and
  answers 202 with rejected: 1"; a contract test in each client comparing its event names with
  `event-names.ts` (a shared JSON list in `shared/` would serve all of them).

### SILENT-14 — When Firestore cannot be read, the word limit is skipped and paying users are treated as Free; nobody is told

- Severity: Medium
- Status: CONFIRMED
- Where: `backend/src/middleware/word-quota.middleware.ts:199-225` (fails open, `:224`),
  `:236-246` (refund and late charge failures are swallowed),
  `backend/src/services/access.service.ts:57-70` (failure → free defaults, `:64`),
  `backend/src/middleware/blocklist.middleware.ts` (fails open until the first successful load),
  `backend/src/analytics/user-context.ts` (failure → `consent: false`).
- What happens: these are four reasonable "do not lock users out" decisions, each with only a
  silent log line:
  - word limit check throws → the request runs unchecked; the words are charged afterwards, and if
    that write fails too, they are never charged;
  - a failed refund after a failed AI call → the user paid words for nothing;
  - plan lookup throws → `resolveAccess({ userTier: 'free' })`: a Premium user gets Free limits
    for that request ("text too long for your plan", "word limit reached", clarity and selection
    assist refused), with no hint that it was our fault;
  - blocklist unreadable since boot → suspended and deleted accounts are let through;
  - analytics user context fails → events are stored without user id (looks like consent off).
  One likely trigger besides an outage: a missing Firestore index or a permission change after a
  deploy, which fails every time, not once.
- Impact: unlimited free AI use, or paying users refused, for as long as the condition lasts.
- Fix: keep the behaviour, add the signal: call `opsSignal('word_limit_fail_open')`,
  `('access_fallback_free')`, `('word_refund_failed')`, `('blocklist_fail_open')` at those four
  places (constant names, a count; no uid), and alert on any of them above a handful per 10
  minutes. For the plan lookup, prefer the user's last known access (the 30-second cache entry,
  kept for up to an hour on error) over Free defaults.
- Test that would catch it: unit tests that each fail-open path records its signal; a test that a
  Premium user with a cached plan keeps it when the next Firestore read throws.

### SILENT-15 — `OPENAI_API_KEY` is live in production, used by nothing, and was the key sent to OpenRouter during the incident

- Severity: Medium
- Status: CONFIRMED (config: `OPENAI_API_KEY` set, 164 characters; code: no production path builds
  an OpenAI model — `TASK_MODEL_DEFAULTS` is Gemini for every task and both chains are
  OpenRouter + Gemini; the incident's cause is written at
  `backend/src/providers/ai/openrouter.provider.ts:44-46`)
- What happens: from 5 to 26 November the OpenRouter client was built with an option name the
  library ignored, so the library fell back to the `OPENAI_API_KEY` environment variable and sent
  it to openrouter.ai as the bearer token on every call (hence the 401s). So that OpenAI key has
  been disclosed to a third party for three weeks. It is still set, although nothing uses it, and
  as long as it is in the environment the same silent substitution can happen again in any code
  that builds a `ChatOpenAI` with a missing or misspelled key option.
  `AI_PROVIDER=gemini` and `OPENAI_MODEL=gpt-5-nano` are stale too: see the switchboard. They
  cannot route traffic to a costly model as the code stands (`OPENAI_MODEL` is only read when
  `AI_PROVIDER=openai`, and even then no task uses the default provider), but they read as if
  they did, and `.env.example` still says "by default, all tasks use gpt-5-nano".
- Fix (owner, in the provider dashboards and Heroku — not from code): revoke that OpenAI key and
  remove `OPENAI_API_KEY` and `OPENAI_MODEL` from Heroku and from the GitHub secrets that
  `sync-heroku-config.yml` pushes. In code: remove `OPENAI_MODEL` / `OPENAI_API_KEY` from
  `sync-heroku-config.yml`, and in `openrouter.provider.ts` add a guard that the constructed
  client's key is the OpenRouter one. Correct the `.env.example` comments.
- Test that would catch it: unit test "with `OPENAI_API_KEY` set and `OPENROUTER_API_KEY` set, the
  OpenRouter client's Authorization uses the OpenRouter key" (assert on the client's
  configuration, no network).

### SILENT-16 — `POST /v1/grammar/quick` answers `isCorrect: true` for English text it never read

- Severity: Low today (no shipped client calls it; one call is in the production log sample)
- Status: CONFIRMED
- Where: `backend/src/modules/grammar/quick.service.ts:118-146`,
  `backend/src/modules/grammar/grammar-v2.controller.ts` (`quick` returns only `result`; `checked`
  is "not part of the JSON answer"), `backend/src/config/env.ts:80` (`QUICK_ENGLISH_ENABLED`
  default false; unset in production).
- What happens: with English rules off (production), an English text sent to `/quick` gets
  `200 { isCorrect: true, corrections: [], language: 'unknown', engine: 'rules' }`. The internal
  `checked = false` flag, which exists exactly to say "nothing was read", is dropped before the
  answer. Any client that adopts the endpoint as documented ("the quick check") shows "all
  correct" for unchecked English. The AI-down fallback in `/check-v2` does use `checked`
  correctly.
- Fix: include `checked` (or `read: { tibetan, english }`) in the JSON answer, and set
  `isCorrect` to `null`/omit it when `checked` is false.
- Test that would catch it: "English text, English rules off → answer has checked: false and no
  isCorrect: true".

### SILENT-17 — The chains in the config and docs are longer than the chains that run

- Severity: Low
- Status: CONFIRMED
- Where: `backend/src/config/models.ts:187-191` and `:212-217`,
  `backend/src/utils/ai-executor.ts:112` and `:129-133` (`MAX_CALLS_PER_REQUEST = 3`; the plan
  keeps the first two calls and the chain's last step).
- What happens: with a Gemini key present (production) the calls that can happen are, English:
  `ling-3.0-flash` → `deepseek-v4-flash` (once, not twice) → `gemini-2.5-flash-lite`;
  Tibetan: `deepseek-v4.1-flash-1017` → `deepseek-v4.1-flash` → `gemini-2.5-flash-lite`.
  `deepseek-v4.1-flash` ("best quality, final fallback") is never called for English and
  `tencent/hy3` is never called at all, yet both are documented as steps, priced, pinned to hosts
  and checked by `check-ai-models.js` (a billed call each time). Anyone reasoning about resilience
  from `models.ts` or `.env.example` counts two fallbacks that do not exist.
- Fix: make the declared chains equal the real ones (remove the unreachable steps and the second
  attempt), or raise the cap to cover them; either way add a test that `planChainCalls(chain)`
  equals the chain for both languages.
- Test that would catch it: that test.

### SILENT-18 — New Relic details: an unused account id, no flush on shutdown, alerts that cannot see silence

- Severity: Low
- Status: CONFIRMED (code); the New Relic account itself was not looked at
- Where: `backend/src/config/env.ts:95`, `backend/newrelic.js`, `backend/src/server.ts:94-118`,
  `.github/workflows/sync-heroku-config.yml:54`.
- What happens:
  - `NEW_RELIC_ACCOUNT_ID` is declared in the env schema and synced to Heroku, and **nothing reads
    it** (not the agent config, not any script). Its production value is 36 characters long; a New
    Relic account id is a short number, so the value is something else (36 characters is the
    length of a UUID). It does no harm to the running app, but it is a wrong value in a slot
    someone will one day trust (for a dashboard link or an API call).
  - On SIGTERM (every deploy, every Eco sleep) analytics and safety queues are flushed but the New
    Relic agent is not (`newrelic.shutdown({ collectPendingData: true })` is never called), so the
    last harvest period of `AiAnswer` / `AiFailure` events before each restart is lost. Small, but
    restarts are exactly when things break.
  - `application_logging.forwarding` is enabled for a logger that is silent; it forwards nothing.
- Fix: remove `NEW_RELIC_ACCOUNT_ID` from `env.ts`, `.env.example` and the sync workflow (or put
  the real number in and use it); call the agent's shutdown in `server.ts` `shutdown()` before
  `process.exit`.
- Test that would catch it: none needed for the id; a unit test that `shutdown()` calls the agent.

### SILENT-19 — GeoIP: a failed download ships an image without location data, and the 137 MB database loads on a 512 MB dyno either way

- Severity: Low
- Status: CONFIRMED (code); PLAUSIBLE (memory pressure in production was not measured here)
- Where: `backend/scripts/fetch-geoip.sh:47-52` (a failed download only warns unless
  `GEOIP_REQUIRED=1`; the Dockerfile default is 0), `backend/src/safety/geo.ts:95-100` (the
  warning goes to the silent logger), `backend/src/server.ts:146` (`geo.load()` runs always),
  `backend/src/config/env.ts:154` (`GEOIP_LOCATION` default `city`).
- What happens: (a) if db-ip.com is unreachable during a build, the image is released without the
  databases and every `ip_country` / `ip_region` / `ip_city` is null from then on. The only notice
  is one line in the build output and a silent `logger.warn`. Country breakdowns quietly become
  "unknown". (b) The City database (about 137 MB in memory, measured by the team) is loaded at
  every boot although the safety layer that needs city precision is off (`SAFETY_SINK` unset); the
  analytics events only use country, region and city for consenting users. The Eco dyno has
  512 MB for Node, New Relic, Firebase, BigQuery, LangChain and this. If memory runs over, Heroku
  logs R14 and the app swaps and slows; with no log drain that is invisible too. `GEOIP_LOCATION`
  is not in `.env.example`, so the cheaper `country` setting is easy to miss.
- Fix: build production images with `GEOIP_REQUIRED=1` (in `deploy-backend.ps1` and the deploy
  workflow); print a fixed lifecycle line when the databases are missing; set
  `GEOIP_LOCATION=country` in production until the safety sink is turned on; add the variable to
  `.env.example`. Add a New Relic alert on the process's memory (near 450 MB).
- Test that would catch it: `/health/deep` reports `geo: loaded`; alert "share of events with
  ip_country null > 50 %".

---

## Inventory: every fallback, default and swallowed error found in `backend/src`

"Signal" = what reaches a human in production today. "none" means a silent `logger` call only.

| # | Where | What happens on failure | Signal today | Finding |
|---|---|---|---|---|
| 1 | `utils/ai-executor.ts` chain | next model answers | `AiFailure`/`AiAnswer`; alerts only on 401/402/403 and on provider | SILENT-5 |
| 2 | `utils/ai-executor.ts` budget stop | 429, chain stops, no fallback | none | SILENT-1 |
| 3 | `utils/ai-executor.ts` single-model path (other languages, non-Tibetan translation) | error to user (the `FALLBACK_MODEL` branch is dead: the primary is already Gemini) | `AiFailure`; 5xx in New Relic | fine |
| 4 | `modules/content/*` stream | SSE error after HTTP 200 | none | SILENT-8 |
| 5 | `modules/grammar/grammar-v2.controller.ts` rules fallback | Tibetan answered by rules, `fallback: 'rules'`, words refunded; English passes the error on | `ai_failed` event in BigQuery only | fine in design; depends on SILENT-3 |
| 6 | `providers/ai/usage-tracking.provider.ts` `recordUsage` fire-and-forget | spend not counted → budget cap under-counts | none | SILENT-1 |
| 7 | `providers/ai/ai.pricing.ts` unknown model → cost 0 | budget never grows for a model without a price entry | none | SILENT-1 |
| 8 | `providers/ai/gemini.provider.ts` library retries | hidden retries, seen as timeout | none | SILENT-9 |
| 9 | `utils/cache.ts` no Redis / Redis error | cache off, every call paid | none ("Cache ready" printed) | SILENT-10 |
| 10 | `utils/shared-counter.ts` no Redis | counts in memory, reset on restart | none | SILENT-10 |
| 11 | `analytics/analytics.service.ts` flush | batch dropped | none | SILENT-3 |
| 12 | `analytics/analytics.service.ts` `writeFeedback` | BigQuery copy missing (Firestore has it) | none | SILENT-3 |
| 13 | `safety/safety.service.ts` flush | rows dropped (sink is off in production) | none | SILENT-3 |
| 14 | `modules/grammar/rules-vs-ai.capture.ts` | comparison skipped (error, over 3 s, more than 4 running) | none; no count of skips | SILENT-3 |
| 15 | `middleware/word-quota.middleware.ts` | fail open; late charge / refund may fail | none | SILENT-14 |
| 16 | `services/access.service.ts` | Free defaults for a paying user | none | SILENT-14 |
| 17 | `middleware/blocklist.middleware.ts` | fail open before first load; last good list after | none | SILENT-14 |
| 18 | `analytics/user-context.ts` | event stored without user | none | SILENT-14 |
| 19 | `repositories/audit.repository.ts:21-30` `record` | admin action not audited, action still done | none | SILENT-4 |
| 20 | `modules/user/account.service.ts` BigQuery erase | queued in `pending_erasures`, never retried | none | SILENT-2 |
| 21 | `server.ts` start-up tasks | server runs half-initialised | one fixed log sentence | SILENT-6 |
| 22 | `safety/geo.ts` missing databases | null location fields | none | SILENT-19 |
| 23 | `safety/text-crypto.ts` bad/missing key | text store off | none ("logged once" is silent) | SILENT-4 |
| 24 | `utils/basic-check/harper-node.ts` load failure | English unchecked, retried next call | none | SILENT-16 |
| 25 | `utils/ai-monitor.ts` `record` try/catch | monitoring event not sent | none (by design) | SILENT-5 (no heartbeat) |
| 26 | `repositories/config.repository.ts` `?? DEFAULT_CONFIG` | defaults used when Firestore field missing | none | SILENT-11 |
| 27 | `middleware/server-events.middleware.ts`, `analytics.middleware.ts` | no-op when sink is none | — | fine |

## Production switchboard

Value: what production-facts.md says (set / unset). Effective behaviour: what the code does with
that. Variables in `env.ts` that are missing from `.env.example` are marked †.

| Variable | Production | Effective behaviour | Risk |
|---|---|---|---|
| `NODE_ENV` | `production` | No logs at all; generic error messages; `/docs` 404; localhost CORS off | SILENT-4 |
| `PORT` | unset (Heroku sets it) | fine | — |
| `JWT_SECRET` | set (44) | signs sessions; also the source of the safety hash key while `SAFETY_HASH_KEY` is unset | changing it changes every `ip_hash`/`text_hash` (only matters once the safety sink is on) |
| `JWT_ACCESS_EXPIRY` / `JWT_REFRESH_EXPIRY` | unset | 1 h / 30 d | — |
| `FIREBASE_*` (3) | set | Firestore, Auth and BigQuery credentials | one service account for everything |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | unset | correct for production | — |
| `AI_PROVIDER` | `gemini` | Only: which key must exist at boot, which provider document gets a budget at boot, and labels. Does **not** choose the model for any request | stale name; reads as if it routed traffic (SILENT-15) |
| `GEMINI_API_KEY` | set | Gemini: other languages, non-Tibetan translation, content, last resort | single point for content (SILENT-8) |
| `GEMINI_MODEL` | unset | `gemini-2.5-flash-lite`, used only by the unused default provider; tasks take the model from `models.ts` | — |
| `OPENAI_API_KEY` | set (164) | used by nothing | revoke and remove (SILENT-15) |
| `OPENAI_MODEL` | `gpt-5-nano` | read only if `AI_PROVIDER=openai`; no effect | stale (SILENT-15) |
| `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` | unset | Anthropic unused | — |
| `OPENROUTER_API_KEY` | set (73) | English and Tibetan chains on | if removed, chains switch off silently and Gemini answers everything (alert 2 would catch it, if it exists) |
| `OpenRouter_API_KEY` † | unset | alternative spelling, unused | — |
| `AI_ENGLISH_CHAIN_ENABLED` | unset | on | — |
| `AI_TIBETAN_CHAIN_ENABLED` | unset | on | — |
| `AI_CHAIN_RETRY_DELAY_MS` | unset | 200 ms | — |
| `AI_FALLBACK_ENABLED` † | unset | true, but the branch it guards cannot run (primary is already Gemini) | dead switch |
| `TIBETAN_RULES_ENABLED` | unset | on: rule repairs on Tibetan answers, Tibetan quick check and AI-down fallback | — |
| `TIBETAN_PROMPT_HINTS_ENABLED` | unset | on | — |
| `QUICK_ENGLISH_ENABLED` | unset | **off**: no English rules on the server. English `/quick` reads nothing (SILENT-16); English has no AI-down fallback; rules-vs-AI records Tibetan only | "rules everywhere" is Tibetan-only on the server |
| `RULES_VS_AI_ENABLED` | unset | on: every Tibetan AI grammar check also runs the rule engine once more on the main thread and queues a `check_results` row | rows unverified (SILENT-3); `platform` always null (SILENT-12) |
| `RULES_VS_AI_BUDGET_MS` | unset | 3000 | — |
| `LANGUAGETOOL_ENABLED` / `LANGUAGETOOL_API_URL` † | unset | off (prototype) | if ever turned on it sends user text to api.languagetool.org |
| `NEW_RELIC_LICENSE_KEY` | set (40) | agent reports; `AiAnswer`/`AiFailure` events | the only monitoring there is |
| `NEW_RELIC_APP_NAME` | `yiglychecker-api` | fine | — |
| `NEW_RELIC_ACCOUNT_ID` | set (36) | read by nothing; value has the wrong shape | SILENT-18 |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX_REQUESTS` | unset | 60 s / 60 per IP | in memory (SILENT-10) |
| `SSE_RATE_LIMIT_MAX` | unset | 5 per minute per IP | in memory |
| `USER_RATE_LIMIT_MAX` | unset | 20 per minute per user | in memory |
| `QUICK_RATE_LIMIT_MAX` | unset | 60 per minute per user | in memory |
| `USER_DAILY_QUOTA` | unset | 50, written into a config field nothing reads | dead (SILENT-11) |
| `TRY_DAILY_LIMIT_PER_IP` / `TRY_DAILY_GLOBAL_LIMIT` † | unset | 5 per visitor, 1,000 site-wide "per day" = per dyno lifetime | SILENT-10 |
| `CORS_ORIGINS` | unset | the three website origins only | Netlify preview sites cannot call the API (intended) |
| `ADMIN_SECRET` | set (64) | `/admin/*` open to the key holder | — |
| `ANALYTICS_SINK` | `bigquery` | events, feedback copy and check_results are written to BigQuery; `/v1/events` does a user lookup per batch | no proof rows land (SILENT-3) |
| `BIGQUERY_DATASET` / `_EVENTS_TABLE` / `_FEEDBACK_TABLE` / `_CHECK_RESULTS_TABLE` / `_LOCATION` | unset | `analytics` / `events` / `feedback` / `check_results` / `US` | the dataset must already exist in `US` |
| `ANALYTICS_DASHBOARD_ORIGINS` | unset | **no browser origin may call `/v1/admin/analytics/*` in production**: the staff dashboard cannot load data from the live API | dashboard merged, not usable |
| `ANALYTICS_MAX_BYTES_BILLED` | unset | 5 GB per query | — |
| `BIGQUERY_SAFETY_DATASET` | unset | `safety` (read by the aggregate job for risk) | job does not run (SILENT-2) |
| `SAFETY_SINK` | unset | **off**: no IP / sign-in / request records, no encrypted text store; risk and bot screens have no source | intended until the privacy policy says so; the name "safety layer merged" overstates it |
| `SAFETY_DATASET` / `SAFETY_HASH_KEY` / `SAFETY_TEXT_KEY` | unset | unused while the sink is off; when it is turned on without `SAFETY_TEXT_KEY` the text store stays off and says so only to the silent logger | SILENT-4 |
| `GEOIP_DIR` | unset | `geoip` (baked into the image if the download worked) | SILENT-19 |
| `GEOIP_LOCATION` † | unset | `city`: about 137 MB of memory on a 512 MB dyno | SILENT-19 |
| `SERVER_REGION` | unset | `heroku-us` | — |
| `REDIS_URL` | unset | no cache, in-memory counters | SILENT-10 |
| `CACHE_KEY_SECRET` | unset | cache would stay off even with `REDIS_URL` (a console warning is printed in that case) | SILENT-10 |
| Firestore `config/settings` | not verified | only `tokenLimits` and `wordLimits` are read; `ai`, `limits`, `features`, `rateLimits` are ignored | SILENT-11 |
| Firestore `ai_usage/<provider>` | not verified | lifetime spend vs limit (default 10 USD) | SILENT-1 |
| Heroku Scheduler | not installed | no retention, snapshot or aggregate job | SILENT-2 |
| Dyno | 1 × Eco | sleeps after 30 minutes without traffic; the first request then waits for a full boot (New Relic, Firestore, GeoIP read); in-memory limits and queues are lost at each sleep | slow first check; clients may show a timeout that no server metric records |

"Merged but not actually working in production" in one list: the staff analytics dashboard
(origins unset, tables never built), the safety layer (sink off), rules-vs-AI for English (English
rules off), the answer cache (no Redis, no secret), the retention policy (job never runs), the
`/admin/config` feature switches (never read), per-platform server analytics (headers never sent).

## Proposed alerts and automatic probes (most valuable first)

1. **Synthetic check every 15 minutes** (Heroku Scheduler one-off dyno or New Relic Synthetics):
   sign in as a test account, send one new English and one new Tibetan sentence to
   `/v1/grammar/check-v2`. Fail when: status is not 200; `meta.provider` is not `openrouter`;
   `meta.model` is not the first model of the chain; `fallback` is present; latency above 6 s.
   This one probe would have caught the OpenRouter incident in 15 minutes and also catches
   SILENT-1, SILENT-5, SILENT-6 and a sleeping or crashed dyno.
2. **AI budget**: New Relic event with `consumed / limit` per provider at each refresh; warn at
   70 %, critical at 90 %. Critical on any `AiFailure WHERE errorCode = 'AI_BUDGET_EXCEEDED'`.
3. **Provider refused** (already documented): `AiFailure WHERE refused IS TRUE` above 0 in 10
   minutes. Confirm it exists and where it notifies.
4. **Not on the first model**: `percentage(count(*), WHERE fallbackUsed IS TRUE) FROM AiAnswer
   FACET language` above 20 % for 30 minutes; and the documented "not on OpenRouter" above 20 %.
5. **Loss of signal**: no `AiAnswer` for 45 minutes (works because of probe 1). Without the probe:
   no `AiAnswer` for 6 hours.
6. **BigQuery writes**: `SinkWrite WHERE ok IS FALSE` above 0 in 15 minutes; no `SinkWrite ok=true`
   for 2 hours while `/v1/events` has traffic. Daily: `POST /admin/analytics/selftest` must return
   `ok: true`.
7. **Jobs**: last successful `retention` run older than 36 h; `analytics-snapshot` older than
   36 h; `analytics-aggregate` older than 3 h; any `pending_erasures` document older than 24 h.
8. **HTTP by status on user routes** (NRQL on `Transaction`, since the error collector ignores
   them): share of 429 on `/v1/grammar|tone|translation|humanize|content` above 5 % for 15
   minutes; share of 422 on `/v1/events` above 2 %; share of 401 on `/v1/auth/refresh` above 20 %;
   any 5xx share above 2 %.
9. **Fail-open signals** (`OpsSignal`): any `word_limit_fail_open`, `access_fallback_free`,
   `blocklist_fail_open`, `audit_write_failed`, `word_refund_failed` above 5 in 10 minutes.
10. **Content stream**: `AiFailure WHERE task = 'content'` above 3 in 15 minutes (after SILENT-8).
11. **Timeouts**: `AiFailure WHERE errorCode = 'AI_TIMEOUT' FACET provider` above 10 in 15 minutes.
12. **Memory and platform errors**: process memory above 450 MB for 10 minutes; Heroku R14 / H12 /
    H10 lines (needs a log drain or a scheduled `heroku logs` grep, because the app itself cannot
    see them).
13. **Boot switchboard line**: at start print one fixed sentence listing which optional parts are
    on or off (names only: `cache=off analytics=bigquery safety=off english_rules=off geo=city
    chains=en,bo`). The deploy script compares it with the expected line and fails on a
    difference. Catches a config var that disappeared.
14. **Tracking quality** (weekly BigQuery query): share of `api_request` rows with
    `platform = 'server'`; share of events with `ip_country` null; count of `check_results` rows
    per day by language.

## All findings by severity

| ID | Severity | Status | Title |
|---|---|---|---|
| SILENT-1 | High | CONFIRMED (prod balance not verified) | Lifetime AI budget cap stops English and Tibetan with no fallback and no alert |
| SILENT-2 | High | CONFIRMED | No scheduler: retention, erasure retry, snapshot and aggregate jobs never run |
| SILENT-3 | High | CONFIRMED (no signal); state not verified | BigQuery writes can fail completely and nothing shows it |
| SILENT-4 | High | CONFIRMED / PLAUSIBLE (New Relic part) | Production keeps no record of why anything failed |
| SILENT-5 | Medium | CONFIRMED | A dead first model inside OpenRouter is hidden by the next model; alerts cannot see silence |
| SILENT-6 | Medium | CONFIRMED | `/health`, boot test and deploy checks prove only that the process listens |
| SILENT-7 | Medium | CONFIRMED | The Gemini last resort gets 1.6–4.6 s when OpenRouter is slow |
| SILENT-8 | Medium | CONFIRMED | A failed content stream is recorded as a success |
| SILENT-9 | Medium | PLAUSIBLE | Gemini's hidden library retries turn rate limits into "timeouts" |
| SILENT-10 | Medium | CONFIRMED | No Redis: answer cache off, all limits in one dyno's memory |
| SILENT-11 | Medium | CONFIRMED | `/admin/config` switches are stored but never read; reset deletes word limits |
| SILENT-12 | Medium | CONFIRMED | Server events have no platform; Desktop and Extension invisible |
| SILENT-13 | Medium | CONFIRMED | One unknown event name drops the whole batch, silently (Android `account_deleted`) |
| SILENT-14 | Medium | CONFIRMED | Word limit fails open and paying users fall to Free, with no signal |
| SILENT-15 | Medium | CONFIRMED | `OPENAI_API_KEY` unused, still set, and was sent to OpenRouter for three weeks |
| SILENT-16 | Low | CONFIRMED | `/v1/grammar/quick` says `isCorrect: true` for unread English |
| SILENT-17 | Low | CONFIRMED | Declared model chains are longer than the ones that run |
| SILENT-18 | Low | CONFIRMED | New Relic: unused 36-character "account id", no agent flush on shutdown |
| SILENT-19 | Low | CONFIRMED / PLAUSIBLE (memory) | GeoIP: silent missing databases; 137 MB loaded on a 512 MB dyno |

## Checked and found fine

- **Model routing as written**: English grammar / tone / humanize and Tibetan grammar / tone /
  humanize / translation go to OpenRouter first, Gemini last; other languages, translation from
  non-Tibetan text and content go to Gemini only. Free and Premium use the same models. Text that
  is mostly Tibetan script is routed as Tibetan even when labelled `en`.
- **`AiAnswer` / `AiFailure` recording** in both paths of `executeAiCall`, including
  `fallbackUsed`, `lastResort`, `refused` and the "refused our account" log line with its
  10-minute throttle. No user text, ids or error messages leave `ai-monitor.ts`.
- **OpenRouter provider**: `maxRetries: 0`, pinned hosts, the corrected `apiKey` option.
- **Stale env vars cannot send traffic to a costly model**: `AI_PROVIDER` and `OPENAI_MODEL` do
  not choose the model of any request (see SILENT-15 for why they should still go).
- **Start-up refuses bad essentials**: missing or short `JWT_SECRET`, placeholder secrets, a
  missing key for `AI_PROVIDER`, invalid rate-limit numbers and missing Firebase credentials all
  stop the process (`config/env.ts`, `config/firebase.ts`).
- **Rules fallback on `/check-v2`**: only for clients that opt in (`allowRulesFallback`), never
  for ranged or clarity checks, never when the rules read nothing; words are refunded; the answer
  is marked `fallback: 'rules'`. Web (`useReview.ts`), Extension (`worker.ts`, `session.ts`) and
  Desktop (`api.rs`, `session.rs`) opt in and read the mark: web shows "AI unavailable" and does
  not mark the text as checked, the extension does not cache the answer, Desktop retries once and
  then sets its own fallback state. Android and iOS do not opt in and keep the error.
- **Cache safety when it is on**: confirmed-answers-only, encrypted values, refuses to run without
  `CACHE_KEY_SECRET`, fails to "miss" on any Redis error, never blocks a request.
- **Analytics and safety queues are bounded** (10,000 rows / 50 MB) and are flushed on SIGTERM.
- **Staff analytics API fails closed**: Firestore unreadable → no access; audit entry is written
  before a text is revealed and the read is refused if the audit write fails.
- **Blocklist** keeps the last good list when a refresh fails (BE-23 fixed); it fails open only
  before the first successful load.
- **Analytics dashboard** shows a clear "Not computed yet" / "stale" label per section and a
  banner in sample-data mode; it does not pass sample numbers off as real.
- **iOS and web event names** are a fixed list that matches the server's; only Android has a name
  the server rejects.
- **Web event sender** retries a failed batch once, bounds its queue and never blocks the page.
- **Budget cap and `withAiTimeout`**: a timed-out call is aborted (the provider request is
  cancelled), and a request that waited for a free AI slot is refused after 3 s with its words
  refunded.

## Not checked

- Anything in production itself: the Firestore documents (`ai_usage/*`, `config/settings`,
  `pending_erasures`), the BigQuery datasets and whether rows are landing, whether the two
  documented New Relic alert conditions exist and whom they notify, memory use and R14 errors of
  the dyno, which commit release v38 holds.
- The installed versions of LangChain and the New Relic agent (`node_modules` is not in this
  worktree): SILENT-9 and the New Relic part of SILENT-4 rest on the libraries' documented
  defaults.
- Whether a Firestore TTL policy exists for `blocked_users.expireAt` (the account-deletion
  tombstone relies on one; it is not defined anywhere in the repository).
- Client error handling in depth. Only the paths named above were read (web review flow and event
  sender, extension worker check path, Android event tracker, iOS event names, Desktop request
  body). Android and iOS screens, the keyboards, the Desktop card and the extension content script
  were not re-audited; the 2026-11-17 audit covers their "accept failed silently" findings and
  their status was not re-checked here.
- The Tibetan rule engine's run time on the main thread (rules-vs-AI runs it on every Tibetan AI
  check) and its effect on other requests on a single dyno.
- `auth.service.ts` beyond its error handling, the documents API, the payments path, the admin
  group / user routes, and `Web/landing` server-side code.
- The Netlify sites' environment variables (`NEXT_PUBLIC_API_BASE_URL`, the dashboard's `VITE_*`).
