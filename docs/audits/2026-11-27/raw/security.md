# Security review (SEC) — 2026-11-27, main 3fce69ba

Scope: everything added or changed since the 4 Nov audit, in the priority order of the task: analytics
and the safety layer, auth and sessions, new endpoints, LLM input/output, the three old open items, secrets
and logs. Read only. Nothing was run against production; production state comes from
`docs/audits/2026-11-27/raw/production-facts.md`.

Summary in three lines:

- The new analytics/staff code is well built: staff sign-in, role checks, parameterised BigQuery SQL, CORS,
  the encrypted text store and the cache encryption all hold up. No way was found for an ordinary signed-in
  user to read another user's text, documents, IP or role.
- The serious problems are the same shape as the OpenRouter incident: **controls that fail quietly**.
  Production writes no logs, several security checks fail open, and the retention / erasure job has no
  scheduler, so account deletion does not finish in BigQuery and nobody is told.
- The safety layer (raw IP, encrypted text) is **off in production today** (`SAFETY_SINK`, `SAFETY_TEXT_KEY`
  unset) and the text-reveal endpoint is a stub. Four things should be fixed before it is turned on (SEC-5,
  SEC-6, SEC-7).

Who can read stored user text and raw IP today (asked in the task):

| Data | Where | Who can read it | Audited? |
|---|---|---|---|
| Feedback text (input, output, expected text, comment) | Firestore `feedback`, BigQuery `analytics.feedback` | Anyone holding `ADMIN_SECRET` (`GET /admin/feedback`), anyone with the Firebase service-account key or Google Cloud console access | No (SEC-6) |
| Documents | Firestore `users/{uid}/documents` | The owner through the API; service-account / console holders | n/a |
| Raw IP, User-Agent | BigQuery `safety.requests`, `safety.signins` | Not written today. When on: service-account / console holders. The dashboard shows only an 8-character prefix of the IP hash, and only to owner/admin | No direct-read audit |
| Text of every AI request | BigQuery `safety.texts` (AES-256-GCM) | Not written today. When on: whoever has both the service-account key and `SAFETY_TEXT_KEY` (both live in the same Heroku config). The staff endpoint is a stub that always answers 501 | Endpoint writes `audit_log` first; direct reads are not audited |
| Analytics events (no text) | BigQuery `analytics.events` | Staff roles analyst/admin/owner through the dashboard API | No (aggregates) |

---

## Findings

### SEC-1 — Security checks fail open and production cannot see it (no logs at all)
- Severity: High
- Status: CONFIRMED
- Where: `backend/src/utils/logger.ts:20-27` (logger is silent unless `NODE_ENV=development`);
  `backend/src/middleware/word-quota.middleware.ts:223-225, 241-246` (word limit fails open);
  `backend/src/middleware/blocklist.middleware.ts:27-30` and `backend/src/modules/auth/auth.service.ts:38-45`
  (suspended-user check fails open); `backend/src/repositories/audit.repository.ts:21-30` (audit write
  failure is swallowed); `backend/src/safety/safety.service.ts:202-208` (safety rows dropped);
  `backend/src/analytics/analytics.service.ts` (event rows dropped the same way);
  `backend/src/middleware/staff-auth.middleware.ts:80, 92, 100` (refused staff sign-ins);
  `backend/src/middleware/admin.middleware.ts:23-29` (wrong admin key: not even a log call).
- What happens: every one of these writes its only signal with `logger.warn/error`, and the logger is
  switched off in production by design (privacy). So in production:
  - If the Firestore transaction in `wordUsageRepository.reserve` starts failing (permission change, quota,
    outage), every AI request is let through uncharged ("allowing request"), and the after-the-fact charge
    (`add`) fails the same way. Free unlimited AI for everyone, with no trace.
  - If the blocklist cannot be read at start-up, suspended and deleted accounts keep working, no trace.
  - If an `audit_log` write fails, the admin action still happens and the missing entry is invisible.
  - If BigQuery refuses safety or analytics rows (wrong IAM role, schema drift), rows are dropped every
    5 seconds for weeks. This is exactly how the OpenRouter 401s went unseen.
  - Guessing the admin key or a staff token leaves nothing anywhere except Heroku router status codes.
- Impact: money (AI bill with no word limit), abuse (suspensions not enforced), accountability (audit gaps),
  and no way to notice an attack on `/admin` or the staff API. The only thing that reaches production today
  is `lifecycleLog` and the two New Relic events added for AI providers.
- Fix: keep the logger silent, but add one small `securitySignal(name)` helper next to
  `backend/src/utils/ai-monitor.ts` that (a) records a New Relic custom event `SecuritySignal` with only a
  fixed name and a count, and (b) prints one fixed sentence through `lifecycleLog` at most once per 10
  minutes per name. Call it from: word-quota fail-open, blocklist fail-open (both places), `auditRepository.record`
  catch, safety and analytics "rows dropped", staff 401/403, admin 401, daily cap reached, `pending_erasures`
  queued. Add New Relic alert conditions (any `quota_fail_open`, `audit_write_failed`, `rows_dropped`; more
  than 20 `admin_key_refused` in 10 minutes). No user data, uid or request id in the event.
