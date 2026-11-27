# Release engineering and CI review (REL) — 2026-11-27, main 3fce69ba

Scope: the PR gate (CI and local), deploys (CI workflows and `scripts/deploy-local`), secrets and supply
chain, Firestore rules, Docker/Heroku, repo hygiene. Read-only; no gate, build or outside service was run.
Production facts come from `production-facts.md` only.

The situation that shapes every finding: GitHub Actions is billing-blocked, so **no CI check and no CI
deploy runs**. What is left is (a) `pr-gate.sh local`, run by the same AI agent that wrote the change, and
(b) two PowerShell deploy scripts. The CI design is good; most of it is switched off right now, and
several of its protections have no local stand-in.

---

### REL-1 — The scheduled jobs (retention, erasure retry, analytics) have never run in production
- Severity: High
- Status: CONFIRMED (from the code and docs plus `production-facts.md`: "No add-ons"; I did not query Heroku)
- Where: `docs/privacy/RETENTION.md:47-51`; `docs/analytics/ANALYTICS-JOBS.md:6-11`;
  `backend/src/jobs/retention.ts:1-22`; `backend/src/services/retention.service.ts:35,61`;
  `backend/src/modules/user/account.service.ts:74,101`; `backend/Dockerfile:63` (only `node dist/server.js`)
- What happens: four jobs are documented as "Heroku Scheduler" jobs: `retention.js` (daily),
  `analytics-snapshot.js` (daily), `analytics-aggregate.js` (hourly), and `retention.js --backfill` (once).
  Nothing in the server process calls `retentionService.run()` (only `jobs/retention.ts` does), and the
  app has no Scheduler add-on. So: feedback text is never emptied after 180 days; the audit log is never
  trimmed; a BigQuery erasure that failed during account deletion is written to `pending_erasures` and
  **never retried** (the doc says "usually the next daily run"); the `--backfill` was never run; the
  dashboard tables `analytics.agg_*`, `users_daily`, `identities` are never written, so every dashboard
  screen merged today will be empty or stale.
- Impact: the published retention promises are not kept, and a deleted account can keep rows in BigQuery
  for good. The analytics work of 12 PRs shows nothing. Nobody is told: a job that never starts logs nothing.
- Fix: add the Heroku Scheduler add-on and the three jobs (owner step), run `retention.js --backfill` once.
  Then make it visible: have each job write a `last_run` document (job name, time, ok) and have `/health`
  or an admin route report "job X last ran N hours ago"; alert in New Relic when a job is older than 2×
  its period. Put the step in the release checklist (end of this file).
- Test that would catch it: the alert above. A unit test cannot see a missing add-on.

### REL-2 — The website's 39 test files are run by no gate and no deploy
- Severity: High
- Status: CONFIRMED
- Where: `Web/landing/package.json` (`"test": "vitest run"`); `.github/scripts/pr-gate.sh:245-250` (lint, build,
  audit only); `.github/workflows/pr-gate.yml:305-320` (same); `.github/workflows/deploy-web.yml:92-93` (lint
  only); `pr-gate.sh:149-154` (`cmd_tests` has no web line); `docs/engineering/PR-RULES.md:70` still says "a test
  once a test runner is added"
