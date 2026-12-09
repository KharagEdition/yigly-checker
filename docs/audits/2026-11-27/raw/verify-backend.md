# Backend findings: adversarial verification (2026-11-27)

Method: each finding was re-derived from the code on `main` (worktree at 3fce69ba), trying to find a
guard, another code path, a default or a test that disproves it. Nothing was built, deployed or sent
to production. Two things were executed locally, read-only: a copy of the gibberish logic in `node`
(MONEY-13, MONEY-2), and greps of the installed `newrelic` 12.25.1 and `@langchain/openai` 0.6.17
packages. Line numbers are mine, not the reviewers'.

Not verified by me (needs production or an outside service): how BigQuery really answers a `DELETE`
on rows in the streaming buffer, how many `pending_erasures` documents exist, whether New Relic alert
conditions exist, whether the GitHub secrets are stale, and every dollar figure.

---

## SEC-1 — Security checks fail open and production cannot see it
**Verdict: PARTLY. Severity: Medium (was High).**

True:
- The logger prints nothing unless `NODE_ENV=development` (`backend/src/utils/logger.ts:20,26`).
- Word limit fails open: any throw from `reserve` is caught and the request runs
  (`middleware/word-quota.middleware.ts:223-225`); the late charge and the refund only log on failure
  (`:235-246`).
- Suspended check fails open in both places (`middleware/blocklist.middleware.ts:28-31`,
  `modules/auth/auth.service.ts:38-45`).
- Audit write failure is swallowed (`repositories/audit.repository.ts:21-30`); wrong admin key has no
  log call (`middleware/admin.middleware.ts:23-26`).

Overstated:
- "Free unlimited AI for everyone." There is a second guard the finding does not mention: every model
  call first runs `assertBudgetNotExceeded` (`providers/ai/usage-tracking.provider.ts:181,218`,
  `repositories/ai-usage.repository.ts:59-91`). It reads Firestore with a 5-minute cache and throws
  when the read fails, so in a full Firestore outage AI calls stop after at most 5 minutes. If only
  `user_word_usage` fails, spending is still capped by the per-provider dollar budget. The per-user
  20/min limit also still applies (`middleware/rateLimit.middleware.ts:55-70`).
- "If the blocklist cannot be read at start-up, suspended accounts keep working." Only until the first
  successful read; it retries every 10 s and afterwards keeps the last good list
  (`repositories/blocklist.repository.ts:26-43`). The staff API fails closed
  (`middleware/staff-auth.middleware.ts:89-98`).
- "No trace anywhere." Refusals (not fail-opens) are written as server events to BigQuery
  (`word_limit_reached`, `rate_limited`, `blocked_request`, `ai_failed`:
  `middleware/server-events.middleware.ts:1-18`), and New Relic `Transaction` data still has the 401s.
  The fail-open paths themselves do leave nothing: that part stands.

## SEC-2 + REL-1 + SILENT-2 + TRACK-3 — Erasure retry and retention depend on a scheduler
**Verdict: CONFIRMED (no other runner exists). Severity: High stands.**

- `retentionService.run` has one caller, `jobs/retention.ts:19`. `retryPendingErasures`
  (`modules/user/account.service.ts:101`) has one caller, `services/retention.service.ts:61`.
- Nothing runs them in the web process: `server.ts:49-148` starts only config, AI provider, cache and
  geo. The only `setInterval` in `backend/src` is the limiter cleanup (`utils/concurrency.ts:126`).
  No `node-cron`, no boot hook, no admin route that triggers them.
- No workflow has a `schedule:` trigger (only `dependabot.yml`); no `Procfile`/`heroku.yml` worker;
  production has no add-ons.
- The user cannot retry: after `erase` the uid is tombstoned and the Auth user is deleted, and the
  route always answers `deleted: true` (`modules/user/user.router.ts:72-74`), whatever
  `analytics: 'queued'` said.
- `eraseUser` stops at the first failing `DELETE` (`analytics/bigquery.sink.ts:295-301`), and
  `safety.eraseUser` is skipped when the analytics one throws (`account.service.ts:70-71`).