- Test that would catch it: unit test per call site that the helper is called with the expected name when
  the dependency throws (e.g. `reserve` rejects → `securitySignal('quota_fail_open')`); a test that in
  `NODE_ENV=production` the helper writes the fixed sentence and nothing else. Alert: New Relic NRQL
  `SELECT count(*) FROM SecuritySignal FACET name`.

### SEC-2 — Account deletion does not finish in BigQuery and nothing retries it (no scheduler in production)
- Severity: High
- Status: CONFIRMED for the code path and for "no scheduler" (production facts: no add-ons at all; no
  `schedule:` in any workflow). Not verified: how many `pending_erasures` documents exist in production
  (production was not queried).
- Where: `backend/src/modules/user/account.service.ts:68-76` (erase → on error queue in `pending_erasures`),
  `:101-114` (`retryPendingErasures`, only called by the retention job);
  `backend/src/analytics/bigquery.sink.ts:292-314` (`eraseUser`: three `DELETE`s in a row, the first failure
  throws); `backend/src/jobs/retention.ts`, `backend/src/services/retention.service.ts` (the only caller);
  `backend/src/jobs/analytics-snapshot.ts`, `analytics-aggregate.ts` (same: nothing runs them).
- What happens: BigQuery refuses a `DELETE` that touches rows still in the streaming buffer (the code
  comment says up to about 90 minutes). A user who deletes their account has almost always just used the app,
  so their newest `analytics.events` rows (login, screen views, `api_request`) are in the buffer. The first
  `DELETE` throws, the remaining tables (`feedback`, `check_results`, `users_daily`, `identities`, and the
  whole `safety` dataset) are never tried, the uid is put in `pending_erasures`, and the user is told
  `deleted: true`. The retry lives in the daily retention job, which needs Heroku Scheduler. Production has
  no add-ons, so the retry never runs. The same job is the only thing that strips feedback text after 180
  days and trims the audit log.
- Impact: privacy and legal. The app promises deletion of "everything stored about me"; the user's event
  history and, more seriously, their **feedback text** in BigQuery stay for 400 days (table expiry) with the
  uid on them. Once the safety layer is on, their raw IPs and encrypted texts would stay forever (no expiry
  on those tables). Feedback text retention (180 days) is also not enforced.
