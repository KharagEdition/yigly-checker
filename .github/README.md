# CI/CD

One workflow ships to production, and CI judges one pull request per release (since 2026-12-09).

```
feature / fix ──squash──▶ develop ──release PR (draft, then ready)──▶ main ──push──▶ Release
   no CI                   no CI      PR Gate + PR Rules, once                     backend → web, android
```

| Workflow | Runs on | What it does |
|---|---|---|
| **PR Gate** (`workflows/pr-gate.yml`) | a pull request into `main`, not a draft | the checks below, for every area the PR changes |
| **PR Rules** (`workflows/pr-rules.yml`) | a pull request into `main` | release note with the local-gate and independent-review lines, tests with code, `gate-change` label |
| **Release** (`workflows/release.yml`) | a push to `main`; manual | decides what changed, runs the deploy guard, ships backend → web, Android, tags what shipped |
| `workflows/_backend.yml`, `_web.yml`, `_android.yml` | called by Release only | the deploy jobs (they have no trigger of their own) |
| **Sync Heroku Config** (`workflows/sync-heroku-config.yml`) | manual only | Heroku config vars |
| **Build Desktop** (`workflows/build-desktop.yml`) | manual only | the unsigned Windows installer as a workflow artifact (kept 14 days; a Windows runner bills double) |
| iOS | Xcode Cloud, not GitHub Actions | build, auto build number, TestFlight: [`docs/engineering/IOS-RELEASE.md`](../docs/engineering/IOS-RELEASE.md) |

Nothing runs for a push to a feature branch, a PR into `develop`, or a push to `develop`: there the
author's local gate (`bash .github/scripts/pr-gate.sh local`), an independent review and
`pr-gate.sh merge-check <PR>` are the checks (below, and PR-RULES §8). The extension and Desktop are
released by hand.

## Release

A push to `main` (the merge of the release PR) ships every area that **changed since that area's last
release**, not merely since the previous push. Each successful release tags the commit it shipped
(`backend/<sha7>`, `web/<date>-<sha7>`, `android/v<versionName>`); `scripts/release-areas.sh` compares
`main` with each area's newest tag. So a release that failed, was cancelled, or was refused by the
deploy guard is retried by the next push, and a push that changes only docs or `.github/` ships
nothing (one billed minute). An area with no tag yet falls back to the push's own changes, so the very first run releases only what that push changed: to ship everything that is already on `main`, run **Release** by hand once (below), which also creates the first tags.

| Area | Released when these change | Goes to | Version |
|---|---|---|---|
| backend | `backend/**`, plus the shared Tibetan engine files under `backend/src/utils/` and `shared/basic-check/` | Heroku `yiglychecker-api` (Docker) | image digest |
| web | `Web/landing/**`, `netlify.toml`, the shared Tibetan engine and `shared/basic-check/**` | Netlify `yiglychecker` | none |
| android | `Android/**`, `tools/rules-bundle/**`, `shared/**`, the Tibetan grammar benchmark | Play **internal** track | `versionCode` = the highest on Play + 1, `versionName` = `1.<versionCode>`, so every release numbers itself |
| ios | `iOS/**`, `shared/**` | TestFlight, by Xcode Cloud | build number from Xcode Cloud, version `1.<build>` |

Order: backend first (new clients rely on server changes), then web and Android in parallel. A failed
backend stops both. The path rules are `cmd_areas` in `scripts/pr-gate.sh`, the same ones that decide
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

Common cases: *release web only* = tick `web` + `prod`. *Ship Android to testers* = nothing to do, every
release already lands on internal. *Promote to production at 10%* = `android`, `promote`,
`promote_to` production, `rollout_percent` 10. *Preview a branch's website* = choose the branch, tick
`web`, leave `prod` unticked.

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

**CI script tests** (`scripts/tests/*.test.sh`, run by the PR Gate whenever `.github/` changes): the deploy guard, the release area detection (`release-areas`) and tagging (`release-tag`), the Android version inputs and promote (`play-check-version`, `play-promote`), the backend boot test's config handling (`heroku-boot-test`), the Xcode Cloud script (`ios-ci-post-clone`), the receipt and review lines and `merge-check` (`pr-gate-receipt`), the local gate's scans, result line and its lists shared with CI (`pr-gate-local`), and the workflow rules (`workflows`: actions pinned to commit SHAs, no `${{ inputs.* }}` inside scripts, production jobs gated on `main` and the guard, no `pull_request_target` or `workflow_run`, no Windows or macOS runner in CI, Docker base images pinned by digest). Pins are kept current by Dependabot (`dependabot.yml`), which bumps the SHA and its version comment together.

**Branch protection** (once the organisation is on GitHub Team; Settings → Branches → `main`): require a pull request, require the status checks **PR Gate** and **PR Rules**, require branches to be up to date, require conversation resolution, block force pushes and deletions, and do not allow bypassing. Keep the deploy guard as a second line.