- What happens: `Web/landing/src` holds 39 Vitest files (auth, session, account deletion, API client,
  security headers, the editor's review and basic check, the shared language list). Neither the local gate nor
  the CI gate nor the deploy runs `npm test` for the website. A change that breaks any of them merges and
  deploys with a green gate. The "source changed, tests changed" rule also skips the website, so new web
  code needs no test. Example already merged this way: the Dependabot bump of seven editor packages
  (`3c1f97ed`, tiptap 3.34 → 3.35) on 27 Nov.
- Impact: the website is the main product surface (most production traffic in the log sample is the web
  editor). Its regression tests exist but protect nothing. Tests that are never run also rot: some may
  already fail.
- Fix: in `pr-gate.sh cmd_local` add `run_step "web: unit tests" bash -c "cd Web/landing && npm test"`
  before the build; add `- run: npm test` to the `web` job in `pr-gate.yml` and to the `lint` job in
  `deploy-web.yml`; add a `check web '^Web/landing/src/' '^Web/landing/.*\.test\.' ...` line to `cmd_tests`;
  update PR-RULES §4. First run the suite once by hand and fix what fails.
- Test that would catch it: add a case to `.github/scripts/tests/workflows.test.sh`: every directory with
  a `"test"` script in `package.json` must appear in `pr-gate.sh` and `pr-gate.yml` with `npm test`.

### REL-3 — A change in shared code does not run the tests of every app that uses it
- Severity: High
- Status: CONFIRMED (each row checked against the imports)
- Where: `.github/scripts/pr-gate.sh:57-82` (`cmd_areas`); `.github/workflows/deploy-android.yml:14-17`;
  `.github/workflows/build-desktop.yml:14-16`
- What happens:

  | Changed path | Gate runs | Also used by (not run) | Proof |
  |---|---|---|---|
  | `shared/basic-check/*`, `backend/src/utils/tibetan/*`, `grammar-diff.ts`, `language.detector.ts`, `backend/src/utils/basic-check/*` | backend, extension, web, android | **Desktop** | `Desktop/src/lib/rules.ts`, `Desktop/src/windows/Rules.tsx` import `shared/basic-check/basic` and `words`; `Desktop/src/lib/rules.test.ts` tests it |
  | `shared/languages/languages.json` | android, ios (neither reads it) | **backend, web, extension, desktop** | `backend/tests/unit/language-names.test.ts:27`, `Web/landing/src/lib/languages.test.ts:7`, `Extension/tests/unit/core/languages.test.ts:10`, `Desktop/src/lib/languages.test.ts:2` |
  | `shared/selection-fixtures/*` | android, ios (neither reads it) | **web, extension, desktop (Rust), backend** | `Web/landing/src/components/editor/selection/fixtures.ts`, `Extension/src/core/selection.ts`, `Desktop/src-tauri/src/selection.rs`, `backend/src/utils/selection-range.ts:14` |
  | `shared/rule-fixtures/*` | extension, web, android | **backend** | `backend/tests/unit/grammar.quick.route.test.ts:326` |
  | `iOS/Keyboard/Resources/*`, `iOS/Packages/YiglyCore/Sources/YiglyEnglish/Resources/*` | ios | **Android** (ships these files as assets) | `Android/YiglyChecker/app/build.gradle.kts:160-166` |
  | `Extension/src/bg/tibetan-engine*` | extension | backend | `backend/tests/unit/tibetan-extension-contract.test.ts` |

  Two deploy triggers have the same hole: Deploy Android fires only on `Android/YiglyChecker/**`, although the
  app ships `shared/rules-bundle/yigly-rules.min.js` and the iOS resource folders; Build Desktop fires only on
  `Desktop/**`. A Tibetan rule fix reaches the website (deploy-web.yml lists the shared paths) but not a
  new Android build or Desktop installer.
- Impact: a rule or contract change can break Desktop, or the language list of four apps, with a green
  gate. This is the "one copy of the rules in every app" design; the gate does not follow it.
- Fix: in `cmd_areas`: add `desktop=true` to the line-64 and line-79 cases; add cases
  `shared/languages/*) backend=true; web=true; extension=true; desktop=true ;;` and
  `shared/selection-fixtures/*) backend=true; web=true; extension=true; desktop=true ;;` above `shared/*`;
  add `backend=true` to `shared/rule-fixtures/*`; add
  `iOS/Keyboard/Resources/*|iOS/Packages/YiglyCore/Sources/YiglyEnglish/Resources/*) ios=true; android=true ;;`
  above `iOS/*`; add `backend=true` for `Extension/src/bg/tibetan-engine*`. Add `shared/rules-bundle/**` and
  the two iOS resource folders to `deploy-android.yml` paths, and `shared/basic-check/**` plus the backend
  rule paths to `build-desktop.yml`.
- Test that would catch it: `.github/scripts/tests/pr-gate-tests.test.sh` already tests the script; add
  cases "touching X sets areas Y". Better: a test that greps every app for `../shared/<dir>` and
  `../backend/src` imports and fails when `cmd_areas` does not map that directory to that app.

### REL-4 — With CI off, the gate is the author's word, and the local gate is weaker than the CI gate
- Severity: High
- Status: CONFIRMED
- Where: `.github/scripts/pr-gate.sh:193-199, 220-296`; `.github/workflows/pr-gate.yml:50-51, 94-115, 134-250`;
  `.github/workflows/pr-rules.yml:40-85`; `.claude/skills/pr-check/SKILL.md`
- What happens: what CI runs and `pr-gate.sh local` does not:
  1. **Static security scan (Semgrep).** Not in the script at all. Semgrep is not installed on the deploy PC.
  2. **Independent AI review.** CI runs a separate Claude with read-only tools that treats the PR as
     untrusted. Locally the script only prints "Next: security review"; the review is done by the same
     agent that wrote the code, inside the same session (`/pr-check`).
  3. **Main's copy of the gate.** CI runs `git show "$BASE:.github/scripts/pr-gate.sh"`. Locally the
     branch's own copy runs, so a branch that edits the script is judged by its own edit.
  4. **PR description and `gate-change` label checks** (`cmd_body`, pr-rules.yml step 3) are not part of `local`.
  5. **Backend and web jobs on a CI-only change** (`ci == 'true'` runs them in CI, not locally).
  6. **Hard failures become warnings**: no gitleaks → "CI will scan anyway"; no jq → audit skipped; no
     Swift and no running Docker → "CI will run them"; `git fetch` failed → compares with a stale
     `origin/main`. None of these count as a failure, and "CI will…" is not true today.
  7. **Boot test with the real config** (deploy-backend.yml) has no local stand-in (LOCAL-DEPLOY.md says so).
  Nothing records that the gate ran: no check run, no file, no hash. The merge history shows the result:
  12 analytics PRs merged between 09:58 and 10:04 on 27 Nov, and 6 Dependabot PRs merged within one minute
  at 01:03 (one of them bumps the AI-review action in `pr-gate.yml`, a gate change).
- Impact: one AI session can write a change, attest its own gate and review, and the owner merges on that
  text. Any mistake in the session (skipped area, a warning read as a pass, a weakened script) ships.
- Fix (until Actions is back): (a) make `local` strict by default: missing gitleaks/jq/Swift+Docker and a
  failed fetch are failures unless `ALLOW_SKIP=...` names them; (b) run main's script:
  `git show origin/main:.github/scripts/pr-gate.sh | bash -s local` when the branch changes it; (c) add
  Semgrep to `cmd_local` (same pinned version and flags as pr-gate.yml:98-104); (d) have `local` write a
  result file (head SHA, areas, each step's result, tool versions) that is pasted into the PR, and have the
  owner's merge step check that the SHA in it equals the PR head; (e) the review of an AI-written PR is done
  by a fresh session that did not write it. The cheapest real fix is paying for Actions minutes or a
  self-hosted runner on the deploy PC: the whole CI design then works again.
- Test that would catch it: `pr-gate-tests.test.sh` case: with `gitleaks` absent from PATH, `local` exits
  non-zero.

### REL-5 — Nothing records which commit is live
- Severity: High
- Status: CONFIRMED
- Where: `backend/src/app.ts:176-182`; `scripts/deploy-local/deploy-backend.ps1:35-54`;
  `scripts/deploy-local/deploy-web.ps1:62-72`; `production-facts.md` ("Which commit v38 holds is not verified")
- What happens: `/health` returns `version: process.env.npm_package_version ?? '1.0.0'`. The container starts
  with `node dist/server.js`, not through npm, so that variable is unset and the answer is always `1.0.0`.
  The image carries no commit id. Heroku releases read "Deployed web (d07628c4d147)", an image digest that
  maps to no commit. The deploy script prints the short SHA to the terminal and keeps it nowhere. The
  website gets a Netlify message "local deploy <sha>", which is the only record on either side.
- Impact: "is the fix live?" cannot be answered. From the timestamps, v38 (12:30 IST) is most likely
  `e3948df6` (merged 10:04; #322 at 12:33 only touches `.github`), so the backend probably equals main,
  but that is a guess. During an incident a rollback target is also a guess. The same blind spot
  made the OpenRouter outage hard to date.
- Fix: `backend/Dockerfile`: `ARG GIT_SHA=unknown` and `ENV GIT_SHA=$GIT_SHA` in the production stage;
  pass `--build-arg GIT_SHA=$sha` in `deploy-backend.ps1` and `build-args` in `deploy-backend.yml`; return
  `commit: process.env.GIT_SHA` from `/health` (a commit id of a private repo is not sensitive); after the
  release the script reads `/health` until `commit` equals `$sha` (this also fixes REL-7). Same for the
  website: `NEXT_PUBLIC_GIT_SHA` in a `<meta>` tag and the script checks it. Append one line per deploy to
  a tracked `docs/engineering/DEPLOY-LOG.md` (date, part, SHA, release, who).
- Test that would catch it: a backend unit test that `/health` returns `GIT_SHA`; a `local-deploy.test.sh`
  line that the script passes `GIT_SHA` and compares it.

### REL-6 — No deploy path checks that the primary AI provider answers; the check is three manual steps
- Severity: High
- Status: CONFIRMED
- Where: `.github/scripts/heroku.sh:120-121, 139-145, 196-203` (boot test passes only the `AI_PROVIDER` key,
  which is `gemini`); `scripts/deploy-local/deploy-backend.ps1:43-54` (only `/health`);
  `docs/engineering/AI-PROVIDER-MONITORING.md:49-82`; `docs/engineering/LOCAL-DEPLOY.md:50-54`
- What happens: this is the class of the 5–26 Nov incident. The CI boot test proves Firestore and the
  `AI_PROVIDER` (Gemini) key work; OpenRouter, which answers first in the chain, is never given to the boot
  container and never called. The local script checks `/health` only. The real check exists
  (`backend/scripts/check-ai-models.js`, and a New Relic query) but as a manual step after the deploy, to
  be remembered by whoever deploys, usually an AI session at the end of a long task.
- Impact: a revoked or wrong OpenRouter key, a removed model id or a library change deploys green again,
  and the fallback hides it again.
- Fix: make it the last step of `deploy-backend.ps1` (and of `heroku.sh smoke-test`): run
  `check-ai-models.js` on a one-off dyno exactly as the doc shows, and fail the deploy loudly (with the
  rollback command) unless every line is `OK`. It costs a few small billed calls per deploy. Keep the New
  Relic alert as the second line.
- Test that would catch it: `local-deploy.test.sh`: the backend script contains `check-ai-models`.

### REL-7 — The local backend deploy can print "OK" for a release that is not running
- Severity: Medium
- Status: PLAUSIBLE (logic read end to end; not reproduced, since that needs a production deploy)
- Where: `scripts/deploy-local/deploy-backend.ps1:28-29, 40-54`; compare `.github/scripts/heroku.sh:252-289,
  305-331`
- What happens: after `container:release` the script polls `/health` every 10 s and stops at the **first**
  200. CI does more for good reasons written in its comments: it waits 15 s because Eco has no preboot
  (the old dyno may still answer), confirms a new release version with status `succeeded`, then waits
  20 s, checks the dyno state is not `crashed`, and asks again. Locally: (1) a 200 from the old dyno, or
  from a new dyno that listens and then dies in `initializeServices` (the server listens first:
  `backend/src/server.ts:137-147`), passes; (2) `$before` is read but never compared, so "Deployed <sha>" is
  printed even when Heroku made no release; (3) the last lines print `releases` and `ps` but nobody parses
  them.
- Impact: a crash-looping backend with a green deploy message; found by users.
- Fix: wait for `/health` to report the new commit (REL-5), then sleep 20 s, check `heroku ps` shows `up`,
  and ask `/health` again; compare the release version with `$before` and say "no new release" when equal.
- Test that would catch it: static check in `local-deploy.test.sh` for the commit comparison and the
  second health check.

### REL-8 — "Sync Heroku Config" would overwrite a key fixed on Heroku with the old GitHub secret
- Severity: Medium
- Status: PLAUSIBLE (the workflow is confirmed; whether the GitHub secret is stale cannot be read)
- Where: `.github/workflows/sync-heroku-config.yml:43-54, 71-79`; `.github/README.md:52` (the list there
  leaves out `OPENROUTER_API_KEY`)
- What happens: the workflow PATCHes twelve values from GitHub secrets onto Heroku, among them
  `OPENROUTER_API_KEY` and `REDIS_URL`, and hard-codes `AI_PROVIDER=gemini`. Its check
  (`heroku.sh check-config`) validates the Gemini key only. If the OpenRouter key was repaired on Heroku
  on 26 Nov and the GitHub secret was not, the next run of this workflow (it will work again once billing
  is fixed) silently puts the dead key back. A stale `REDIS_URL` secret would likewise re-add a Redis
  that production no longer has.
- Impact: the same three-week outage, re-created by a routine button.
- Fix: decide one source of truth. Simplest: Heroku is the truth; delete the workflow, or cut it down to
  first-time setup and make it refuse to change a var that already exists unless an input names it. Until
  then, update the GitHub secret whenever a Heroku var changes, and add `OPENROUTER_API_KEY` to the README table.
- Test that would catch it: REL-6's model check as the workflow's last step.

### REL-9 — "The owner must do X after merge" steps live in a dozen documents and no list
- Severity: Medium
- Status: CONFIRMED (list below is what I found; there is no checklist file)
- Where and what (each is a manual step that code on `main` now depends on):

  | Step | Source | State per production-facts |
  |---|---|---|
  | Heroku Scheduler add-on + 3 jobs + `retention.js --backfill` once | `docs/privacy/RETENTION.md:47-51`, `docs/analytics/ANALYTICS-JOBS.md:6-11` | not done (REL-1) |
  | `ANALYTICS_DASHBOARD_ORIGINS` (dashboard CORS) | `ANALYTICS-JOBS.md` config table | not set |
  | `SAFETY_SINK`, `SAFETY_HASH_KEY`, `SAFETY_TEXT_KEY` (+ back the key up) | `backend/.env.example:116+`, `backend/src/config/env.ts:137-148` | not set (safety layer off; privacy text first) |
  | `CACHE_KEY_SECRET`, `REDIS_URL` | `backend/src/config/env.ts:160+` | not set (REL-14) |
  | `GEOIP_LOCATION` choice (City = +137 MB) | `backend/src/safety/geo.ts:10-11` | not set → City (REL-13) |
  | BigQuery roles for the service account (Data Editor, Job User); a project-wide daily query quota | `backend/.env.example:95-96`, `ANALYTICS-JOBS.md` Cost | unknown |
  | Deploy Firestore rules by hand; check the console matches | `firebase/README.md:20-27` | unknown |
  | Firestore TTL policy on `blocked_users.expireAt` ("maintainer turns it on") | `docs/privacy/RETENTION.md` tombstone row | unknown |
  | Firestore composite index for the audit log (REL-15) | not written anywhere | unknown |
  | New Relic alert conditions ("set up once") | `docs/engineering/AI-PROVIDER-MONITORING.md:23` | unknown |
  | After every backend deploy: the AI provider check | `AI-PROVIDER-MONITORING.md:49` | manual (REL-6) |
  | Analytics dashboard: its own Netlify site, env values, staff roles | `Analytics/README.md:74-91` | "not set up yet" |
  | Website deploy by the owner (`deploy-web.ps1`; agents cannot see the Netlify login) | `LOCAL-DEPLOY.md:26-28` | per deploy |
  | Android / iOS / Desktop / extension releases | `LOCAL-DEPLOY.md:61-68` | none from here (REL-19) |
  | GitHub secret kept equal to Heroku for synced vars | REL-8 | unknown |

- What happens: a PR adds a config var, job, index or rule; its description says "owner: set X"; the PR is
  merged with eleven others in six minutes; the step is done or not, and nothing shows which. The
  OpenRouter outage was a key that nobody knew was wrong; these are the same kind of fact.
- Impact: features that are merged, deployed and silently off (analytics jobs, retention), and no way to
  audit production against the repo without asking the owner.
- Fix: one tracked file, `docs/engineering/PRODUCTION-STATE.md`: a table of every config var (name, needed
  for what, set yes/no, date), add-on, scheduled job, Firestore index/TTL/rules deploy date, New Relic alert.
  Add a PR-template line "Manual steps after merge: none | …", and a gate rule: a PR that adds a name to
  `backend/src/config/env.ts` or `.env.example` must touch that file. A read-only script
  (`heroku config` names only, as production-facts.md did) can diff the file against production at each deploy.
- Test that would catch it: the gate rule above; the diff script in the deploy script.

### REL-10 — The deploy PC runs an unpinned Heroku CLI with the owner's login
- Severity: Medium
- Status: CONFIRMED
- Where: `scripts/deploy-local/deploy-backend.ps1:20,25,28,40,43,49,50`; `docs/engineering/LOCAL-DEPLOY.md:34,58`;
  `docs/engineering/AI-PROVIDER-MONITORING.md:66,79`; also `.github/workflows/pr-gate.yml:71-72, 98, 356`
- What happens: every backend deploy runs `npx --yes heroku@latest` about eight times: whatever npm serves
  as `latest` at that minute, with all its dependencies, executes on the one PC that holds the Heroku
  session (full control of production and its config vars) and the `gh` login. The Netlify CLI is pinned
  (`netlify-cli@27.16.2`) and a test keeps it equal to CI; Heroku is not. Smaller cases in CI: the gitleaks
  binary is downloaded without a checksum; Semgrep is installed by version, not hash; the iOS job's
  `container: swift:6.0` (and the local `docker run swift:6.0`) is a moving tag, although the README says
  images are pinned by digest (the test covers Dockerfiles only).
- Impact: one bad CLI release or a hijacked dependency gets production credentials. Low likelihood, total
  impact.
- Fix: pin `heroku@<exact version>` in `common.ps1` beside `NetlifyCli`, use it everywhere, and add a
  `local-deploy.test.sh` line that forbids `@latest`. Add `sha256sum -c` for gitleaks; pin `swift:6.0@sha256:…`
  in both places and extend `workflows.test.sh` to `container:` lines.
- Test that would catch it: the two test lines named above.

### REL-11 — Dependency updates: three package directories are not watched, and bot PRs merge with no checks
- Severity: Medium
- Status: CONFIRMED
- Where: `.github/dependabot.yml` (whole file); `Analytics/package.json`, `firebase/package.json`,
  `iOS/YiglyChecker.xcodeproj/.../Package.resolved`, `tools/tibetan-lm/requirements.txt`;
  `.github/scripts/pr-gate.sh:164-188`
- What happens: Dependabot covers backend, Web/landing, Desktop, Extension, Desktop/src-tauri, Android,
  tools/rules-bundle, iOS/Packages/YiglyCore, the backend Dockerfile and Actions. Not covered: **Analytics**
  (a staff dashboard that handles Firebase sign-in and can reveal user text), **firebase/** (dev tool only),
  the iOS app's own Swift packages (only YiglyCore is listed), `tools/tibetan-lm` (pip). The audit rule only
  blocks advisories a PR *adds*; "existing advisories are tracked separately" (PR-RULES §6) but no file or
  job tracks them, and with CI off nothing runs `npm audit` on a schedule. Dependabot still opens PRs (it
  is not an Actions job), and six were merged in one minute on 27 Nov with no gate (the bot cannot run the
  local gate). Gradle has no lockfile or `verification-metadata.xml`, so Android dependency versions are
  not pinned by hash.
- Impact: known-vulnerable packages can sit in Analytics unnoticed; a bot bump goes to production untested.
- Fix: add `npm` entries for `/Analytics` and `/firebase` and a `swift` entry for `/iOS`; before merging a
  bot PR, check it out and run `pr-gate.sh local` (one command; say so in PR-RULES §6); add a monthly
  `npm audit --omit=dev` over all seven directories to the release checklist until CI returns.
- Test that would catch it: `workflows.test.sh`: every tracked `package.json`, `Cargo.toml`, `Package.swift`
  and Dockerfile directory has a `dependabot.yml` entry.

### REL-12 — Four products are never built the way they ship before merge
- Severity: Medium
- Status: CONFIRMED (gate content); PLAUSIBLE (that a specific break exists today)
- Where: `pr-gate.sh:251-272`; `pr-gate.yml:322-385`; `Desktop/package.json:10`;
  `Android/YiglyChecker/app/build.gradle.kts:126-129`; `.github/workflows/build-desktop.yml`, `deploy-android.yml`
- What happens:
  - **Desktop**: the gate runs `cargo test` and `npm test` (Vitest, which does not type-check). The type check
    is inside `npm run build` (`tsc --noEmit && vite build`), which only Build Desktop runs, after merge, and
    that workflow is blocked. There is no lint. A TypeScript error or a Tauri bundling error merges green.
  - **Android**: the gate builds debug. The release build is minified (`isMinifyEnabled = true`) and is
    only built by Deploy Android (blocked). The app now loads QuickJS through JNI (`quickjs-kt`) and no keep
    rule for it is in `app/proguard-rules.pro`; whether the library's own rules are enough is unverified.
    No Android lint.
  - **iOS**: only `YiglyCore` is tested (Linux). The app and the keyboard extension are compiled by nothing.
  - **Backend image**: no gate builds `backend/Dockerfile`; a broken Dockerfile or `fetch-geoip.sh` is found
    at deploy time (the live app stays unchanged, so the cost is a failed deploy, not an outage).
- Impact: 25 merges to Android, 22 to the extension, 15 to iOS and 27 to Desktop since 4 Nov have had no
  release-shaped build. The first real release will surface all of it at once.
- Fix: gate: add `npx tsc --noEmit` (and `vite build`) to the Desktop steps; add `:app:lintDebug` and, when
  `Android/**/proguard-rules.pro`, Gradle files or JNI libraries change, `:app:assembleRelease` with the
  debug keystore; add `docker build backend` when `backend/Dockerfile`, `backend/scripts/**` or
  `backend/package*.json` change. iOS needs a Mac: keep a dated "last built on a Mac at <sha>" line in
  `iOS/README.md`.
- Test that would catch it: the steps are the test.

### REL-13 — IP-location data is optional at build time in both deploy paths, and its default costs 137 MB
- Severity: Medium
- Status: CONFIRMED (silent skip); PLAUSIBLE (memory pressure; not measured here)
- Where: `backend/Dockerfile:24-29`; `backend/scripts/fetch-geoip.sh:44-53`;
  `scripts/deploy-local/deploy-backend.ps1:35-37`; `.github/workflows/deploy-backend.yml:122-133`;
  `backend/src/config/env.ts:154`; `backend/src/server.ts:146`; `backend/src/safety/geo.ts:10-11`
- What happens: (1) the image downloads three DB-IP files on every code change. If the download fails
  (DB-IP down, rate limit, new month's file missing and the fallback fails) the build prints a warning and
  **succeeds**; neither deploy path sets `GEOIP_REQUIRED=1`, and neither looks for the warning. The backend
  then logs once and stores empty country/city/network fields. (2) `GEOIP_LOCATION` is not set in
  production, so the default `city` loads City + ASN: about 137 MB by the repo's own measurement, on an Eco
  dyno with 512 MB that also holds Node, New Relic, Firestore, BigQuery and the Harper WebAssembly engine.
  This started with v38 today. Heroku does not kill at the limit; it swaps (R14) and requests get slow.
- Impact: (1) analytics "who and where" and the bot flags silently lose their input for a whole release:
  another quiet degradation. (2) possible slow responses for everyone.
- Fix: pass `--build-arg GEOIP_REQUIRED=1` in both deploy paths (a failed download then stops the deploy
  before anything changes; re-run later). Set `GEOIP_LOCATION=country` on Heroku until memory is measured
  under load, and record the choice (REL-9). Add a New Relic alert on Heroku `R14` log lines.
- Test that would catch it: `local-deploy.test.sh` and `workflows.test.sh`: both paths contain `GEOIP_REQUIRED=1`.

### REL-14 — One sleeping dyno, no Redis: limits and caches reset on every sleep, restart and deploy
- Severity: Medium
- Status: CONFIRMED (mechanism); PLAUSIBLE (user-facing cold-start time; not measured)
- Where: `backend/src/utils/shared-counter.ts:1-8, 38-52`; users of it: `middleware/rateLimit.middleware.ts`,
  `middleware/write-caps.middleware.ts`, `modules/try/try.router.ts`, `modules/events/events.router.ts`,
  `modules/feedback/feedback.router.ts`, `modules/admin/admin.router.ts`; `docs/privacy/RETENTION.md` ("AI
  result cache | Redis"); `production-facts.md` (Eco, 1 dyno, no `REDIS_URL`, no add-ons)
- What happens: the counters are written for Redis and fall back to process memory. Production has no
  Redis, so every rate limit and daily cap (including the signed-out "try" endpoints that spend AI money)
  lives in one process. An Eco dyno sleeps after 30 minutes without traffic, restarts at least daily, and
  restarts on every deploy and config change (four deploys in the last 36 hours): each time all counters
  go to zero. The shared AI result cache is likewise gone (each check pays for a model call again).
  After a sleep the first user waits for the dyno to boot (Node, New Relic, Firestore, the 127 MB geo file,
  Harper) before any answer.
- Impact: abuse limits that an attacker can outwait; AI spend the cache was meant to save; a slow first
  check for the first visitor after any quiet half hour, which for a small product is most first visits.
- Fix: decide and write down (REL-9): either set `REDIS_URL` (Upstash free tier is what the code expects)
  plus `CACHE_KEY_SECRET`, or accept memory-only and say so in `.github/README.md` and `RETENTION.md`. For
  the sleep: move to a Basic dyno (no sleep), or accept and show a "waking up" state in the clients.
  Measure cold start once and write the number down.
- Test that would catch it: a New Relic alert on boot count per day; the production-state file.

### REL-15 — Firestore indexes, TTL policies and the rules deploy are not in the repo's deploy path
- Severity: Medium
- Status: PLAUSIBLE (the query is confirmed; whether the index exists in the console cannot be read)
- Where: `backend/src/repositories/audit.repository.ts:43-48` (called from `modules/admin/admin.router.ts:533`);
  `firebase/firebase.json` (rules only, no `indexes`); `firebase/README.md:20-27`
- What happens: `auditRepository.list(limit, targetId)` runs `where('targetId','==',…).orderBy('createdAt','desc')`.
  Firestore needs a composite index for that. The repo has no `firestore.indexes.json`, so the index
  exists only if someone clicked the link in the error once. Without it the admin "audit log for this
  user" call fails. The rules file is deny-all and correct (see "Checked and found fine"), but it is
  deployed by hand, by nobody in particular, and nothing shows that the published rules equal the file.
  The TTL policy for `blocked_users.expireAt` is the same kind of console-only setting.
- Impact: an admin tool that fails when it is needed (an abuse or privacy request); rules drift nobody sees.
- Fix: add `firebase/firestore.indexes.json` with the `audit_log (targetId ASC, createdAt DESC)` index and
  the TTL field override, reference it in `firebase.json`, and deploy both with
  `firebase deploy --only firestore` (owner). Record the deploy date in the production-state file.
- Test that would catch it: the emulator test in `firebase/test` can run the query with the indexes file loaded.

### REL-16 — Files that decide what ships are outside the gate's "CI change" rules
- Severity: Low
- Status: CONFIRMED
- Where: `pr-gate.sh:81` (`.github/*` only → `ci=true`); `pr-rules.yml:71` and `deploy-guard.sh:21` (label paths);
  `scripts/deploy-local/*.ps1`; `.github/scripts/tests/local-deploy.test.sh`; `firebase/` (no area)
- What happens: (1) `scripts/deploy-local/` is today's only deploy path, and LOCAL-DEPLOY.md calls it
  ".github-level release safety", but a PR that edits it sets no area, runs no test (its test lives under
  `.github/scripts/tests` and runs only when `.github/` changes) and needs no `gate-change` label. A PR could
  drop the "only origin/main" check unnoticed. (2) `backend/Dockerfile`, `backend/scripts/fetch-geoip.sh`,
  `netlify.toml` and `Analytics/netlify.toml` change what is deployed and need no label either.
  (3) `firebase/` maps to no area: `firebase/test/rules.test.mjs` is never run by the gate (a backend Jest
  test that the rules text stays deny-all softens this, but it runs only when `backend/` changes).
  (4) `tools/tibetan-lm`, `benchmark/` (except one file) map to no area: fine, they do not ship.
- Fix: add `scripts/*) ci=true ;;` and `firebase/*) backend=true ;;` to `cmd_areas`; add `scripts/deploy-local/`,
  `backend/Dockerfile`, `netlify.toml`, `firebase/` to the three label-path patterns.
- Test that would catch it: `pr-gate-tests.test.sh` area cases for these paths.

### REL-17 — Tests that depend on machine speed or skip themselves
- Severity: Low
- Status: CONFIRMED (code); flakiness itself not reproduced
- Where: `Extension/tests/unit/bg/tibetan.test.ts:210-219` (asserts a wall-clock time `< 1000 ms`);
  `Extension/tests/unit/bg/tibetan.test.ts:110-118` (5,000-character check under Vitest's default 5 s
  timeout); `Extension/tests/e2e/frames.spec.ts:54-70` (polls for a layout change after a DOM mutation);
  `Extension/playwright.config.ts:16` (`retries: process.env.CI ? 1 : 0`);
  `backend/tests/unit/tibetan-corrections.test.ts:121-122` (`describe.skip` when the corpus file is missing);
  `backend/tests/eval/tibetan-ground-truth.test.ts`, `tibetan-rules-safety.test.ts` (outside `tests/unit`, so
  never in the gate)
- What happens: the local gate runs every area one after another on a laptop that may also be running
  Docker, Gradle and other agent sessions in other worktrees. A timing assertion then fails for no code
  reason; an agent that sees a known-flaky failure learns to re-run or to discount red. CI allows one
  e2e retry; local allows none, so the same suite is stricter where it is noisier. The backend corpus test
  turns itself off without a word if `benchmark/data/grammar/bo.jsonl` is ever moved.
- Fix: replace the wall-clock assertion with a work measure (number of rule passes) or a generous bound
  (10 s) and give the 5,000-character test an explicit timeout; make the corpus test fail when the file is
  missing (it is tracked, so missing means a broken checkout); decide whether the two deterministic
  `tests/eval` Tibetan suites belong in `tests/unit` (I did not confirm they make no network call).
- Test that would catch it: none needed; this is test hygiene.

### REL-18 — Third-party notices are missing from the Desktop app (and probably Android)
- Severity: Low
- Status: CONFIRMED for Desktop (source level); PLAUSIBLE for Android (no notice file or screen found by search)
- Where: `shared/basic-check/README.md:49-53` ("every other client that ships this list must ship the same
  notice"); `Desktop/src/windows/Rules.tsx`, `Desktop/src/lib/rules.ts` (import `shared/basic-check/words`,
  which imports `himalayan-words-open.json`); no notices file under `Desktop/`;
  `Android/YiglyChecker/app/build.gradle.kts:160-166` (ships the iOS dictionaries and the rules bundle);
  `iOS/THIRD_PARTY_NOTICES.md` exists for iOS only
- What happens: the Desktop app bundles the GeoNames-derived word list (CC BY 4.0, credit required) and
  Harper (Apache-2.0, licence text required) and ships no notice. The extension and website do, each with
  a test. Android ships the same dictionary resources iOS documents in its notices file, plus QuickJS and
  quickjs-kt, and I found no notices in the app. The DB-IP credit is on the website's notices page, which is
  reasonable; the staff dashboard that will show the city data has none.
- Impact: a licence-terms breach that is trivial to fix and embarrassing to be told about.
- Fix: ship `THIRD-PARTY-NOTICES.txt` in the Desktop bundle (Settings → About link) with the same test the
  extension has; an "Open-source licences" screen on Android; one line "IP Geolocation by DB-IP" in the
  dashboard footer.
- Test that would catch it: copy `Extension`'s notice test to Desktop.

### REL-19 — Four clients have no release path from here, and the first one will carry weeks of changes
- Severity: Low (today) → Medium at the first release
- Status: CONFIRMED
- Where: `docs/engineering/LOCAL-DEPLOY.md:61-68`; `.github/workflows/deploy-android.yml:11-17`;
  `.github/scripts/deploy-guard.sh:89-101`; `Analytics/README.md:74-91`
- What happens: Android needs CI secrets (keystore), iOS a Mac, the extension a manual store upload,
  Desktop a manual installer build; none has shipped from this repo state. When Actions returns: the next
  push touching `Android/YiglyChecker/**` uploads everything merged since the block to the Play internal
  track in one build; and a manual re-run of a deploy for a commit merged during the block is refused by
  the deploy guard (its PR has no "PR Gate" run, conclusion `missing`), which leaves only the `hotfix`
  label. The website deploy check proves a page and one script load, not that the new build is the one
  served (LOCAL-DEPLOY.md itself warns about this; see REL-5 for the fix). The planned Analytics site
  uses Netlify's own Git build, which skips the deploy guard entirely: every push to `main` would publish it.
- Fix: write the "first release after the block" plan now: device test list per client, and a rule for
  the guard (for example a `local-gate` label a human adds, accepted in place of the missing check). Build
  Analytics with a script like `deploy-web.ps1`, not Netlify's Git integration.
- Test that would catch it: a `deploy-guard.test.sh` case for the new label.

### REL-20 — Small items
- Severity: Low
- Status: CONFIRMED
- `.gitleaks.toml` does not exist, although PR-RULES §10, `pr-gate.sh:207`, and three path patterns refer to
  it. The scan runs on gitleaks defaults; the allowlist proposed in the 4 Nov audit was never added, so
  known false positives stay noise. Add the file with the two documented entries.
- The root `.gitignore` has no `.env*`, `*.jks`, `*.keystore`, `*service-account*.json` rules; `Extension/`,
  `firebase/`, `iOS/`, `tools/` have none either. A stray `.env` in those folders is one `git add -A` from a
  commit, and locally gitleaks is the only net. Add the rules at the root.
- `backend/Dockerfile:60-61`: the HEALTHCHECK uses port 3000; Heroku ignores HEALTHCHECK and sets `PORT`
  itself. Harmless, misleading; delete it.
- `.github/README.md` says the web deploy runs `netlify build` then `deploy --no-build`; the workflow (rightly)
  does one `netlify deploy`. The README also omits `OPENROUTER_API_KEY` from the sync list (REL-8).
- About 19 open PRs and many worktrees/branches: fine in itself. The real risk is a stale stacked PR
  merged later against a moved `main`; `pr-gate.sh local` compares with the merge base, so run it again
  after rebasing, not before.

---

## All findings by severity

| ID | Severity | Status | Title |
|---|---|---|---|
| REL-1 | High | CONFIRMED | Scheduled jobs (retention, erasure retry, analytics) never run in production |
| REL-2 | High | CONFIRMED | Website's 39 test files run in no gate and no deploy |
| REL-3 | High | CONFIRMED | Shared-code changes do not run every app that uses them |
| REL-4 | High | CONFIRMED | With CI off the gate is self-attested, and weaker than CI |
| REL-5 | High | CONFIRMED | Nothing records which commit is live |
| REL-6 | High | CONFIRMED | No deploy path checks the primary AI provider |
| REL-7 | Medium | PLAUSIBLE | Local backend deploy can report OK for a dead release |
| REL-8 | Medium | PLAUSIBLE | Sync Heroku Config can put an old key back |
| REL-9 | Medium | CONFIRMED | Manual post-merge steps are tracked nowhere |
| REL-10 | Medium | CONFIRMED | Unpinned Heroku CLI on the deploy PC; small unpinned CI tools |
| REL-11 | Medium | CONFIRMED | Dependabot gaps; bot PRs merged with no checks |
| REL-12 | Medium | CONFIRMED / PLAUSIBLE | Desktop, Android release, iOS app, backend image never built before merge |
| REL-13 | Medium | CONFIRMED / PLAUSIBLE | Geo data optional at build; 137 MB default on a 512 MB dyno |
| REL-14 | Medium | CONFIRMED / PLAUSIBLE | One sleeping dyno, no Redis: limits and caches reset |
| REL-15 | Medium | PLAUSIBLE | Firestore index, TTL and rules deploy not in the repo's path |
| REL-16 | Low | CONFIRMED | Deploy scripts, Dockerfile, firebase/ outside the gate's CI rules |
| REL-17 | Low | CONFIRMED | Timing-dependent and self-skipping tests |
| REL-18 | Low | CONFIRMED / PLAUSIBLE | Third-party notices missing in Desktop (and Android) |
| REL-19 | Low | CONFIRMED | No release path for four clients; first release after the block |
| REL-20 | Low | CONFIRMED | No `.gitleaks.toml`, thin `.gitignore`, doc drift |

## Checked and found fine

- **Actions pinned by SHA**: every `uses:` in all seven workflows has a 40-character commit SHA with a version comment.
- **Workflow safety**: no `pull_request_target`; top-level `permissions: contents: read`; production jobs
  gated on `refs/heads/main` plus the deploy guard; gate jobs run main's copy of `pr-gate.sh`; the guard
  fails closed on API errors; secrets are passed by name and masked in the boot test.
- **Secrets in the repo and in history since 6 Nov**: pattern search over all added lines (Google, OpenAI,
  OpenRouter, Anthropic, Netlify, Heroku, GitHub, AWS, Slack, New Relic keys, JWTs, PEM private keys, Redis
  URLs with passwords), lockfiles and benchmark data left out. One hit:
  `docs/security/2026-11-04/raw/reviews/ci.md` (commit d3c345a2), which is the earlier audit quoting placeholder
  strings, not a secret. Tracked sensitive-looking files: `backend/.env.example:20` (a placeholder PEM header,
  84 characters), `Analytics/.env.example`, `Desktop/.env.example`, and
  `Android/YiglyChecker/app/google-services.json:39` (the Firebase Android API key, which is public by design;
  make sure it is restricted to the app's package and signature in Google Cloud). No keystore, `.env` or
  service-account JSON is tracked. gitleaks itself was not run (read-only brief).
- **Licences**: no GPL/AGPL/non-commercial package in any of the seven `package-lock.json` files (1 to 3
  packages per lockfile have no licence field; not followed up). `harper.js` Apache-2.0; `maxmind` reader MIT;
  DB-IP Lite CC BY 4.0 with credit in `Web/landing/public/THIRD-PARTY-NOTICES.txt`; `quickjs-kt` 1.0.5
  Apache-2.0 (QuickJS MIT); GeoNames CC BY 4.0 credited in the extension and website. LGPL appears only as
  `@img/sharp-libvips-*` (prebuilt image library pulled in by Next.js, used on the server, not linked into
  our code or shipped in an app) and MPL-2.0 only as build tools (`lightningcss`, `axe-core`): both fine for
  closed source. Cargo and Gradle licences: see "Not checked".
- **Lockfiles**: present for all seven npm directories, `Desktop/src-tauri/Cargo.lock`, and the iOS app's
  `Package.resolved`. Gradle uses a version catalog without a lockfile (noted in REL-11).
- **Firestore rules**: `firebase/firestore.rules` denies every client read and write. No client uses
  Firestore, Storage or Realtime Database directly (searched Web, Analytics, Extension, Desktop, Android,
  iOS for the SDK imports and Gradle/Swift dependencies: none). So rules and client behaviour match.
- **Dockerfile**: multi-stage; base image pinned by digest in all three stages; final stage runs as user
  `nodejs` (uid 1001), not root; `npm ci --omit=dev`, so no dev dependencies; `.dockerignore` keeps out `.env*`,
  tests and docs. The image carries ~145 MB of geo files plus production `node_modules` (size not measured).
- **Local deploy scripts**: refuse any commit not on `origin/main`; build from a clean `git archive` export,
  so no local `.env` or uncommitted file can enter the image or site; no token is read, written or printed;
  the web script resets `$LASTEXITCODE` so a deploy that never started cannot report OK; both print the
  rollback command.
- **Rollback**: backend `heroku releases:rollback` (config vars are rolled back with it, which matters after
  a key change); web through the Netlify dashboard. Both documented in LOCAL-DEPLOY.md.
- **Graceful shutdown**: on SIGTERM the server flushes queued analytics and safety rows before exit
  (`backend/src/server.ts:95-117`), so a deploy or dyno sleep does not drop them in the normal case.
- **Backend vs main drift**: by timestamps v38 was built after the last backend merge, so the backend
  most likely equals `main` (unprovable, REL-5).

## Not checked

- Anything in production: Heroku, Netlify, Firebase console (published rules, indexes, TTL), BigQuery, New
  Relic alerts, GitHub secrets and labels. Every "unknown" in REL-9 is this.
- Whether the gate or the 39 web tests pass today (the brief forbids running them).
- Which commit the live website serves, and whether Analytics is hosted anywhere.
- Cargo (`Desktop/src-tauri`) and Gradle dependency licences and advisories; `cargo audit` and Gradle have
  no gate step at all (the npm audit covers npm only).
- Full git history before 6 Nov for secrets (the 4 Nov audit covered it); a real gitleaks or Semgrep run.
- Cold-start time and memory use of the dyno; image size.
- Android release build with R8, iOS Xcode build, extension store package, Desktop installer.
- `deploy-android.yml` and `play.sh` beyond their triggers; `build-desktop.yml` beyond its trigger.
- The content of the two `backend/tests/eval/tibetan-*` suites (whether they are offline).
- Whether the staff dashboard or any PR-era doc outside `docs/` and the READMEs holds more manual steps
  (PR descriptions on GitHub were not read).

## Proposed release checklist (adopt as `docs/engineering/RELEASE-CHECKLIST.md`)

1. Before merge: `pr-gate.sh local` on the rebased branch, zero failures **and zero warnings**; paste the result with the head SHA.
2. Before merge: a session that did not write the code reviews the diff with `prompts/security-review.md`.
3. Before merge: the PR's "Manual steps after merge" line is filled (config var, job, index, rules, store upload) or says "none".
4. Before merge: CI, rules or deploy-script changes were read line by line by the owner (`gate-change`).
5. Merge one PR at a time; bot PRs get step 1 too.
6. Do the manual steps now and tick them in `PRODUCTION-STATE.md` (vars by name, add-ons, Scheduler jobs, Firestore rules/indexes/TTL, alerts).
7. Deploy backend first: `deploy-backend.ps1` (pinned CLI, `GEOIP_REQUIRED=1`, commit stamped into the image).
8. Confirm `/health` reports the new commit, the dyno is `up` 30 s later, and a new release number exists.
9. Run `check-ai-models.js` on a one-off dyno: every model `OK`; no "refused our account" in the logs.
10. In New Relic: answers from the primary provider for one new English and one new Tibetan check; no R14 memory lines.
11. Deploy web: `deploy-web.ps1`; confirm the page shows the new commit and sign-in plus one check work.
12. Scheduler: each job's last run is younger than twice its period.
13. Write one line in `DEPLOY-LOG.md`: date, part, commit, release number, who, rollback target.
14. If a client app changed: note "needs release" with the commit for Android, iOS, Desktop, extension; do the device test list before any store upload.
15. Monthly: `npm audit --omit=dev` in all seven npm folders, review open PRs older than two weeks, compare Heroku config names with `.env.example`.
