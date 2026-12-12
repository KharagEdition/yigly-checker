# CI/CD

One workflow ships to production, and CI judges one pull request per release (since 2026-12-09).

```
feature / fix ──squash──▶ develop ──release PR (draft, then ready)──▶ main ──push──▶ Release
   no CI                   no CI      PR Gate + PR Rules, once                     backend → web, android,
                                                                                    iOS, extension, Mac
```

| Workflow | Runs on | What it does |
|---|---|---|
| **PR Gate** (`workflows/pr-gate.yml`) | a pull request into `main`, not a draft | the checks below, for every area the PR changes |
| **PR Rules** (`workflows/pr-rules.yml`) | a pull request into `main` | release note with the local-gate and independent-review lines, tests with code, `gate-change` label |
| **Release** (`workflows/release.yml`) | a push to `main`; manual | decides what changed, runs the deploy guard, ships backend → web, Android, iOS, extension, Mac, tags what shipped, attaches the extension zip and the DMG to their GitHub Releases |
| `workflows/_backend.yml`, `_web.yml`, `_android.yml`, `_ios.yml`, `_extension.yml`, `_mac.yml` | called by Release only | the deploy jobs (they have no trigger of their own) |
| **Sync Heroku Config** (`workflows/sync-heroku-config.yml`) | manual only | Heroku config vars |
| **Build Desktop** (`workflows/build-desktop.yml`) | manual only | the unsigned Windows installer as a workflow artifact (kept 14 days; a Windows runner bills double) |

Nothing runs for a push to a feature branch, a PR into `develop`, or a push to `develop`: there the
author's local gate (`bash .github/scripts/pr-gate.sh local`), an independent review and
`pr-gate.sh merge-check <PR>` are the checks (below, and PR-RULES §8). Only the Windows installer
is still built by hand (below). Xcode Cloud is retired: iOS ships from Release.

## Release

A push to `main` (the merge of the release PR) ships every area that **changed since that area's last
release**, not merely since the previous push. Each successful release tags the commit it shipped
(`backend/<sha7>`, `web/<date>-<sha7>`, `android/v<versionName>`, `ios/v1.<build>`,
`extension/v1.<n>.0`, `mac/v1.<n>.0`); `scripts/release-areas.sh` compares
`main` with each area's newest tag. So a release that failed, was cancelled, or was refused by the
deploy guard is retried by the next push, and a push that changes only docs or `.github/` ships
nothing (one billed minute). An area with no tag yet falls back to the push's own changes, so the very first run releases only what that push changed: to ship everything that is already on `main`, run **Release** by hand once (below), which also creates the first tags.

| Area | Released when these change | Goes to | Version |
|---|---|---|---|
| backend | `backend/**`, plus the shared Tibetan engine files under `backend/src/utils/` and `shared/basic-check/` | Heroku `yiglychecker-api` (Docker) | image digest |
| web | `Web/landing/**`, `netlify.toml`, the shared Tibetan engine and `shared/basic-check/**` | Netlify `yiglychecker` | none |
| android | `Android/**`, `tools/rules-bundle/**`, `shared/**`, the Tibetan grammar benchmark | Play **internal** track | `versionCode` = the highest on Play + 1, `versionName` = `1.<versionCode>`, so every release numbers itself |
| ios | `iOS/**`, `shared/**` | **TestFlight** (internal testers) | build = the highest on App Store Connect + 1, version `1.<build>` |
| extension | `Extension/**`, the shared Tibetan engine, `shared/basic-check/**`, `shared/rule-fixtures/**`, `shared/review-fixtures/**` | Chrome Web Store **draft** (not submitted) + a draft GitHub Release with the zip | `1.<n>.0`, n = 1 + the highest of the store's published or submitted version and the `extension/v*` tags |
| mac | `Desktop/**` (not yet the shared rules code Desktop also bundles, `shared/basic-check/**` and the backend Tibetan engine: `cmd_areas` does not mark `desktop` for them, so after such a change run `mac` = `draft` by hand) | a **draft** GitHub Release with the signed, notarized universal DMG | `1.<n>.0`, n = the newest `mac/v*` tag + 1 |