Narrowing (does not change the verdict):
- Only rows with a user id are affected. A user under 18, without a profile, or with analytics
  consent off has `user_id = null` on every row (`analytics/user-context.ts:33,62`,
  `modules/feedback/feedback.router.ts:140-141`). Consent defaults to on for adults
  (`domain/profile.ts:85-89`), so most users are affected.
- Firestore data (profile, documents, feedback, usage) is deleted in the request itself; the gap is
  BigQuery only.
- The streaming-buffer refusal is taken from the code's own comment (`bigquery.sink.ts:288-290`); I
  did not test BigQuery.
- Extra: the `blocked_users` tombstone relies on a Firestore TTL policy on `expireAt`
  (`account.service.ts:7,61`). No TTL policy is defined in the repo, so whether tombstones expire is
  unknown.

## SILENT-3 + TRACK-1 — BigQuery batch dropped on failure, 202 already sent
**Verdict: CONFIRMED. Severity: High stands (Medium if judged as data loss only; High for "no signal").**

- 202 is sent after queueing in memory, before any write (`modules/events/events.router.ts:66-91`).
- A failed batch is removed from the queue first (`analytics/analytics.service.ts:245`) and the catch
  only logs (`:252-258`); no retry, no counter, no New Relic event. Same for `check_results`
  (`:202-213`), the feedback copy (`:279-291`) and the safety tables (`safety/safety.service.ts:199-208`).
- Inserts use default options (`bigquery.sink.ts:255-261`): no `skipInvalidRows`, so one invalid row
  fails the whole insert (BigQuery default; not run).
- Only existing check is manual: `POST /admin/analytics/selftest` (`admin.router.ts:542`).
- Also true and not in the finding: on an Eco dyno the queue is in memory, so up to 5 s of events are
  lost on a crash; on SIGTERM `analytics.flush()` writes one batch of 500 only (`server.ts:102`).

## SILENT-4 — No stack traces / noticeError in production
**Verdict: PARTLY. Severity: Medium (was High). One claim is wrong, and the truth raises a privacy point.**

True:
- Logger silent in production; `noticeError` is called nowhere; New Relic is used only for
  `AiAnswer`/`AiFailure` custom events (`utils/ai-monitor.ts:30-39`).
- 401, 403, 404, 422, 429 are ignored by the error collector (`backend/newrelic.js:42`).
- Swallowed errors (`.catch(logger.error)`, fail-opens, dropped writes) reach nothing.

Wrong:
- "The agent most likely records only HTTP 500, with no message and no stack." The installed agent
  (12.25.1, `node_modules/newrelic/lib/instrumentation/core/http.js:261-266`) adds the original error
  to the error collector when it was passed to `next(err)` and the final status is an error code,
  even if an error middleware handled it. So every unexpected exception answered as 500 by
  `errorMiddleware`, and every 5xx `AppError` (502/503 AI errors), reaches New Relic Errors **with its
  class, message and stack**. Bugs that surface as 5xx are diagnosable today.
- Consequence the reviewers missed: error messages go to New Relic unfiltered (no
  `strip_exception_messages`, no high-security mode in `newrelic.js`). That contradicts the stated
  rule "never an error message" (`ai-monitor.ts:13-14`); a provider or Firestore error message can
  echo request content. This should be a finding of its own (Medium, privacy).

What reaches Heroku logs: router lines (method, path with query string, status, IP), the fixed
`lifecycleLog` sentences (6 call sites), `console.*` from `config/env.ts` at boot, and the New Relic
agent's own log (`newrelic.js:13-15`, `filepath: 'stdout'`, level `info`). Note the router line
includes the query string, so `GET /admin/users?email=` puts an email in Heroku logs.

## MONEY-13 — Gibberish detector refuses whole languages and "12345/abcd/xyz"
**Verdict: CONFIRMED. Severity: High stands.**

- Code: `utils/gibberish-detector.ts:57-59` (substring match anywhere) and `:63-64` (only `a-z` and
  U+0F00–0FFF count as letters, ratio under 0.3 is refused).