| Name | Kind | Used by |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | secret | PR Gate — Claude AI review on a Claude Pro/Max plan. Create it on your PC with `claude setup-token` and paste it here with no space or newline around it (a trailing space made every review fail with "Not logged in" from 7 Nov to 3 Dec 2026). Reviews count against that plan's usage limits; drafts are not reviewed. Skipped with a warning when missing, or when a review ends without a verdict (usage limit or error): re-run the job later. |
| `ANTHROPIC_API_KEY` | secret (optional) | Pay-per-use alternative for the AI review, used only when `CLAUDE_CODE_OAUTH_TOKEN` is not set |
| `AI_REVIEW_MODEL` | variable (optional) | Claude model for the review, e.g. `claude-opus-5-5`; empty uses the plan's default |

## If the repository is made public

On a public repository Actions minutes are free, but everything a run prints and keeps is public: logs, artifacts and the step summaries. Anyone with write access can also run a workflow from their own branch, with the repository's secrets and without the deploy guard (a guard is a script the workflow chooses to call). Only branch rules, or production secrets stored in a GitHub Environment limited to `main`, stop that: both are free on a public repository, and need a paid plan on a private one. So the signed Android bundle is uploaded as a run artifact only while the repository is private, no workflow uses `pull_request_target`, `workflow_run` or a self-hosted runner, and secrets never reach a pull request from a fork. Turn on secret scanning and push protection while it is public.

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

## One-time setup

**Google Play service account.** Google Cloud Console → a project (the Firebase project is fine) → APIs & Services → enable *Google Play Android Developer API* → IAM & Admin → Service accounts → create one (no roles) → Keys → Add key → JSON. Then Play Console → Users and permissions → Invite new users → the service account's email → App permissions → add the app → tick *Release to testing tracks*, and *Release to production* too if you want the workflow's `production` track to work → Invite. Permissions can take a few minutes to propagate.

**Netlify.** Project configuration → Build & deploy → Continuous deployment → Build status → **Stop builds**, so pushes don't also trigger Netlify's own builder. CLI deploys keep working. Don't lock auto-publishing, or a production deploy silently becomes a draft.

**GitHub.** Settings → Actions → General → Workflow permissions → *Read repository contents*, and untick *Allow GitHub Actions to create and approve pull requests*.

**Local release builds (optional).** Create `Android/YiglyChecker/keystore.properties` (gitignored) with `storeFile=`, `storePassword=`, `keyAlias=`, `keyPassword=`. Without it, or the `ANDROID_KEYSTORE_*` environment variables, Gradle falls back to the debug keystore and prints a warning; such a bundle is rejected by Play.

## How it works

- **Android versionCode** is taken from Play: the highest code across all bundles and tracks, plus one (`scripts/play.sh next-version-code`), so there is nothing to bump by hand. `versionName` is `1.<versionCode>`. The bundle's signature is checked against the keystore before upload. While the repository is private the AAB, `mapping.txt` and native debug symbols are also kept as a workflow artifact for 30 days (Play keeps them too). A build only writes to the internal track; **promote** (`scripts/play.sh promote`, called by Release) moves an existing build to alpha, beta or production through the Play API, with no rebuild, as a staged rollout when `rollout_percent` is below 100.
- **iOS** builds in Xcode Cloud, not here: free hours, Apple-managed signing and an automatic build number. `iOS/ci_scripts/ci_post_clone.sh` generates the project and sets version `1.<CI_BUILD_NUMBER>`.
- **Web** builds and deploys in one `netlify deploy` with the Netlify CLI on the runner (`netlify.toml` supplies the Next.js plugin). Firebase config comes from the repository variables above, not from Netlify, and Netlify's own git builds are stopped.
- **Backend** builds the Docker image, boot-tests it with an allow-listed part of the Heroku config (the Firestore service account and the active AI provider's key, masked in the log and passed by name, never on the command line; `JWT_SECRET` is a throwaway value and the other secrets stay on Heroku), releases it, and smoke-tests `/health`. A commit that doesn't change the image builds an identical digest; the release step then does nothing and the smoke test re-checks the live app.
- **Concurrency.** Each deploy has its own queue (`backend-deploy`, `web-deploy`, `android-deploy`) and is never cancelled mid-release. GitHub keeps only the newest waiting run, and Release compares with the last release tag, so the newest run ships everything a replaced run would have.
- **Minutes.** A docs-only push to `main` costs the one-minute `changes` job. A release costs `changes` + the guard + one job per area + `tag`. Nothing else runs on GitHub except the release PR's gate. Set an Actions spending limit (Settings → Billing → Budgets) so a mistake cannot become a bill.

## Rollback

- **Backend:** Heroku dashboard → Activity → *Roll back to here* (or `heroku releases:rollback`). Image tags are mutable, so there is no per-commit tag to redeploy.
- **Web:** Netlify → Deploys → pick an earlier deploy → *Publish deploy* (instant).
- **Android:** uploads can't be deleted. Release a newer build, halt the staged rollout in the Play Console, or promote the previous build again.
- **A failed release:** fix the cause, then either use *Re-run failed jobs* on the Release run (it works only while that run's commit is still the newest on `main`; the guard refuses an older one, which would ship older code over newer) or start **Release** from `main` by hand with the areas ticked, or just push the fix: the failed area has no tag yet, so it is released again. Re-running an old run is never a rollback.
- **Code:** revert the release PR's merge commit through a new `develop → main` PR (or a `hotfix/*` PR), never by pushing to `main`.
