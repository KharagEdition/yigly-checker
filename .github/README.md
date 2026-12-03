# CI/CD

Three independent GitHub Actions workflows. Each runs automatically on a push to `main` that touches its own folder, and each can be run by hand. A push that touches nothing in a folder does not deploy that area; a push that touches all three deploys all three.

| Workflow | Auto trigger: push to `main` touching… | Target | Manual inputs |
|---|---|---|---|
| **Deploy Android** (`workflows/deploy-android.yml`) | `Android/YiglyChecker/**`, the workflow, `scripts/play.sh` | Google Play: **internal** on every push to `main`; any track (internal / alpha / beta / production) by hand | `track`, `version_code` (empty = Play's highest + 1), `version_name` (empty = `1.<versionCode>`), `production_rollout_percent`, `changes_not_sent_for_review` |
| **Deploy Web** (`workflows/deploy-web.yml`) | `Web/landing/**`, `netlify.toml`, the workflow | Netlify project `yiglychecker` | `prod` (off by default: a draft deploy with a preview URL, from any branch; tick it on `main` to publish) |
| **Deploy Backend** (`workflows/deploy-backend.yml`) | `backend/**`, the workflow, `scripts/heroku.sh` | Heroku app `yiglychecker-api` (Docker) | none; deploys `main` only |
| **Sync Heroku Config** (`workflows/sync-heroku-config.yml`) | manual only | Heroku config vars | none |
| **Build Desktop** (`workflows/build-desktop.yml`) | manual only (since 2026-12-02) | nothing: builds the unsigned Windows installer and keeps it as a workflow artifact for 14 days | none |

**Windows installer.** CI builds none. Deploy Web carries the installer that is live on the site
forward into every deploy (checked against its published SHA-256), because a Netlify deploy replaces
the whole site. A new installer is built and published from a maintainer's PC:
`scripts/deploy-local/deploy-web.ps1 -WindowsInstaller <path>` (or with the newest local Tauri build).

## PR Gate (required before merging)

Every pull request runs two workflows. Rules and reasons: [`docs/engineering/PR-RULES.md`](../docs/engineering/PR-RULES.md).

| Workflow | Check name | What it does |
|---|---|---|
| `workflows/pr-gate.yml` | **PR Gate** | secret scan (gitleaks), static security scan of new code (Semgrep), Claude AI review of bugs, security, tests and rules with a ready-to-merge or changes-needed verdict (needs the `CLAUDE_CODE_OAUTH_TOKEN` secret; a run that fails says why in a PR comment), the CI script tests when CI changes, and the backend's typecheck / lint / tests / audit when the backend changes. The other areas' jobs (web, Android, iOS YiglyCore, Desktop, Extension, Analytics) run only on Dependabot PRs: people run them with `pr-gate.sh local` |
| `workflows/pr-rules.yml` | **PR Rules** | PR description has every template section filled in, and the `Local gate: PASS — <commit>` line when app code changed; code changes come with test changes (or the `no-tests-needed` label plus a reason); changes to CI or the rules carry the `gate-change` label |

Every failure prints what is wrong, why it matters and how to fix it, and the PR Gate job summary lists all of them. Run the same checks locally with `bash .github/scripts/pr-gate.sh local`.

Both gate workflows run `main`'s copy of `scripts/pr-gate.sh`, so a PR cannot weaken the script that judges it.

**Labels.** `gate-change`: a maintainer read the PR's CI and rule changes line by line (required by PR Rules and the deploy guard for any change under `.github/`, `.gitleaks.toml`, `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md` or `docs/engineering/`). `hotfix`: emergency deploy without the checks, follow-up PR within 24 hours (PR-RULES §9).

**Deploy guard** (`scripts/deploy-guard.sh`, first job of every deploy workflow and of Sync Heroku Config). `KharagEdition` is a free-plan organisation, so GitHub cannot protect `main` on this private repository (that needs GitHub Team). Until then the guard refuses to deploy unless the commit is on `main` and is the merge of a pull request whose **PR Gate** and **PR Rules** checks passed (and, if it touched CI, carries `gate-change`). A direct push to `main` still lands, but it does not deploy: revert it and open a PR. Web previews (`prod` unticked) skip the guard. Each GitHub API call is tried up to 3 times (5 s, then 15 s apart) when it fails, returns nothing or returns invalid JSON; after that the guard still fails closed, and re-running the job is the fix. Tests: `bash .github/scripts/tests/deploy-guard.test.sh`.

**CI script tests** (`scripts/tests/*.test.sh`, run by the PR Gate whenever `.github/` changes): the deploy guard, the backend boot test's config handling (`heroku-boot-test`), the Android version inputs (`play-check-version`) and the workflow rules (`workflows`: actions pinned to commit SHAs, no `${{ inputs.* }}` inside scripts, production jobs gated on `main`, Docker base images pinned by digest). Pins are kept current by Dependabot (`dependabot.yml`), which bumps the SHA and its version comment together.

**Branch protection** (once the organisation is on GitHub Team; Settings → Branches → `main`): require a pull request, require the status checks **PR Gate** and **PR Rules**, require branches to be up to date, require conversation resolution, block force pushes and deletions, and do not allow bypassing. Keep the deploy guard as a second line.

| Name | Kind | Used by |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | secret | PR Gate — Claude AI review on a Claude Pro/Max plan. Create it on your PC with `claude setup-token` and paste it here with no space or newline around it (a trailing space made every review fail with "Not logged in" from 7 Nov to 3 Dec 2026). Reviews count against that plan's usage limits; drafts are not reviewed. Skipped with a warning when missing, or when a review ends without a verdict (usage limit or error): re-run the job later. |
| `ANTHROPIC_API_KEY` | secret (optional) | Pay-per-use alternative for the AI review, used only when `CLAUDE_CODE_OAUTH_TOKEN` is not set |
| `AI_REVIEW_MODEL` | variable (optional) | Claude model for the review, e.g. `claude-opus-5-5`; empty uses the plan's default |

## Manual deploy

GitHub → **Actions** → pick the workflow → **Run workflow** → choose `main` and any inputs → **Run workflow**. The button only appears once the workflow file exists on `main`. Production deploys refuse any other branch (the deploy job only runs on `main`, and the deploy guard checks it again); the one exception is a Deploy Web draft (`prod` unticked), which previews any branch.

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

- **Android versionCode** is taken from Play: the highest code across all bundles and tracks, plus one (`scripts/play.sh next-version-code`). Manual runs can override it. `versionName` stays in `app/build.gradle.kts`. The bundle's signature is checked against the keystore before upload, and the AAB, `mapping.txt` and native debug symbols are kept as a workflow artifact for 30 days. CI only writes to testing tracks; promote to production in the Play Console.
- **Web** builds with the Netlify CLI on the runner (`netlify build` runs `next build` and the Next.js runtime plugin from `netlify.toml`), then `netlify deploy --no-build`. Firebase config comes from the repository variables above, not from Netlify.
- **Backend** builds the Docker image, boot-tests it with an allow-listed part of the Heroku config (the Firestore service account and the active AI provider's key, masked in the log and passed by name, never on the command line; `JWT_SECRET` is a throwaway value and the other secrets stay on Heroku), releases it, and smoke-tests `/health`. A commit that doesn't change the image (tests, docs, workflow edits) builds an identical digest; the release step then does nothing and the smoke test re-checks the live app.

## Rollback

- **Backend:** Heroku dashboard → Activity → *Roll back to here* (or `heroku releases:rollback`), or re-run an older green *Deploy Backend* run. Image tags are mutable, so there is no per-commit tag to redeploy.
- **Web:** Netlify → Deploys → pick an earlier deploy → *Publish deploy* (instant), or re-run an older green *Deploy Web* run.
- **Android:** uploads can't be deleted. Push or dispatch a newer build to the track, or halt the release in the Play Console.