- Called with no language condition by all four services: `grammar.service.ts:170`,
  `tone.service.ts:58`, `humanize.service.ts:74`, **`translation.service.ts:51`**. So translation
  *from* Chinese, Hindi, Russian, Arabic, Japanese, Korean, Thai is refused with 400 before the model.
  Content generation does not call it.
- Ran a copy of the logic: Chinese, Hindi and Russian sentences → refused (letter share 0.00);
  "Please ship order 123456 …" → refused; "The xyz company …" → refused; a phone number containing
  12345 → refused; a Tibetan sentence followed by "12345" → refused. German with umlauts passes.
- `tests/unit/gibberish-detector.test.ts` exists and has no case for these.

## MONEY-2 — Zero-word requests reach the model uncharged
**Verdict: CONFIRMED. Severity: Medium stands.**

- Tibetan punctuation only (e.g. shad, tsheg, yig mgo mixed) counts 0 syllables
  (`utils/word-count.ts:15-17,33-37`) and passes the gibberish check (ran it: not refused, because the
  whole Tibetan block counts as letters).
- `reserve` writes nothing for 0 words (`repositories/word-usage.repository.ts:110`); the grammar
  service goes straight to the model chain (`grammar.service.ts:236-238`). No minimum charge anywhere
  in `wordsForRequest` (`word-quota.middleware.ts:62-93`).
- Limits that still apply: a user already over the limit is still refused (the refusal check runs for
  0 words too), 20 requests/min per user, 60/min per IP, 500 characters on Free, and the provider
  dollar budget. `USER_DAILY_QUOTA` ("50 AI calls per user per day", `config/env.ts:103`) is read by
  no request path, so it does not help.
- The "1-word request" half is by design (charging by words), not a bug; the dollar figures are not
  verified.

## MONEY-3 — A rejected reply costs 2–3 model calls and is refunded
**Verdict: CONFIRMED (wording: up to 2 billed replies, plus possibly 1 failed call). Severity: Medium stands; Low is defensible.**

- `MAX_CALLS_PER_REQUEST = 3`, `MAX_REJECTED_REPLIES = 2` (`utils/ai-executor.ts:112-113`); a reply
  failing `validate` moves to the next model (`:207-213,246-251`); the request then ends 502 and
  `settle(true)` refunds everything (`word-quota.middleware.ts:231-237,250`).
- Length rule: under a third or over twice the input is rejected (`utils/ai-output.ts:41-48`).
- Bounded by 20/min per user and the provider budget. Exploiting it needs text that reliably makes
  two different models answer badly; not demonstrated.

## MONEY-4 — Content charged by requested length, model can write 4,096 tokens
**Verdict: CONFIRMED. Severity: Medium stands.**

- Charge: prompt words + `maxLength/6` (or `/5 × 3` for Tibetan) (`word-quota.middleware.ts:63-78`);
  `maxLength` 50–3000 (`modules/content/content.schema.ts:14`).
- The length is only a sentence in the prompt (`content.prompt.ts:39`); Gemini is built with
  `maxOutputTokens: 4096` (`providers/ai/gemini.provider.ts:27`); the controller forwards every chunk
  with no cut (`content.controller.ts:42-45`); only a 90 s timeout aborts (`content.service.ts:14,75-81`).
- Bounded by 5 streams/min per IP, 20/min per user, Free's 200 extra words/day. Whether the model
  ignores the length sentence on demand was not tested.

## MONEY-8 — `userAiLimiter` never used; 10 global slots
**Verdict: CONFIRMED. Severity: Medium stands.**

- `userAiLimiter` is defined (`utils/concurrency.ts:120`) and referenced only by its own cleanup timer
  (`:127`). All five services use the global `aiRequestLimiter` (10 slots, 3 s wait:
  `concurrency.ts:11,115`; `grammar.service.ts:238`, `tone.service.ts:90`, `humanize.service.ts:107`,
  `translation.service.ts:104`, `content.service.ts:43`).
- One user at 20 requests/min with slow calls can hold all 10. Other users get 503 after 3 s (refunded).