**A push only reaches testers and drafts.** App Store review, Web Store review and a published Mac
release happen only in a manual run (below). No version is ever bumped by hand or committed: each is
injected into the CI checkout. iOS, the extension and the Mac run only in
`KharagEdition/yigly-checker`, and each first checks its secrets on Linux: until its one-time setup is
done ([`docs/engineering/STORE-RELEASE-SETUP.md`](../docs/engineering/STORE-RELEASE-SETUP.md)) a push
skips it with a warning and tags nothing, and a manual run fails.

Order: backend first (new clients rely on server changes), then every other area in parallel. A failed
backend stops them all. The path rules are `cmd_areas` in `scripts/pr-gate.sh`, the same ones that decide
which tests run on the release PR.

**Windows installer.** CI builds none. The web release carries the installer that is live on the site
forward into every deploy (checked against its published SHA-256), because a Netlify deploy replaces
the whole site. A new installer is built and published from a maintainer's PC:
`scripts/deploy-local/deploy-web.ps1 -WindowsInstaller <path>` (or with the newest local Tauri build).

### Manual release

Actions → **Release** → **Run workflow**. Tick the areas to ship; a ticked area ships even if nothing
changed (for example to pick up a changed repository variable). Production areas run only from `main`
and only after the deploy guard.

| Input | Meaning |
|---|---|
| `backend` | release `main` to Heroku |
| `web` | release the website. With `prod` **unticked** (the default) it is a draft deploy with its own preview URL: it works from any branch and skips the guard. Tick `prod` to publish, from `main` only |
| `android` + `android_mode` = `build` | build a signed bundle and upload it to the Play **internal** track. `version_code` (empty = Play's highest + 1) and `version_name` (empty = `1.<versionCode>`) override |
| `android` + `android_mode` = `promote` | **no rebuild**: move a build already on Play to `promote_to` = alpha, beta or production. `promote_version_code` empty = the newest on internal. `rollout_percent` below 100 makes production a staged rollout (5 means 5% of users); finish it in the Play Console |
| `changes_not_sent_for_review` | only if Play asked for it on a previous run |
| `ios` = `testflight` | a new build to TestFlight, as on a push |
| `ios` = `submit` | **no rebuild**: a TestFlight build goes on the App Store version and is submitted for review; Apple releases it once approved. `ios_build` = the build number (empty = the newest processed one); `ios_whats_new` = What's New for every language (empty = "Bug fixes and improvements." where none is set). [`docs/engineering/IOS-RELEASE.md`](../docs/engineering/IOS-RELEASE.md) |
| `extension` = `draft` / `submit` | upload a new version as a Web Store draft / the same, then submit it for review (published once Google approves it). While a submission is still pending review, `submit` fails and a push skips with a warning |
| `mac` = `draft` / `publish` | the signed, notarized DMG in a draft / a published GitHub Release (`publish` makes it "Latest") |

Common cases: *release web only* = tick `web` + `prod`. *Ship Android to testers* = nothing to do, every
release already lands on internal. *Promote to production at 10%* = `android`, `promote`,
`promote_to` production, `rollout_percent` 10. *Preview a branch's website* = choose the branch, tick
`web`, leave `prod` unticked. *Send iOS to App Store review* = `ios` = `submit`. *Send the extension to
review* = `extension` = `submit`. *Publish the Mac app* = `mac` = `publish` (or publish the draft
release by hand on GitHub).

## PR Gate (required before merging into main)

A pull request into `main` runs two workflows (drafts run neither: open the release PR as a draft and
mark it ready once). Rules and reasons: [`docs/engineering/PR-RULES.md`](../docs/engineering/PR-RULES.md).

| Workflow | Check name | What it does |
|---|---|---|
| `workflows/pr-gate.yml` | **PR Gate** | the source branch must be `develop` or `hotfix/*`; secret scan (gitleaks); static security scan of new code (Semgrep); Claude AI review of bugs, security, tests and rules with a ready-to-merge or changes-needed verdict (needs the `CLAUDE_CODE_OAUTH_TOKEN` secret; a run that fails says why in a PR comment); the CI script tests when CI changes; and the tests of **every area the PR changes**: backend (typecheck, lint, unit tests, offline eval suites, audit), web (lint, unit tests, build, internal links of the built site, audit), Android, iOS (YiglyCore `swift test`), extension, analytics, all on Linux. Desktop is tested only by `pr-gate.sh local` (Windows runners bill double) |
| `workflows/pr-rules.yml` | **PR Rules** | the description (the release note) is not empty and, when the release changes code, carries the `Local gate: PASS — <commit>` and `Local review: PASS — <commit> — <n> finding(s) fixed, <m> open` lines; code changes come with test changes (or the `no-tests-needed` label plus a reason); changes to CI or the rules carry the `gate-change` label |

Every failure prints what is wrong, why it matters and how to fix it, and the PR Gate job summary lists all of them. Release builds do **not** run the tests again: the release ships the tree this gate tested.

**Locally, before any PR** (`scripts/pr-gate.sh`, PR-RULES §8). Everything CI checks can be run on a PC, and for a PR into `develop` it is the only run there is:

| Command | What it does |
|---|---|
| `bash .github/scripts/pr-gate.sh local` | gitleaks, Semgrep (same version, rule packs and severity as CI; findings new since the base), "tests with code", then every changed area's checks, Desktop included. Prints `Local gate: PASS — <commit> — areas: … — <n> warning(s)`. Missing gitleaks or Semgrep fails the run; `GATE_SKIP_SEMGREP=1` skips Semgrep and the line then says `NOT run: semgrep` |
| independent review (`/pr-check`, or by hand with `docs/engineering/prompts/code-review.md` and `security-review.md`) | reviewers that did not write the code; posts `## Independent review (AI)` on the PR and gives the `Local review: PASS — …` line |
| `bash .github/scripts/pr-gate.sh merge-check <PR>` | before merging: both lines name the PR's head commit, and the newest `## Independent review` comment names it under the heading with `Verdict: PASS`. Only a PR of nothing but docs needs neither. Run it from `develop` |

Not local: the Claude review job of the PR Gate (the independent review above is its local counterpart) and the deploy guard. Device and browser smoke flows are a hook: the gate runs `maestro/run-smoke.sh` when that script exists.

Both gate workflows run `main`'s copy of `scripts/pr-gate.sh`, so a PR cannot weaken the script that judges it.

**Labels.** `gate-change`: a maintainer read the PR's CI and rule changes line by line (required by PR Rules and the deploy guard for any change under `.github/`, `.claude/` (the review skill), `.gitleaks.toml`, `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md` or `docs/engineering/`). `hotfix`: emergency deploy without the checks, only on a `hotfix/*` branch (PR-RULES §9).

**Deploy guard** (`scripts/deploy-guard.sh`, the first job of Release and of Sync Heroku Config). `KharagEdition` is a free-plan organisation, so GitHub cannot protect `main` on this private repository (that needs GitHub Team) and cannot restrict which branch a PR comes from. Until then the guard refuses to deploy unless the commit is on `main`, is **still the newest commit on `main`**, and is the merge of a pull request **from `develop` or a `hotfix/*` branch of this repository** (a fork's branch of the same name is refused) whose **PR Gate** and **PR Rules** checks passed (and, if it touched CI, carries `gate-change`). A direct push to `main` still lands, but it does not deploy: revert it and open a PR. Web previews (manual, `prod` unticked) skip the guard. Each GitHub API call is tried up to 3 times (5 s, then 15 s apart) when it fails, returns nothing or returns invalid JSON; after that the guard still fails closed, and re-running the job is the fix. Tests: `bash .github/scripts/tests/deploy-guard.test.sh`.

**CI script tests** (`scripts/tests/*.test.sh`, run by the PR Gate whenever `.github/` changes): the deploy guard, the release area detection (`release-areas`) and tagging (`release-tag`), the Android version inputs and promote (`play-check-version`, `play-promote`), the backend boot test's config handling (`heroku-boot-test`), the store releases (`release-preflight`, `release-assets`, `ios-prepare`, and `store-scripts`, which runs the `node --test` suites of `appstore.mjs`, `webstore.mjs` and `ios-profile.mjs` with a mocked `fetch`), the receipt and review lines and `merge-check` (`pr-gate-receipt`), the local gate's scans, result line and its lists shared with CI (`pr-gate-local`), and the workflow rules (`workflows`: actions pinned to commit SHAs, no `${{ inputs.* }}` inside scripts, production jobs gated on `main` and the guard, no `pull_request_target` or `workflow_run`, Windows only in Build Desktop and macOS only for iOS and the Mac on standard runners, a push never submits or publishes, the store workflows get only their own secrets, Docker base images pinned by digest). Pins are kept current by Dependabot (`dependabot.yml`), which bumps the SHA and its version comment together.

**Branch protection** (once the organisation is on GitHub Team; Settings → Branches → `main`): require a pull request, require the status checks **PR Gate** and **PR Rules**, require branches to be up to date, require conversation resolution, block force pushes and deletions, and do not allow bypassing. Keep the deploy guard as a second line.

| Name | Kind | Used by |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | secret | PR Gate — Claude AI review on a Claude Pro/Max plan. Create it on your PC with `claude setup-token` and paste it here with no space or newline around it (a trailing space made every review fail with "Not logged in" from 7 Nov to 3 Dec 2026). Reviews count against that plan's usage limits; drafts are not reviewed. Skipped with a warning when missing, or when a review ends without a verdict (usage limit or error): re-run the job later. |
| `ANTHROPIC_API_KEY` | secret (optional) | Pay-per-use alternative for the AI review, used only when `CLAUDE_CODE_OAUTH_TOKEN` is not set |
| `AI_REVIEW_MODEL` | variable (optional) | Claude model for the review, e.g. `claude-opus-5-5`; empty uses the plan's default |

## Public repository

The repository is public. Standard runners are free on a public repository,
macOS included, but everything a run prints and keeps is public: logs, artifacts and the step summaries. Anyone with write access can also run a workflow from their own branch, with the repository's secrets and without the deploy guard (a guard is a script the workflow chooses to call). Only branch rules, or production secrets stored in a GitHub Environment limited to `main`, stop that: both are free on a public repository, and need a paid plan on a private one. So the signed Android bundle is uploaded as a run artifact only while the repository is private, the iOS IPA never is, the extension zip and the DMG (published on their GitHub Release anyway) are kept one day, no workflow uses `pull_request_target`, `workflow_run` or a self-hosted runner, and secrets never reach a pull request from a fork. Turn on secret scanning and push protection while it is public.

## Secrets and variables

Settings → Secrets and variables → Actions. Variables hold values that end up in the browser anyway; secrets hold everything else.

| Name | Kind | Used by | Where it comes from |
|---|---|---|---|
| `HEROKU_API_KEY` | secret | backend | Heroku → Account settings → API key |
| `HEROKU_APP_NAME` | variable | backend | `yiglychecker-api` |
| `JWT_SECRET`, `ADMIN_SECRET`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `REDIS_URL`, `NEW_RELIC_LICENSE_KEY`, `NEW_RELIC_ACCOUNT_ID` | secrets | Sync Heroku Config | backend production config (see `backend/.env.example`) |
| `NETLIFY_AUTH_TOKEN` | secret | web | Netlify → User settings → Applications → Personal access tokens |
| `NETLIFY_SITE_ID` | secret | web | Netlify → Project configuration → General → Project details → Project ID |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` | variables | web | Firebase console → Project settings → General → Your apps → Web app → SDK config |
| `NEXT_PUBLIC_API_BASE_URL` | variable | web | Backend URL, e.g. `https://yiglychecker-api-db06ea020fe1.herokuapp.com` (the site has the same default built in) |
| `ANDROID_KEYSTORE_BASE64` | secret | android | The upload keystore, base64-encoded (PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes('path\to\upload.jks'))`) |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` | secrets | android | Store password and key alias of that keystore (`keytool -list -keystore upload.jks` shows the alias) |
| `ANDROID_KEY_PASSWORD` | secret (optional) | android | Only if the key password differs from the store password; PKCS12 keystores use one password for both |
| `PLAY_SERVICE_ACCOUNT_JSON` | secret | android | The service-account key file, see below (`gh secret set PLAY_SERVICE_ACCOUNT_JSON < key.json`) |
| `AMPLITUDE_API_KEY` | secret (optional) | android | Amplitude project API key, baked into the release build. Without it Amplitude is off. Locally: `amplitudeApiKey=…` in `~/.gradle/gradle.properties` |
| `PLAY_UPLOAD_KEY_SHA1` | variable (optional) | android | Play Console → App integrity → Upload key certificate → SHA-1. When set, a wrong keystore fails the run before building. |
| `ASC_*`, `APPLE_TEAM_ID`, `IOS_*`, `MAC_*`, `CWS_*` | secrets and variables | iOS, Mac, extension | the table and click-by-click steps in [`docs/engineering/STORE-RELEASE-SETUP.md`](../docs/engineering/STORE-RELEASE-SETUP.md) |

## One-time setup

**Google Play service account.** Google Cloud Console → a project (the Firebase project is fine) → APIs & Services → enable *Google Play Android Developer API* → IAM & Admin → Service accounts → create one (no roles) → Keys → Add key → JSON. Then Play Console → Users and permissions → Invite new users → the service account's email → App permissions → add the app → tick *Release to testing tracks*, and *Release to production* too if you want the workflow's `production` track to work → Invite. Permissions can take a few minutes to propagate.

**Netlify.** Project configuration → Build & deploy → Continuous deployment → Build status → **Stop builds**, so pushes don't also trigger Netlify's own builder. CLI deploys keep working. Don't lock auto-publishing, or a production deploy silently becomes a draft.

**GitHub.** Settings → Actions → General → Workflow permissions → *Read repository contents*, and untick *Allow GitHub Actions to create and approve pull requests*.

**Local release builds (optional).** Create `Android/YiglyChecker/keystore.properties` (gitignored) with `storeFile=`, `storePassword=`, `keyAlias=`, `keyPassword=`. Without it, or the `ANDROID_KEYSTORE_*` environment variables, Gradle falls back to the debug keystore and prints a warning; such a bundle is rejected by Play.

## How it works

- **Android versionCode** is taken from Play: the highest code across all bundles and tracks, plus one (`scripts/play.sh next-version-code`), so there is nothing to bump by hand. `versionName` is `1.<versionCode>`. The bundle's signature is checked against the keystore before upload. While the repository is private the AAB, `mapping.txt` and native debug symbols are also kept as a workflow artifact for 30 days (Play keeps them too). A build only writes to the internal track; **promote** (`scripts/play.sh promote`, called by Release) moves an existing build to alpha, beta or production through the Play API, with no rebuild, as a staged rollout when `rollout_percent` is below 100.
- **iOS** archives on GitHub's `xcode-27` macOS runner (Xcode 27.2) with an Apple Distribution certificate in a throwaway keychain (key imported non-extractable; the App Store Connect key file exists only for the upload) and one checked App Store profile per target, uploads with the App Store Connect API key, and a Linux job waits for Apple's processing and hands the build to the TestFlight group. `submit` runs on Linux only (no rebuild). Scripts: `scripts/ios-prepare.sh`, `scripts/ios-profile.mjs`, `scripts/appstore.mjs`. Details: [`docs/engineering/IOS-RELEASE.md`](../docs/engineering/IOS-RELEASE.md).
- **Extension** builds the store zip on Linux (`YIGLY_STORE_BUILD=1 npm run zip`: no dev `key`, production URLs; the manifest is checked), then a second job uploads it as the Web Store item's draft with the Chrome Web Store API v2 (`scripts/webstore.mjs`, a service account) and on `submit` submits it for review. The key never shares a job with npm code: the build job reads the store status before `npm ci`, and the upload job installs nothing. Release queues whole extension runs (`extension-deploy` on its calling job).
- **Mac** compiles one universal app (Apple silicon + Intel) on the `xcode-27` runner before any secret exists (`tauri build --no-bundle`), then `tauri bundle` signs it with the Developer ID certificate (hardened runtime, key imported non-extractable) and notarizes it; the workflow then checks it (`lipo`, `codesign`, `stapler`, `spctl`), notarizes and staples the DMG too, and names it `Yigly-1.<n>.0-universal.dmg` with a `.sha256`. DMG only: no Mac App Store. Until the Mac-specific Desktop work lands, the DMG holds the current Desktop app (whose text-reading parts are Windows-only stubs on macOS).
- **GitHub Releases.** As soon as the extension or the Mac build is done, its own small job (`github-extension`, `github-mac`: `contents: write`, no store secret) tags the commit `extension/v…` / `mac/v…` (the next run reads its version from these tags, so they do not wait for the other areas; a draft release does not create its tag) and attaches the zip or the DMG, handed over as a one-day run artifact (`scripts/release-assets.sh`). A push makes draft releases; only a manual `extension` = `submit` or `mac` = `publish` publishes one (the Mac one as "Latest"). If two overlapping runs still pick the same version, the second fails at this step, attaches nothing, and the next push numbers past it.
- **Web** builds and deploys in one `netlify deploy` with the Netlify CLI on the runner (`netlify.toml` supplies the Next.js plugin). Firebase config comes from the repository variables above, not from Netlify, and Netlify's own git builds are stopped.
- **Backend** builds the Docker image, boot-tests it with an allow-listed part of the Heroku config (the Firestore service account and the active AI provider's key, masked in the log and passed by name, never on the command line; `JWT_SECRET` is a throwaway value and the other secrets stay on Heroku), releases it, and smoke-tests `/health`. A commit that doesn't change the image builds an identical digest; the release step then does nothing and the smoke test re-checks the live app.
- **Concurrency.** Each deploy has its own queue (`backend-deploy`, `web-deploy`, `android-deploy`, `ios-deploy`, `extension-deploy`, `mac-deploy`) and is never cancelled mid-release. GitHub keeps only the newest waiting run, and Release compares with the last release tag, so the newest run ships everything a replaced run would have.
- **Minutes.** A docs-only push to `main` costs the one-minute `changes` job. A release costs `changes` + the guard + one job per area + `tag`. Nothing else runs on GitHub except the release PR's gate. Set an Actions spending limit (Settings → Billing → Budgets) so a mistake cannot become a bill.

## Rollback

- **Backend:** Heroku dashboard → Activity → *Roll back to here* (or `heroku releases:rollback`). Image tags are mutable, so there is no per-commit tag to redeploy.
- **Web:** Netlify → Deploys → pick an earlier deploy → *Publish deploy* (instant).
- **Android:** uploads can't be deleted. Release a newer build, halt the staged rollout in the Play Console, or promote the previous build again.
- **iOS:** builds can't be deleted. Ship a newer build; in App Store Connect remove a version from review, or from sale.
- **Extension:** ship a newer version, or cancel a pending review in the Web Store dashboard. The store never accepts a lower version number.
- **Mac:** edit the GitHub Release back to a draft (or delete it) and point people to the previous `mac/v…` release.
- **A failed release:** fix the cause, then either use *Re-run failed jobs* on the Release run (only on the newest run: a re-run does not run the guard again, so on an older run it would ship older code over newer; the iOS, extension and Mac jobs refuse that themselves) or start **Release** from `main` by hand with the areas ticked, or just push the fix: the failed area has no tag yet, so it is released again. Re-running an old run is never a rollback.
- **Code:** revert the release PR's merge commit through a new `develop → main` PR (or a `hotfix/*` PR), never by pushing to `main`.