- Fix: (1) Make the job run: add Heroku Scheduler (free) with `node dist/jobs/retention.js` daily, or a
  GitHub Actions `schedule:` workflow that runs it as a one-off dyno. (2) In
  `BigQuerySink.eraseUser` and `SafetyBigQuerySink.eraseUser`, try every table and collect errors instead of
  stopping at the first, so one busy table does not block the rest. (3) In `account.service.erase`, when the
  result is `queued`, raise the SEC-1 signal. (4) Until a scheduler exists, call
  `accountService.retryPendingErasures()` from the web dyno on a timer (for example every 2 hours, unref'd).
- Test that would catch it: unit test with a fake sink whose first `DELETE` rejects: assert the other tables
  are still attempted and `pending_erasures` gets the uid. Alert: New Relic event from the retention job
  ("ran", `erasuresPending`); alert when no "ran" event for 36 hours or `erasuresPending > 0` for 3 days.

### SEC-3 — Rate limits, free-try caps and the admin-key guess limit live in memory in production
- Severity: Medium
- Status: CONFIRMED (code + production facts: `REDIS_URL` and `CACHE_KEY_SECRET` unset, Eco dyno)
- Where: `backend/src/utils/shared-counter.ts:66-82` (falls back to process memory without Redis);
  `backend/src/utils/cache.ts` `initCache` (returns early without `REDIS_URL` **or** without
  `CACHE_KEY_SECRET`, so the counters need both); `backend/src/modules/try/try.router.ts:40-56` (5 free
  tries per IP per day, 1000 site-wide); `backend/src/modules/admin/admin.router.ts:82-99`;
  `backend/src/middleware/write-caps.middleware.ts`.
- What happens: the old finding BE-25 was fixed in code (counters go to Redis), but production has no
  Redis, so every counter is still per-process. An Eco dyno sleeps after 30 idle minutes and restarts at
  least daily and on every deploy (6 deploys in the last 5 days). Each restart hands every IP a fresh set of
  free tries, resets the site-wide 1000/day ceiling, the daily feedback/events caps and the failed-admin-key
  counter.
- Impact: the "predictable AI cost" promise of `/v1/try` depends on a counter that resets several times a
  day; daily caps are really per-uptime caps. Limited, because each window is still bounded and the admin
  key is 64 random characters.
- Fix: decide and write down: either add a Redis (Upstash free tier) and set `REDIS_URL` **and**
  `CACHE_KEY_SECRET`, or accept in-memory limits and move the two money caps (`try-global`, per-IP try) to a
  Firestore counter document keyed by UTC day, which survives restarts. Also split the dependency: the
  rate-limit counters hold only hashes, so `shared-counter` should not require `CACHE_KEY_SECRET`.
- Test that would catch it: a boot check that prints one fixed lifecycle sentence "Rate limits are in
  memory" in production when Redis is not connected; the deploy smoke test can then fail or warn on it.

### SEC-4 — Admin grants made by email can land on an account whose email was never verified
- Severity: Medium
- Status: CONFIRMED (code). Needs an admin to act on the email, so not exploitable alone.
- Where: `backend/src/modules/admin/admin.router.ts:280-289` (`GET /admin/users?email=`), `:476-486`
  (`POST /admin/groups/:id/members` with `emails`); `backend/src/repositories/user.repository.ts:39-51`
  (`getByEmail`, first match, no `emailVerified` check); `backend/src/modules/auth/auth.config.ts`
  (`AUTH_REQUIRE_EMAIL_VERIFIED` off by default, and not set in production);
  `backend/src/modules/auth/auth.service.ts:70-72`.
- What happens: email/password sign-up works without clicking the verification link. Someone registers
  `teacher@school.org` (not their address) with a password and signs in once; a `users` document with that
  email now exists. Later the owner adds `teacher@school.org` to a paid group, or looks the user up by email
  and gives the returned uid the `tester`, `admin` or `owner` role. The grant goes to the squatter's account.
  `getByEmail` also returns only the first match, so with two documents for one email the admin cannot tell
  which one was changed.
- Impact: Premium features, or unlimited usage (`admin`/`owner` roles are never limited), for an attacker
  who guessed which address would be upgraded. The staff dashboard itself is safe: `staffAuth` requires a
  Google sign-in with a verified email.
- Fix: in both admin paths, treat a user whose `emailVerified !== true` as not found for email look-ups:
  return them under a separate `unverified: [...]` list and do not change them; uid-based calls stay as
  they are. Make `getByEmail` return all matches and refuse when there is more than one. Longer term turn
  on `AUTH_REQUIRE_EMAIL_VERIFIED` once the clients handle `EMAIL_NOT_VERIFIED` (old finding BE-13, still
  open by configuration).
- Test that would catch it: `admin.router` test: user doc with `emailVerified: false` → `POST
  /admin/groups/g/members {emails:[...]}` leaves `groupId` unset and lists the email under `unverified`.

### SEC-5 — Safety records are keyed by an id the client chooses (hide requests, ambiguous text reveal)
- Severity: Medium (latent: `SAFETY_SINK` is off in production; fix before turning it on)
- Status: CONFIRMED (code)
- Where: `backend/src/middleware/request-id.middleware.ts:24, 33-43` (a client `X-Request-ID` of 8–64 safe
  characters is accepted as `req.id`); `backend/src/middleware/safety.middleware.ts:111` (`request_id =
  req.id`), `:47-68` (text row and its encryption are bound to that id);
  `backend/src/safety/safety.sink.ts:92, 106` (`insertId = request_id` for `requests` and `texts`),
  `:193-207` (`readText`: `WHERE request_id = @requestId LIMIT 1`, no uid, no order).
- What happens: (1) BigQuery treats rows with the same `insertId` as duplicates for about a minute and
  keeps one. A client that sends the same `X-Request-ID` on every call can make its later calls vanish from
  `safety.requests` and `safety.texts`: the abuse the layer exists to catch is the abuse that can hide from
  it. (2) Outside that window the same id is stored many times; `readText` then returns an arbitrary one of
  them, and the encryption binding (request id + column) accepts all of them, so a reveal can show a
  different request than the one the staff member asked about. (3) The planned check "the row's uid must
  equal the uid in the URL" is not in `readText`; it must be added when the stub is replaced.
- Impact: evasion of the safety layer, and wrong evidence in an audited text read.
- Fix: in `safetyRequests`, always generate a server id (`randomUUID()`) for `request_id` / `insertId` and
  keep the client's value in a new nullable column `client_request_id` (the response header can stay as it
  is, for feedback). Bind the text encryption to the server id. In `readText`, select by server id **and**
  uid, and when the real reader is written return 404 on a uid mismatch.
- Test that would catch it: middleware test: two requests with the same `X-Request-ID` produce two rows
  with different `request_id`; sink test: `readText(id, uid)` with another uid returns null.

### SEC-6 — Reading user text and profiles through `/admin` leaves no audit entry and has no named person
- Severity: Medium
- Status: CONFIRMED
- Where: `backend/src/modules/admin/admin.router.ts:556-579` (`GET /admin/feedback`, `/admin/feedback/:id`:
  full input/output/expected text), `:280-299` (`GET /admin/users`, `/admin/users/:uid`: profile, age group,
  consent), `:529-537` (`GET /admin/audit`); `:69` (`ACTOR = 'admin-key'`).