## MOB-1 (server side) — Words stay charged when the client disconnects
**Verdict: CONFIRMED. Severity: High stands for the combined client+server behaviour; the server part alone is a documented decision (BE-3), Medium.**

- `res.on('close')` without `finish` calls `settle(false)`: words are kept
  (`word-quota.middleware.ts:253-255`). The comment states this is intended.
- The model call is not cancelled on disconnect: no service listens for the request closing; the only
  `AbortController`s are timeouts (`ai-executor.ts:205,397,454`, `content.service.ts:75`). So we also
  pay the provider.
- An identical resend is charged again: the charge happens in the middleware before the service and is
  never refunded for a cached answer (no other caller of `release`/`add`). In production the model is
  also called again, because the answer cache is off without `REDIS_URL` + `CACHE_KEY_SECRET`
  (`utils/cache.ts:119-130`). There is no in-flight de-duplication.
- Extra, not in the finding: because `close` settles first, a request whose client left and whose AI
  call then **fails** is still charged (the later 5xx cannot refund; `settled` is already true).
- Production sample shows 6 `status=499` in 1,500 lines, so disconnects do happen.

## SILENT-11 — `/admin/config` stores settings nobody reads
**Verdict: CONFIRMED (title slightly overstated on "reset"). Severity: Medium stands.**

- Readers of the config in request paths: `getDefaultTier`, `getTokenLimitsForTier`,
  `getTokenMultiplier`, `getWordLimits`, `getAiBudgetLimitUsd` (the reviewer missed this one; it is
  used only at start-up, `ai-usage.repository.ts:40,48`). `configRepository.get()` is called only by
  `GET /admin/config` (`admin.router.ts:106`). No code reads `.features`, `.rateLimits`, `.ai` or
  `.limits.*`; `getUserDailyQuota` has no caller outside its own file
  (`config.repository.ts:375-377,437-439`).
- `reset` writes the default document without merge (`config.repository.ts:345-354`), and the default
  has no `wordLimits` (`:199-243`). Effect: custom word limits, if any were set, fall back to the code
  defaults in `domain/plans.ts`; limits are not "deleted". Token tiers go back to defaults.

## SILENT-13 + TRACK-8 — One unknown event name rejects the whole batch
**Verdict: CONFIRMED. Severity: Medium stands. TRACK-8 has the wrong status code.**

- `event: z.enum(CLIENT_EVENTS)` inside a strict object, array of 1–50
  (`modules/events/events.schema.ts:26-38,52`); `validate` fails the whole body with **422**
  (`middleware/validate.middleware.ts:14-16`), not 400 as TRACK-8 says. 422 is ignored by New Relic's
  error collector.
- `account_deleted` is not in `CLIENT_EVENTS` (`analytics/event-names.ts:10-60`); Android sends it
  (`ProfileViewModel.kt:264`). Android retries once, then drops (`EventTracker.kt` `flushNow`); web
  counts any 4xx except 429 as sent (`Web/landing/src/lib/analytics.ts:303`).
- Real loss today is small: the batch that holds `account_deleted` (events of that session still
  queued). The release-ordering risk is real.

## SILENT-15 — `OPENAI_API_KEY` unused
**Verdict: CONFIRMED for "unused" and for the cause; "disclosed for three weeks" is PLAUSIBLE. Severity: Medium stands (owner action).**

- No production path builds an OpenAI model: all task defaults are Gemini
  (`config/models.ts:159-166`), both chains are OpenRouter + Gemini (`:187-191,212-217`), and
  `AI_PROVIDER=gemini`. `OPENAI_API_KEY` only gates code that is not reached.
- Cause confirmed: commit e8d08823 (2026-11-25) changed `openAIApiKey` to `apiKey`
  (`providers/ai/openrouter.provider.ts:44-46`), and the installed `@langchain/openai` 0.6.17 falls
  back to the `OPENAI_API_KEY` environment variable (`dist/chat_models.js:581`). I did not observe the
  actual requests, so the disclosure is inferred, not seen.
- The "test that would catch it" already exists: `backend/tests/unit/openrouter.provider.apikey.test.ts`
  (added in the same commit).

