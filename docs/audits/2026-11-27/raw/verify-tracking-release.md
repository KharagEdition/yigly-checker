# Verification — tracking and release findings

Audit 2026-11-27, main 3fce69ba. Read-only. Each finding was re-derived from the code; the
reviewers' line numbers were not trusted. Nothing was built, run or called. Production state
(BigQuery contents, Firestore console, Heroku) was not looked at, so "CONFIRMED" means "the code
does this", not "this was seen in production".

Verdicts: CONFIRMED / PARTLY / REJECTED.

---

## Tracking

### TRACK-2 — no profile means no user id; profile only from an optional page — PARTLY
True:
- `allowsPersonalData(null)` is false (`backend/src/domain/profile.ts:85-89`). `userFields` then sets
  `user_id: null, consent: false` (`backend/src/analytics/user-context.ts:58-63`) and `toRow` drops
  `anon_id`, `session_id`, device, `request_id`, region, city (`analytics.service.ts:169-194`).
- The only writer of a profile is `profileRepository.upsert`, called only from
  `PUT /v1/user/profile` (`modules/user/user.router.ts:220-222`). The finding says PATCH; it is PUT.
- No client has an onboarding step. No client code sends `onboarding_age_selected`; `ageGroup` is
  only set on the profile screens (web `ProfilePage.tsx`, Android `ProfileScreen.kt:458`, iOS
  `ProfileModel.swift`). Desktop and Extension never call the profile route at all.
- `user_signed_up` is tracked right after first login through `userFields(uid)`
  (`modules/auth/auth.service.ts:136-152`). No profile can exist yet, so it never has a user id.
  The funnel SQL says the same (`agg/sql/funnel.sql.ts:54-55`). `users_daily` writes `uid: null`
  for these accounts (`snapshot/users-daily.ts:135,151`) and `LATEST_USERS_CTE` keeps only
  `uid IS NOT NULL` (`agg/sql/common.ts:60-66`).

Overstated: "only from the optional profile page". A profile is also created by any preference save:
- web editor header language toggle: `EditorApp.tsx:270` → `savePrefs({interfaceLanguage})`;
  Humanize voice sample: `HumanizePanel.tsx:158`;
- Android app settings language: `AppSettingsViewModel.kt:48-49` → `saveInBackground`.