- What happens: the new staff API is careful (Google sign-in, role, reason, audit entry before any text
  read, 20 reads an hour). The older `/admin` API gives the same kind of data to anyone who holds the one
  shared `ADMIN_SECRET`, with no entry in `audit_log` for reads and no way to tell who it was. The same key
  can also set any account's role to `owner` (that write is audited, as "admin-key").
- Impact: user text (feedback reports) can be read in bulk with no record. One leaked key is full control,
  and the audit trail cannot name a person.
- Fix: short term, write an `audit_log` entry (`feedback.read`, `user.read`, with the filter and the count
  of records returned, never the text) for these GET routes, and raise the SEC-1 signal on every successful
  `/admin` call so use of the key is visible. Medium term, move feedback review and user look-up behind
  `staffAuth` (role admin/owner) like the text reveal, and keep `X-Admin-Key` for break-glass config only.
- Test that would catch it: route test: `GET /admin/feedback` with a valid key writes one audit entry with
  action `feedback.read`.

### SEC-7 — Before the safety layer is switched on: key custody, two dataset settings, no retention
- Severity: Medium (latent)
- Status: CONFIRMED (code); the IAM setup of the BigQuery project was not checked
- Where: `backend/src/config/env.ts:129` (`BIGQUERY_SAFETY_DATASET`, read by
  `analytics/warehouse/bigquery-port.ts:88`) and `:138` (`SAFETY_DATASET`, written by
  `safety/safety.sink.ts:121`); `backend/src/safety/safety.sink.ts:165-170` (tables created with no
  partition expiry); `backend/src/safety/text-crypto.ts`; `.github/scripts/heroku.sh:158-165` (boot-test
  passes every production config var into a container on the CI runner).