## SEC-4 — Admin grants by email can land on an unverified account
**Verdict: CONFIRMED in code. Severity: Low (was Medium).**

- `getByEmail` returns the first match with no `emailVerified` check
  (`repositories/user.repository.ts:39-51`); used by `GET /admin/users?email=` (`admin.router.ts:280-289`)
  and `POST /admin/groups/:id/members` (`:477-486`). Login accepts unverified password accounts unless
  `AUTH_REQUIRE_EMAIL_VERIFIED=true` (`auth.service.ts:70`, `auth.config.ts`), which is not set.
- Why lower: needs an admin to act on an address the attacker registered in advance and guessed
  right; the gain is plan features, not access to data; the stored `emailVerified` flag
  (`auth.service.ts:96`) is in the user document the admin look-up returns. Role grants are by uid,
  after a look-up.

## SEC-6 — `/admin` reads leave no audit entry and name no person
**Verdict: CONFIRMED. Severity: Medium stands.**

- `GET /admin/feedback`, `/admin/feedback/:id` (`admin.router.ts:556-579`), `/admin/users`,
  `/admin/users/:uid` (`:280-299`) and the other GET routes call no `auditRepository.record`; only the
  12 write routes do, all as `ACTOR = 'admin-key'` (`:69`).
- Only trace of a read: the Heroku router line (short-lived; includes the query string, so the email
  in `?email=` is logged there) and New Relic transaction counts.

## REL-8 — "Sync Heroku Config" would overwrite `OPENROUTER_API_KEY`
**Verdict: PARTLY. Severity: Low (was Medium).**

- True: the workflow PATCHes `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `REDIS_URL` and
  nine others from GitHub secrets and forces `AI_PROVIDER=gemini`
  (`.github/workflows/sync-heroku-config.yml:43-54,71-79`). It is manual (`workflow_dispatch`) and
  skips secrets that are empty (`:79`).
- Overstated: the premise that the key "was repaired on Heroku on 26 Nov". The incident was fixed in
  code (commit e8d08823, option name), not by changing the key, so there is no evidence the GitHub
  secret differs from Heroku. The general risk (two sources of truth; a rotated key on one side only)
  is real but hypothetical. The related real problem is SILENT-15: this workflow would put
  `OPENAI_API_KEY` back after the owner removes it from Heroku.

---

## Summary

| Id | Verdict | Reviewer severity | Corrected severity |
|---|---|---|---|
| SEC-1 | PARTLY (fail-opens and silence true; "unlimited" and "no trace" overstated: provider budget guard, refusal events) | High | Medium |
| SEC-2 / REL-1 / SILENT-2 / TRACK-3 | CONFIRMED (nothing else runs the jobs) | High | High |
| SILENT-3 / TRACK-1 | CONFIRMED | High | High |
| SILENT-4 | PARTLY (logger silent: true; New Relic does get 5xx errors with message and stack) | High | Medium, plus a new privacy point (error messages reach New Relic) |
| MONEY-13 | CONFIRMED (translation included) | High | High |
| MONEY-2 | CONFIRMED | Medium | Medium |
| MONEY-3 | CONFIRMED | Medium | Medium (Low defensible) |
| MONEY-4 | CONFIRMED | Medium | Medium |
| MONEY-8 | CONFIRMED | Medium | Medium |
| MOB-1 (server) | CONFIRMED (resend charged again; model not cancelled) | High | High overall; server part Medium |
| SILENT-11 | CONFIRMED (reset reverts to code defaults, does not delete limits) | Medium | Medium |
| SILENT-13 / TRACK-8 | CONFIRMED (status is 422, not 400) | Medium | Medium |
| SILENT-15 | CONFIRMED unused; disclosure PLAUSIBLE; the proposed test already exists | Medium | Medium |
| SEC-4 | CONFIRMED in code | Medium | Low |
| SEC-6 | CONFIRMED | Medium | Medium |
| REL-8 | PARTLY (workflow true; "stale key" premise unsupported, fix was in code) | Medium | Low |