New problem found while checking (not in the reviewer's text): such a profile has no `ageGroup`.
`defaultConsent(undefined)` gives `analytics: true` (`profile.ts:69-71`,
`profile.repository.ts:33-39`), and `allowsPersonalData` returns true when `ageGroup` is undefined.
So "age unknown → no ids" holds only until the user toggles the UI language once; after that the
user is fully linkable with age still unknown. The comment at `profile.ts:83` promises the opposite.

Severity: High stands for the coverage gap. Add Medium (privacy rule D3) for the
"preference-only profile counts as consent" gap.

### TRACK-4 — "AI failures" counts 4xx and double counts — CONFIRMED
- `api_request` is emitted for every tracked POST with `ok: status < 400 && fallback === null`
  (`middleware/analytics.middleware.ts:89-91,129`). Route-level 400/401/403/429 all give `ok=false`.
- KPI: `event = 'ai_failed' OR (api_request AND ok = 'false')` (`agg/sql/kpis-daily.sql.ts:41-42`);
  same in `errors.sql.ts:22`.
- A real failure produces both events: `classify` emits `ai_failed` for `AI_*` codes and for a
  200 with `fallback: 'rules'` (`server-events.middleware.ts:86-93`), and the same request's
  `api_request` has `ok=false`. Counted twice.

Two small corrections:
- 429s from the general `/v1` limiter are not counted: `apiRequestEvents` is mounted after
  `apiRateLimiter` (`app.ts:161-162`). Word-limit 429s and per-route limiter 429s are counted.
- `who-where.sql.ts:61,93-98` uses `api_request ok=false` only, so there it counts refusals but
  does not double count.

Severity: High stands.

### TRACK-6 — web anon id changes at sign-in, funnel assumes it is kept — CONFIRMED
- `anonIdFor(who)` makes a new id when `who` changes (`Web/landing/src/lib/analytics.ts:59-77`).
  `setAnalyticsUser` flushes the old identity's queue with the old id and no token, then
  `forgetIds()` (`:183-194`); `flush` sets `withToken = who !== "out" && who === identity` (`:321`).
- So no web event ever carries the signed-out `anon_id` together with a `user_id`.
  `identities` is built only from rows with both (`snapshot/identities.sql.ts:33-37`), and the
  funnel joins through it (`funnel.sql.ts:22-36`). The schema comment still says "kept across
  sign-in so funnels can join up" (`events.schema.ts:42`).
- `s2 = did_signup_started OR has_account` (`funnel.sql.ts:91`) hides the gap, as stated.

Severity: High as a correctness defect of the funnel; in practice Medium today because the
aggregate jobs do not run and the dashboard cannot sign in (see below).

### TRACK-9 — accept rate divides by checks; `source`/`rule_id` never sent — CONFIRMED
- `suggestion_shown` is one event per check with a `count` prop: web `useReview.ts:540`, Android
  `CheckSession.kt:239`, iOS `Keyboard/AssistantModel.swift:243`. `suggestion_accepted` is one
  event per fix (web `:736,762`; Android `:364,401`; iOS `:266,286`).
- KPI counts rows of both with `COUNT(*)` (`kpis-daily.sql.ts:47,49`) and `attention.ts:102-118`
  divides accepted by shown. One check with 8 fixes and 6 accepts gives 6.0.
- Props: web sends `type`, `language` and `source: "rules"` only for basic issues
  (`useReview.ts:319-321`); Android `type`, `language` (`CheckSession.kt:526-528`); iOS `type`,
  `language` (`AssistantModel.swift:293-296`). No client sends `rule_id`, none sends `source` on
  `suggestion_shown`, none sends `source: "ai"`. The accept table keeps only
  `source IN ('rules','ai')` (`rules-vs-ai.sql.ts:44-45`), so `shown` is always 0 and `accepted`
  only has web rule accepts.

Nit: on web, `shown` also counts results answered by the rules fallback (`useReview.ts:526-540`),
so "only for AI answers" is not exact for web.

Severity: High stands.

### TRACK-10 — rules-vs-AI comparison bias — CONFIRMED
Checked items:
- AI side is the diff of the raw model text, before `vetoModelEdits`
  (`grammar.service.ts:306` vs `:344-346`).
- A flag with no options is `both` whenever any AI edit overlaps it (`analytics/rules-vs-ai.ts:89-91`).
- `differ` is stored but not read by the aggregate (`rules-vs-ai.sql.ts:9-11,61`); the screen sorts
  by `rulesOnly` under the comment "Most possible false alarms first" (`agg/screens.ts:259-260`).
- The aggregate reads only day, language and counts; no model, provider, engine version or cache
  flag (`rules-vs-ai.sql.ts:22-26`).
- Rows only when rules finish inside the budget, fewer than 4 in flight, `q.checked`, status < 400
  (`rules-vs-ai.capture.ts:68,141,163,174`); AI edits in a script the rules did not read are
  dropped (`:106-108`); `platform: null` (`:205`).

Severity: Medium stands. The size of the effect needs real data.

### TRACK-12 — Android: minors reach Firebase/Amplitude, Crashlytics ignores consent, install id never reset — CONFIRMED
- Install id: created once, cached, never cleared. The only writer is `Analytics.anonId()`
  (`data/analytics/Analytics.kt:230-241`); sign-out only calls `Analytics.setUser(null)`
  (`AuthRepositoryImpl.kt:93,160`). No code edits or removes `ANON_ID`.
- Third parties: the only gate is `consent.analytics == true` (`Analytics.kt:107-108`,
  `AppPreferences.kt:141`). No age check anywhere in the Android analytics code (the only
  `under_18` strings are the option list and its label). The server accepts
  `consent.analytics: true` for an under-18 profile (`profile.schema.ts:42-49`,
  `profile.repository.ts:33-44`). iOS has the age check (`Analytics.swift:359`).
- Crashlytics: `setCrashlyticsCollectionEnabled(!BuildConfig.DEBUG)` (`Analytics.kt:225-228`), no
  consent or age. Only the Crashlytics user id is consent-gated (`:155,168`). `error_shown` codes
  are logged as breadcrumbs (`:181`).
- The backend destination is not gated at all (`:222`), so every Android user sends `anonId`,
  OS version and device model.

Note on reach: a minor must switch analytics on by hand (the server turns it off when the age
group is set to under 18). Severity: Medium stands; the Crashlytics part is a disclosure decision.

### TRACK-13 — expired token bypasses the no-id rule — CONFIRMED (server), reach narrower than written
- `optionalUid` returns undefined for a bad or expired token (`utils/optional-uid.ts:5-12`).
  `userFields(undefined)` returns `{}` (`user-context.ts:59`), so `consent` is undefined and
  `toRow` treats the row as linkable (`analytics.service.ts:169`). `anon_id`, `session_id`,
  device, region and city are stored (`events.router.ts:67-88`).
- Which clients can hit it for a no-consent or under-18 user:
  - Web: no. Signed-in events are sent only when the client-side gate is on
    (`Web/.../analytics.ts:164-168`); a no-consent user sends nothing.
  - iOS: client checks consent and age (`Analytics.swift:359`); not traced further.
  - Android: yes. It sends for everyone with the permanent install id, through a client with
    "no token refresh" (`Analytics.kt:259-265`).
- The signed-out-visitor asymmetry (ids kept) is real and is the documented design
  (`events.router.ts:4-6`).

Severity: Medium stands, as an Android issue together with TRACK-12.

### SILENT-12 / TRACK-7 — Desktop and Extension send no events; no client sends `X-Client-Platform` — CONFIRMED
- `git grep -i "x-client-platform|x-client-version|x-client-tz"` outside `backend/` and `docs/`
  returns nothing. The backend reads them (`safety/request-context.ts:66-67,77`) and CORS allows
  them (`app.ts:107`).
- `git grep` for `v1/events`, `sendEvents` or any analytics SDK in `Desktop/` and `Extension/`
  returns nothing.
- Server rows get `platform = 'server'` (`analytics.service.ts:179`); `check_results.platform`
  is null (`rules-vs-ai.capture.ts:205`).

Side effect: TRACK-11's sentence "the clients already send `X-Client-Platform`" is wrong. No
client sends it. The TRACK-11 fix needs client work too.

Severity: Medium stands.

### Dashboard sign-in mismatch (security.md, unrated note) — CONFIRMED
- `GET /v1/admin/analytics/me` answers `{ success: true, data: <StaffMe> }`
  (`modules/analytics-admin/analytics-admin.router.ts:94-102`).
- The dashboard's `parse` returns a value only when `body.data` is an object containing both
  `meta` and `data`; otherwise it throws `BAD_RESPONSE` for a 200
  (`Analytics/src/api/client.ts:62-71`). `AuthContext.tsx:116-119` then gets an error and
  `classifyAccess` returns `kind: "error"` (`auth/access.ts:32`). A real staff member never
  reaches a screen. Screen routes are fine: they send `data: {meta, data}`
  (`screens.router.ts:144`).
- The reveal route answers `data: text` the same bare way (`analytics-admin.router.ts:143`).
- Three routes are called and do not exist: `users/search`, `users/:uid`, `users/:uid/timeline`
  (`Analytics/src/api/provider.ts:61-63`; the contract marks them "not built yet",
  `contract.ts:61-63`). The backend router has only `/me`, the reveal route and the ten screens
  (`screens.router.ts:160-197`).
- The CORS / `ANALYTICS_DASHBOARD_ORIGINS` part is production config; not checked.

Severity: High for the dashboard (it cannot be used against the real API), no effect on users.
The dashboard's own tests pass because they use the sample provider.

---

## Release

### REL-2 — website Vitest files run by no gate and no deploy — CONFIRMED
- `Web/landing/package.json:12` has `"test": "vitest run"`; 39 tracked `*.test.*` files under
  `Web/landing/src`.
- Local gate, web block: `npm ci`, lint, build, audit (`.github/scripts/pr-gate.sh:246-249`). No test.
- CI gate, web job: lint, build, audit (`.github/workflows/pr-gate.yml:306-320`). No test.
- Deploy: lint only (`deploy-web.yml:93`); `netlify.toml` build is `npm run build`;
  `scripts/deploy-local/*.ps1` run no tests.
- `cmd_tests` has no `check web` line (`pr-gate.sh:149-154`).
- No other package's test config pulls in `Web/landing`.

Severity: High stands.

### REL-3 — `cmd_areas` holes — CONFIRMED
- Backend Tibetan engine paths set backend, extension, web, android; not desktop
  (`pr-gate.sh:64`). `shared/basic-check/*` and `shared/rule-fixtures/*` set extension, web,
  android; not desktop, not backend (`:79`).
- Desktop does use them: `Desktop/src/lib/rules.ts:9` imports `shared/basic-check/basic`;
  `Desktop/src/lib/rules.test.ts:140-163` bundles `shared/basic-check` and `backend/src/utils`.
- `shared/languages/*` and `shared/selection-fixtures/*` fall to `shared/*) android; ios` (`:80`).
  `git grep` finds no reader in `Android/` or `iOS/`. Real readers: backend
  (`tests/unit/language-names.test.ts`, `src/utils/selection-range.ts`), web
  (`src/lib/languages.test.ts`, `editor/selection/fixtures.ts`), Extension
  (`src/core/languages.ts`, `src/core/selection.ts`), Desktop (`src/lib/languages.test.ts`,
  `src-tauri/src/selection.rs`, `popup.rs`). So a change runs two apps that do not read the file
  and none of the four that do.
- `backend/tests/unit/grammar.quick.route.test.ts:326` reads `shared/rule-fixtures`; backend is
  not set for that path.
- Deploy triggers: `deploy-android.yml` only `Android/YiglyChecker/**`; `build-desktop.yml` only
  `Desktop/**`.

Not re-checked: the iOS-resources-as-Android-assets row and the Extension tibetan-engine row.

Severity: High stands.

### REL-5 — `/health` version is a constant; no commit id recorded — CONFIRMED
- `/health` and `/` return `process.env.npm_package_version ?? '1.0.0'` (`backend/src/app.ts:169,180`).
  The image starts with `CMD ["node", "dist/server.js"]` (`backend/Dockerfile:63`), so npm never
  sets that variable.
- No `GIT_SHA`, commit label or build arg in `backend/Dockerfile`, `backend/src`,
  `.github/scripts/heroku.sh`, `deploy-backend.yml` or `scripts/deploy-local/` (grep). The local
  script only prints the short SHA (`deploy-backend.ps1:15,54`).

Severity: High is a little strong for a missing record; Medium-High. It becomes High together
with REL-7, because the deploy check cannot tell old from new.

### REL-6 — no deploy path checks OpenRouter — CONFIRMED
- CI boot test passes only `BOOT_PLAIN_VARS`, the three Firebase vars and the key of
  `AI_PROVIDER`, which must be gemini, openai or anthropic (`heroku.sh:120-121,139-145,153`). It
  checks `/health` and the "initialization failed" log lines (`:176-203`). No AI call.
- CI smoke test and the local script only request `/health`
  (`heroku.sh:288-312`, `deploy-backend.ps1:43-54`).
- `check-ai-models.js` exists in `backend/scripts/` and is referenced only by a doc
  (`docs/engineering/AI-PROVIDER-MONITORING.md:78`). No script or workflow runs it. The only
  `OPENROUTER` mentions in CI are the config sync and a test fixture.

Severity: High stands.

### REL-7 — local deploy can print OK for a release that is not running — PARTLY
True:
- The loop stops at the first 200 from `/health` (`deploy-backend.ps1:44-48`).
- `$before` is read and printed, never compared (`:28-29`). When Heroku makes no new release the
  script still prints "Deployed <sha>" (`:39-41,54`).
- `releases` and `ps` output is printed, not parsed (`:49-50`). CI does more: waits 15 s, checks
  the release status, waits 20 s, checks dyno state, asks again (`heroku.sh:252-260,295-312`).
- `/health` cannot tell old from new (REL-5).

Overstated: "a new dyno that listens and then dies in `initializeServices`". All three init tasks
are `required: false` and their errors are caught and logged (`backend/src/server.ts:49-88`); a
failed init leaves the process up and `/health` at 200. That is a different problem (a broken
provider with a healthy answer, see REL-6), not a crash. A crash after the first 200 from another
cause is still possible and would be missed.

Severity: Medium stands. Not reproduced.

### REL-11 — dependency updates — CONFIRMED
- `dependabot.yml` covers: actions, npm (`/backend`, `/Web/landing`, `/Desktop`, `/Extension`,
  `/tools/rules-bundle`), cargo, gradle, swift (`/iOS/Packages/YiglyCore`), docker.
- Not covered, and tracked in git: `Analytics/package.json`, `firebase/package.json`,
  `iOS/YiglyChecker.xcodeproj/.../Package.resolved` (16 pins, Firebase iOS SDK among them),
  `tools/tibetan-lm/requirements.txt`, `tools/tibetan-lm/swift-bench/Package.swift`.
- No Gradle lockfile or `verification-metadata.xml` is tracked.
- The audit step is "new advisories only" (`pr-gate.sh:157`).
- Bot merges: seven (not six) Dependabot PRs, #288–#294, were merged between 01:03:09 and
  01:04:05 on 27 Nov (`git log`). Whether the local gate was run on each cannot be read from the
  repo; the timing makes it unlikely.

Severity: Medium stands.

### REL-15 — Firestore composite index not in the repo — CONFIRMED (code), production unknown
- `auditRepository.list` adds `where('targetId','==',…)` and then
  `orderBy('createdAt','desc')` (`backend/src/repositories/audit.repository.ts:43-47`), called
  with a target from `modules/admin/admin.router.ts:533`. Firestore needs a composite index for
  an equality filter plus an order on another field.
- `firebase/firebase.json` lists only `rules`; no `firestore.indexes.json` is tracked.
- Whether the index exists in the console was not checked. Without `targetId` the query needs no
  composite index, so only the filtered call is at risk.

Severity: Low for the index alone (one admin read, fails loudly). Medium is fair only for the
wider point that indexes, TTL and rules are deployed by hand with no record.

### REL-20 — `.gitleaks.toml` missing; `.gitignore` has no `.env` rule — CONFIRMED
- No `.gitleaks.toml` in the tree or in git. It is referenced at `pr-gate.sh:207`,
  `PR-RULES.md:156` and `pr-gate.yml:59`.
- All 14 tracked `.gitignore` files were read. The root file has no rule for env files, keystores
  or service-account JSON. `git check-ignore` results:
  - not ignored: `.env` (root), `Extension/.env`, `firebase/.env`, `iOS/.env`, `tools/.env`,
    `x-service-account.json` (root);
  - ignored: `Analytics/.env`, `backend/.env`, `Web/landing/.env*`, `Desktop/.env`,
    `Android/YiglyChecker/*.jks`.
- Extra gap: `backend/.gitignore` lists only `.env`, `.env.local`, `.env.production`, and
  `Desktop/.gitignore` only `.env`, `.env.local`. A `backend/.env.staging` or `.env.backup` is
  not ignored.

Severity: Low stands. `Extension/.env` is the most likely real case (the build tool reads env files).

---

## Summary

| Id | Verdict | Corrected severity |
|---|---|---|
| TRACK-2 | PARTLY: mechanism and "sign-up event never has a user id" true; "only the profile page" false (language toggle and voice sample also create a profile); new gap: preference-only profile counts as consent with age unknown | High (coverage) + Medium (new consent gap) |
| TRACK-4 | CONFIRMED (general-limiter 429s are not counted; who-where does not double count) | High |
| TRACK-6 | CONFIRMED | High as a defect; Medium today (jobs and dashboard not running) |
| TRACK-9 | CONFIRMED | High |
| TRACK-10 | CONFIRMED (effect size unknown) | Medium |
| TRACK-12 | CONFIRMED | Medium |
| TRACK-13 | CONFIRMED on the server; reaches Android only, not web | Medium |
| SILENT-12 / TRACK-7 | CONFIRMED; TRACK-11's "clients already send the header" is wrong | Medium |
| Dashboard sign-in mismatch | CONFIRMED (`/me` and reveal envelope; three routes missing); CORS part not checked | High for the dashboard, no user impact |
| REL-2 | CONFIRMED | High |
| REL-3 | CONFIRMED (two table rows not re-checked) | High |
| REL-5 | CONFIRMED | Medium-High |
| REL-6 | CONFIRMED | High |
| REL-7 | PARTLY: first-200 stop, unused `$before`, unparsed output true; "dies in initializeServices" false (init errors are caught) | Medium |
| REL-11 | CONFIRMED (seven bot merges, not six; "no gate run" inferred from timing) | Medium |
| REL-15 | CONFIRMED in code; index state in production unknown | Low (index) / Medium (process) |
| REL-20 | CONFIRMED; backend and Desktop ignore files also miss `.env.*` | Low |