- What happens:
  1. Two settings name the same dataset. If one is changed and not the other, rows are written to one
     dataset while the risk job and the bots screen read another (empty) one, silently.
  2. `SAFETY_TEXT_KEY` will sit in the same Heroku config as `FIREBASE_PRIVATE_KEY`. Anyone with Heroku
     access, and the deploy boot-test (old finding CI-4: all config vars are pulled onto a GitHub runner),
     then holds both the ciphertext access and the key. The "only through the audited endpoint" rule holds
     only against people without Heroku access.
  3. The service account that writes analytics is also the one that reads `safety` ("no direct human
     access" is a description on the dataset, not an IAM rule in the repo).
  4. `safety.requests/signins/texts` have no expiry: raw IP and encrypted text are kept forever (noted in
     the code as an open owner decision).
- Impact: privacy exposure wider than the design says, and one more "silently reading the wrong place".
- Fix: (1) delete `BIGQUERY_SAFETY_DATASET` and use `SAFETY_DATASET` everywhere. (2) Exclude
  `SAFETY_TEXT_KEY` (and ideally all secrets not needed to boot) from the boot-test's env list; document who
  has Heroku access. (3) Write the dataset IAM in the repo (a script or a README section): only the service
  account on `safety`, no project-level viewers. (4) Decide retention and set partition expiry (for example
  90 days for `requests`/`signins`, the agreed period for `texts`) in `createTable`.
- Test that would catch it: env test that fails when both dataset names exist; a sink test asserting
  `timePartitioning.expirationMs` is set for all three tables.

### SEC-8 — One per-IP limit of 60 requests a minute covers every `/v1` call, including events and quick checks
- Severity: Medium (availability)
- Status: CONFIRMED (code); how often real users hit it was not measured (logs show `/v1/events` is 25% of
  traffic and 18 of 1500 lines are 401, none 429, so it is not biting hard today)
- Where: `backend/src/app.ts:161` (`app.use('/v1', apiRateLimiter)`, keyed by IP, default 60/min);
  `backend/src/middleware/rateLimit.middleware.ts` (`quickRateLimiter` 60/min per user,
  `userRateLimiter` 20/min per user); `backend/src/modules/events/events.router.ts` (its own 60/min).
- What happens: the quick check is meant to be called on every typing pause (60 a minute per user), events
  are sent in the background, quota is polled. All of them count against the same 60 per IP. One active
  user can use the IP's whole allowance with quick checks and events, after which their real AI check, token
  refresh and document save get 429. A school or office behind one address shares one allowance for
  everybody. It is also an easy way for one person on a shared network to lock the others out.
- Impact: paid checks refused for honest users; looks like "the app is flaky".
- Fix: keep a per-IP limit only as a coarse flood guard (for example 600/min), exclude `/v1/events` and
  `/v1/grammar/quick` from it (they have their own limiters), and rely on the per-user limiters for
  signed-in routes.
- Test that would catch it: integration test: 61 quick checks from one IP with a valid token, then one
  `/v1/grammar/check-v2` is not 429. Alert: count of `status=429` by path from the router logs or a
  `rate_limited` server event.

### SEC-9 — Feedback keeps the request id for under-18 and no-consent users, against its own rule
- Severity: Low
- Status: CONFIRMED
- Where: `backend/src/modules/feedback/feedback.router.ts:100` (`requestId: dto.requestId ?? null`, always),
  compared with the header comment in the same file ("Firestore and BigQuery get no anon_id or request_id
  either") and with `anonId` two lines above (dropped when not `personal`).
- What happens: for a user whose profile does not allow personal data (under 18, consent off, signed out),
  the Firestore feedback record still stores the request id. BigQuery correctly gets null. Once the safety
  layer is on, that id joins the feedback record to the stored text and IP of the request.
- Impact: a small, real break of the stated privacy rule for exactly the users it is meant to protect.
- Fix: `requestId: personal ? (dto.requestId ?? null) : null` (the server-side `requestMeta` look-up above
  it can still use the id before it is dropped).
- Test that would catch it: feedback route test: under-18 profile → stored doc has `requestId: null`.

### SEC-10 — The live website accepts the development extension ID for sign-in hand-off
- Severity: Low
- Status: CONFIRMED
- Where: `Web/landing/src/lib/extension-signin.ts:13` (`RELEASE_EXTENSION_IDS = []`), `:20-24`
  (`allowedExtensionIds` falls back to `DEV_EXTENSION_ID`); `Extension/wxt.config.ts` (the public key that
  fixes that ID is in the repo).
- What happens: until store IDs are filled in, the production page will hand a Firebase ID token to any
  extension that has the development ID. Anyone can build an extension with that ID (the public key is
  enough) and load it unpacked. It still needs the user to install it in developer mode and click "Sign in
  to the Yigly extension" on the page, so this is social engineering, not a remote attack.
- Impact: a Firebase ID token (one hour, exchangeable for a 30-day Yigly session) for a user tricked into
  loading a look-alike build.
- Fix: when the store items exist, put their IDs in `RELEASE_EXTENSION_IDS` in the same PR that publishes;
  add a build check that fails a production web build when the list is empty and
  `NEXT_PUBLIC_ALLOW_DEV_EXTENSION` is not set.
- Test that would catch it: unit test for that build check.

### SEC-11 — Website CSP allows inline scripts, so it does not stop script injection
- Severity: Low
- Status: CONFIRMED (no injection point was found; this is missing defence in depth)
- Where: `Web/landing/src/lib/security-headers.ts:42` (`script-src 'self' 'unsafe-inline'
  'wasm-unsafe-eval' https://apis.google.com`).
- What happens: old finding WEB-4 (no CSP at all) is fixed: there are now frame-ancestors, HSTS,
  Referrer-Policy and a CSP. But with `'unsafe-inline'` any future HTML injection (for example a rich-text
  document rendered carelessly) runs as script, and the site keeps both session tokens where script can
  read them (old WEB-3). `'wasm-unsafe-eval'` itself is fine: it allows compiling WebAssembly only, on the
  website, the extension pages and the desktop webview alike.
- Impact: none today; it removes the safety net under the token storage.
- Fix: move to a nonce-based policy (Next.js middleware sets a per-request nonce; `'strict-dynamic'`), or
  hash the two known inline scripts (theme init, JSON-LD) and drop `'unsafe-inline'`.
- Test that would catch it: extend `security-headers` test: production `script-src` must not contain
  `'unsafe-inline'`.

### SEC-12 — Desktop: still no code signing or updater; sign-in hands a raw Firebase token to the loopback port
- Severity: Low
- Status: CONFIRMED (DSK-10 still open, by the workflow's own comment); the loopback point is a residual
  of a fixed finding
- Where: `.github/workflows/build-desktop.yml:9-10`; `Desktop/src-tauri/tauri.conf.json` (no updater,
  no signing); `Web/landing/src/lib/desktop-signin.ts:17-23`, `Web/landing/src/app/desktop-signin/page.tsx`.
- What happens: (1) An unsigned installer with no update channel means users cannot verify what they
  install and security fixes do not reach them. This app reads text in other apps, so it matters more than
  for most. (2) WEB-1 is fixed (see table below), but the page still cannot tell Yigly Desktop from any other
  local program: a link with any port in the allowed range and any well-formed state shows the "Sign in to
  Yigly Desktop" button, and one click posts a real Firebase ID token to whatever listens there. That needs
  malware already running locally plus a click, so it is low.
- Impact: supply-chain trust for desktop users; token theft only with local malware.
- Fix: sign the installer and add the Tauri updater with a maintainer-held key (already planned). For the
  hand-off, replace the Firebase ID token with a one-time code bound to a verifier the app generated
  (PKCE-style: the app sends a hash in the link, the page asks the backend for a short code for that hash,
  the app redeems it with the verifier), so a token posted to the wrong listener is useless.
- Test that would catch it: backend test for the code exchange (wrong verifier → 401, second use → 401).

### SEC-13 — IP-location databases are downloaded at image build with no integrity check
- Severity: Low
- Status: CONFIRMED
- Where: `backend/scripts/fetch-geoip.sh:34` (`curl` from `download.db-ip.com`, checked only for the
  "MaxMind.com" marker); `backend/Dockerfile` stage 2; `backend/src/safety/geo.ts` (loaded into the API
  process at boot, even while `SAFETY_SINK` is off).
- What happens: every deploy pulls three binary files from a third party over HTTPS and loads them into the
  production process. The reader is pure JavaScript, so the realistic risk is wrong data (wrong country /
  "data centre" flags feeding the bot scores and sign-up country), not code execution.
- Impact: risk scores and geography could be skewed by a tampered or broken file; build depends on a third
  party being up (it does fail soft).
- Fix: pin the month and a SHA-256 per file in the script (bump monthly by PR), or mirror the files in a
  bucket you control. Skip `geo.load()` when neither analytics nor safety needs it.
- Test that would catch it: script test: a file with the right marker but the wrong hash is rejected.

### SEC-14 — Sessions: refresh tokens never rotate; an access token works for an hour after logout or suspension of refresh
- Severity: Low
- Status: CONFIRMED (remaining part of old BE-5; the main part is fixed)
- Where: `backend/src/modules/auth/auth.service.ts:157-188` (refresh returns only a new access token; the
  30-day refresh token is reused), `backend/src/utils/jwt.ts`, `backend/src/middleware/auth.middleware.ts`.
- What happens: logout now really revokes refresh tokens (`tokenGen`), blocked users cannot refresh or sign
  in, and a refresh token is no longer accepted as an access token (BE-1 fixed). What is left: a stolen
  refresh token works for up to 30 days until the user logs out, and there is no reuse detection; an access
  token stays valid until it expires (1 hour) after logout (suspension is enforced at once by the
  blocklist).
- Impact: a longer window for a stolen token. Acceptable for now if written down as a decision.
- Fix: rotate on refresh (issue a new refresh token with a per-token id, store the current id on the user
  document, refuse an older id and bump `tokenGen` when one is replayed). Clients already tolerate a new
  refresh token in the response on Android per the earlier audit; check web, iOS, desktop, extension first.
- Test that would catch it: auth test: refresh twice with the first refresh token → second call 401 and the
  session is revoked.

---

## The three old open items: status on main

| Old id | What it was | Status on main 3fce69ba |
|---|---|---|
| WEB-1 | `/desktop-signin` sent the token to any loopback port without a click | **Fixed.** Port must be 49152–65535, state must be well-formed, the token is sent only after the user clicks, as a form POST body to `http://127.0.0.1:<port>/callback` (`Web/landing/src/lib/desktop-signin.ts`, `app/desktop-signin/page.tsx`); the app checks Origin and its own state and binds the port exclusively (`Desktop/src-tauri/src/auth.rs`). WEB-2 (token in the URL) is fixed by the same change. Residual: SEC-12. |
| BE-11 | Model JSON used and cached without a schema | **Fixed.** `backend/src/utils/ai-output.ts` validates each task's reply (non-empty, length bounds) before use or caching. |
| DATA-6 | User text in shared Redis in clear, MD5 keys | **Fixed in code**: HMAC keys and AES-256-GCM values under `CACHE_KEY_SECRET`; the cache stays off without it (`backend/src/utils/cache.ts`). **In production the cache is simply off** (`REDIS_URL` and `CACHE_KEY_SECRET` both unset), so no user text is in Redis at all. Side effect: SEC-3. If Redis is added later, set `CACHE_KEY_SECRET` at the same time or only the cache stays off while counters also stay in memory. |
| LLM-6 | LanguageTool call without timeout | **Fixed** (`AbortSignal.timeout`, `languagetool.provider.ts:86`); the feature is off by default. |
| LLM-9 | "fresh" tone requests wrote a never-read cache key | **Fixed**: tone and humanize are no longer cached, `fresh` bypasses both ways (`tone.service.ts:87, 153`). |
| DSK-1 | Loopback listener not exclusive | **Fixed** (`SO_EXCLUSIVEADDRUSE`, `auth.rs:185-200`). |
| DSK-3 / DSK-4 / DSK-7 | Write-back into the wrong window; truncated read then SetValue; clipboard history | **Look fixed** (foreground-window checks, `truncated` tracked through write-back, the three clipboard exclusion formats in `text_access/windows.rs`). Read at search depth only, not traced end to end. |
| DSK-5 | Every field read and sent by default, no deny-list | **Fixed**: `auto_check` defaults to false (`settings.rs:67`), fixed deny-list of terminals, password managers, remote desktops and secret field names (`privacy.rs`). |
| DSK-8 | `.env` baked into release; runtime env override | **Fixed** (`build.rs`, `config.rs`: release ignores the environment, https public hosts only, no dev sign-in). |
| DSK-10 | No signing, no updater | **Open** (SEC-12). A CI build now exists. |
| DSK-11 | Unused opener capability | **Fixed** (`capabilities/default.json`). |
| DSK-12 | Integer overflow on server offsets in debug | Not re-checked beyond seeing `saturating_*` in `issue.rs`. |

Other old findings seen fixed while reading (not asked, listed so nobody redoes them): BE-1, BE-2, BE-4,
BE-6, BE-7, BE-9, BE-12, BE-14, BE-15, BE-16, BE-17, BE-19, BE-21, BE-23, DATA-1, DATA-2, DATA-7 (rules
file denies everything), WEB-4 (partly, SEC-11), CI-9. Still open by configuration: BE-13 (email
verification off), BE-25 (SEC-3).

---

## All findings, by severity

| Id | Severity | Status | Title |
|---|---|---|---|
| SEC-1 | High | CONFIRMED | Security checks fail open and production cannot see it |
| SEC-2 | High | CONFIRMED (frequency not measured) | Account deletion does not finish in BigQuery; retention job never runs |
| SEC-3 | Medium | CONFIRMED | Rate limits and free-try caps are in memory in production |
| SEC-4 | Medium | CONFIRMED | Admin grants by email can land on an unverified account |
| SEC-5 | Medium (latent) | CONFIRMED | Safety records keyed by a client-chosen request id |
| SEC-6 | Medium | CONFIRMED | `/admin` reads of user text and profiles are not audited, no named actor |
| SEC-7 | Medium (latent) | CONFIRMED | Safety layer pre-launch gaps: key custody, two dataset settings, no retention |
| SEC-8 | Medium | CONFIRMED | One 60/min per-IP limit covers events, quick checks and paid checks |
| SEC-9 | Low | CONFIRMED | Feedback keeps request id for under-18 / no-consent users |
| SEC-10 | Low | CONFIRMED | Live website accepts the development extension ID |
| SEC-11 | Low | CONFIRMED | Website CSP allows inline scripts |
| SEC-12 | Low | CONFIRMED | Desktop unsigned, no updater; raw token to loopback |
| SEC-13 | Low | CONFIRMED | GeoIP databases downloaded with no integrity check |
| SEC-14 | Low | CONFIRMED | Refresh tokens never rotate; access token lives 1 h after logout |

Noticed outside security (for the reviewer of that area; not verified further): the staff dashboard
cannot sign anyone in against the real API. `GET /v1/admin/analytics/me` answers
`{ success, data: <StaffMe> }` (`analytics-admin.router.ts:102`), but the dashboard's parser accepts only
`data: { meta, data }` (`Analytics/src/api/client.ts` `parse`) and treats anything else as `BAD_RESPONSE`.
The reveal endpoint has the same shape. Also the dashboard calls three user routes that the backend does
not have yet (`users/search`, `users/:uid`, `users/:uid/timeline`), and production has
`ANALYTICS_DASHBOARD_ORIGINS` unset, so a browser on the dashboard site is blocked by CORS anyway.

---

## Checked and found fine

Analytics and staff API
- `/v1/admin/analytics/*`: every route is behind `staffAuth` (Firebase ID token verified with
  `checkRevoked`, Google provider only, verified email, not suspended, role read fresh from Firestore on
  every request). `/bots` and the text reveal need admin/owner. The shared admin key is not accepted there.
  Failed-token limit per IP, per-staff request limit, per-staff text-read limit; `Cache-Control: no-store`.
- An ordinary signed-in user cannot become staff: `users/{uid}.role` is written only by the backend
  (`role: 'user'` at creation, `PATCH /admin/users/:uid` with the admin key); `PUT /v1/user/profile` uses a
  strict schema and a different collection; `firebase/firestore.rules` denies every client read and write.
- BigQuery SQL: screen queries are fixed strings; URL filters are Zod-checked and reach BigQuery only as
  `@parameters`; table names come from a fixed map through `renderSql`, which checks identifiers and refuses
  `${`; every query has a bytes-billed cap. `eraseUser` and `readText` use parameters. No SQL built from
  request input was found.
- Text reveal: audit entry is written first and the read is refused if that write fails; the reader is a
  stub that always answers 501, so no text can leave through it today.
- Text encryption (`safety/text-crypto.ts`): AES-256-GCM, random 12-byte IV, 16-byte tag, bound to row and
  column, key versions for rotation, key never logged, feature off when the key is missing or malformed.
  `safety/hash.ts`: HMAC with a separate key or an HKDF-derived one, never the JWT key itself.
- `/v1/events`: strict schema, event names from an allow-list, prop values that are not short tokens are
  stored as null (no prose), 64 KB body cap, per-minute and per-day caps, no raw IP in analytics, linkable
  fields dropped without consent. `check_results` rows carry counts and rule ids only, no text.
- CORS: `CORS_ORIGINS` unset in production means the built-in list of the three website origins, not `*`.
  The analytics prefix has its own allow-list (case-insensitive path match, `*` ignored) which is empty in
  production. `X-Admin-Key` is not an allowed header. CORS is not relied on for authorisation anywhere.
- `ADMIN_SECRET`: constant-time compare on SHA-256 digests, failed-request limiter in front, 64 characters
  in production, placeholder values refuse to boot, never sent by any client or the dashboard.
- Analytics dashboard (`Analytics/`): strict CSP (no inline script, one API origin), `frame-ancestors
  'none'`, noindex, session-only Firebase persistence, token in the header only, production build refuses
  sample data and localhost, no admin key, no `innerHTML`.

Auth and sessions
- JWT: issuer and audience checked, access/refresh types separated, 32+ character secret enforced,
  placeholder secrets refuse to boot in production. Firebase tokens verified with `checkRevoked`; anonymous
  Firebase accounts refused. `/dev/token` is mounted only when `NODE_ENV=development` (default is
  production). `/docs` and `/docs.json` are 404 in production. `/health` shows no configuration.
- `/v1/try/*`: 300-character cap, language allow-list, validation before counting, per-IP and site-wide
  caps (see SEC-3 for where they are counted). `trust proxy 1` is right for Heroku's router.
- Account deletion needs a Firebase sign-in from the last 5 minutes for the same uid.
- Extension sign-in: one-time state (5 minutes, constant-time compare, single use), sender must be the exact
  website origin and the `/extension-signin` path, `externally_connectable` limited to the website, token
  never in a URL; refresh token kept in the extension origin's IndexedDB, not in `storage.local`; the worker
  checks the sender of every internal message.

New endpoints
- `/v1/documents/*`: every route is under `authMiddleware`; all reads and writes go through
  `users/{uid}/documents/{id}` with the uid from the token, so another user's id is simply not found; ids
  are pattern-checked before reaching Firestore; update schema strips unknown fields; 500-document cap.
- `/v1/grammar/quick`: signed in, own per-user limiter, plan character limit, no model call, no storage.
- `allowRulesFallback`: only changes what the same user gets back when the AI fails; cannot be used to get a
  free AI answer (words are refunded only when the AI did not answer); refused for ranged and clarity checks.
- Paid options (`selection`, `mode: clarity`) are gated on the raw body before validation and fail closed.
- Feedback: strict schema, clipped text sizes, text kept only for a report from a user whose profile allows
  it, another user's request id cannot lend its metadata.
- Personal dictionary and fair-use rolling windows are **not on main** (draft PRs), so there was nothing to
  review.

LLM input and output
- Every free-text field that reaches a prompt is length-capped; every language field is an allow-list
  (BE-2 fixed). Prompts state that the text is material, not instructions. Model replies are schema-checked
  before use. A prompt injection can only change the injector's own answer: the shared cache is off in
  production and, when on, reuses an answer only for the identical text after three different users got the
  same reply.
- No `innerHTML` / `dangerouslySetInnerHTML` on model output in the website (two uses, both static or
  JSON-escaped), the extension (none) or the desktop UI (none). Extension pages and the desktop webview:
  `script-src 'self' 'wasm-unsafe-eval'`, no remote script.
- Extension field policy: inputs, password / one-time-code / card fields, forms that contain a password
  field, opted-out fields and code editors are never read.

Secrets and logs
- No secret found in tracked files (the Google key in `google-services.json` is the public Firebase client
  config; the Redis URL in a test is fake). No `.env`, keystore or service-account file is tracked.
- Production log output: only fixed lifecycle sentences and one fixed "provider refused our account"
  sentence with the provider name and an HTTP status. No user text, token, uid or IP is written by the app.
  New Relic: `allow_all_headers` is off, `Authorization`, cookies, `X-Admin-Key`, `X-Request-ID` and all
  request parameters are excluded; custom events carry model and task names only.
- `NEW_RELIC_ACCOUNT_ID` (36 characters in production): the code only declares it in `env.ts`; nothing
  reads it, so its odd value has no effect.

## Not checked

- Production itself: which commit v38 holds, BigQuery/Firebase IAM, whether `pending_erasures` has entries,
  whether the live Firestore rules match the file in the repo, Netlify header output of the live site.
- Android and iOS (keyboard, accessibility service, storage): out of this pass; the 4 Nov findings AND-*
  and IOS-* were not re-verified.
- Desktop Rust write-back, selection and UI Automation code: read at search depth only (see table); macOS
  and Linux back ends not read.
- The Tibetan rule engine and Harper for worst-case run time on hostile input (a slow rule would let a
  signed-in user tie up the single dyno through `/v1/grammar/quick`); not analysed.
- The aggregation SQL files under `backend/src/analytics/agg/sql/` were not read line by line for consent
  handling (only that they take no request input); `risk.ts` scoring logic was not reviewed.
- Web editor: how `richContent` (TipTap JSON) is loaded back into the editor, and what the website keeps in
  `localStorage` after sign-out (documents and review cache are stored there with the uid).
- Dependency advisories and licences (no install or audit was run, per the brief).
- CI workflows other than a glance at `heroku.sh` boot-test; `sync-heroku-config.yml` was not read.
- Unmerged branches and draft PRs (personal dictionary, fair use, iOS instant check, safety steps beyond
  what is on main).
