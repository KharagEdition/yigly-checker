# Yigly testing playbook

The single source of truth for **how each feature in each app is tested**: the automated tests that
guard it, the live check a person or agent runs before saying "it works", when it was last verified,
and what is still not covered. Every session (human or AI) follows this before it moves on to a new
feature.

Related rules: [`PR-RULES.md`](PR-RULES.md) (the gate), [`LOCAL-DEPLOY.md`](LOCAL-DEPLOY.md)
(deploying from a PC), [`AI-PROVIDER-MONITORING.md`](AI-PROVIDER-MONITORING.md) (post-deploy AI
check), [`.github/README.md`](../../.github/README.md) (CI/CD).

**Keep it current.** When you add or change a feature, update its row in §2 in the same PR: the test
files, the live recipe, "last verified" (date + PR) and the gaps. A row that says "none" under
automated tests is a known gap, not a licence to add more untested code to it.

Contents: [1. Rules for every change](#1-rules-for-every-change) ·
[2. Feature matrix](#2-feature-matrix) · [3. Live-test recipes](#3-live-test-recipes) ·
[4. Before starting a new feature](#4-before-starting-a-new-feature) ·
[5. Top gaps](#5-top-gaps-no-or-weak-tests)

---

## 1. Rules for every change

### 1.1 The gate (run it before every PR, and before `gh pr ready`)

```bash
bash .github/scripts/pr-gate.sh local
```

It compares your branch with `origin/develop` (`origin/main` on `develop` or `hotfix/*`), works out
which areas changed (`cmd_areas`), and runs the checks below for each one. **This is where the app
tests run before a PR into `develop`** (CI runs nothing for it). CI runs them once more on the
`develop → main` release PR, for every area except Desktop, which only this gate tests (since
2026-12-09; before that only the scan, the review and the backend ran in CI). When everything passes on committed code it prints
`Local gate: PASS — <commit> — areas: … — <n> warning(s)`; paste that line under **Testing** (PR
Rules requires it, with the review line below, on a release that changes code) and run the gate again
after every push.

| Area (changed paths) | What the gate runs |
|---|---|
| backend (`backend/`) | `npm ci`, `npm run typecheck`, `npm run lint`, `npm test -- --ci tests/unit`, the offline eval suites (`tests/eval/benchmark`, `tibetan-rules-safety`: our own code on checked-in cases, no network), npm audit (new High/Critical only). Never the live suites (`english-chain.live`, `honorific-eval`, `humanize-eval`: real AI providers, billed), `tibetan-ground-truth` (rewrites a tracked report) or `grammar-eval` (cannot load, see §1.2) |
| web (`Web/landing/`, `netlify.toml`) | `npm ci`, `npm run lint`, `npm test` (Vitest), `npm run build` (with dummy `NEXT_PUBLIC_FIREBASE_*`), `node scripts/check-links.mjs` (every internal `<a href>` of the prerendered pages and every sitemap address is a page, route or public file of this build), audit |
| android (`Android/`, `tools/rules-bundle/`, `benchmark/data/grammar/bo.jsonl`) | `node build.mjs --check` in `tools/rules-bundle` (bundle matches the TypeScript), `./gradlew :app:testDebugUnitTest :app:assembleDebug` |
| ios (`iOS/`, `shared/*` except the ones below) | `swift test` in `iOS/Packages/YiglyCore` (local Swift, else Docker `swift:6.0`) |
| desktop (`Desktop/`) | `cargo test` in `Desktop/src-tauri`, `npm ci && npm test` in `Desktop/`, audit |
| extension (`Extension/`, `shared/review-fixtures/`) | `npm ci`, typecheck, lint, `npm test`, `NODE_ENV=production npm run build`, `npm run e2e` (Playwright, bundled Chromium), audit |
| analytics (`Analytics/`, `shared/analytics-contract/`) | `npm ci`, typecheck, lint, `npm test`, `VITE_DATA_SOURCE=sample npm run build`, audit |
| shared rules (`backend/src/utils/tibetan/*`, `basic-check/*`, `grammar-diff.ts`, `language.detector.ts`, `shared/basic-check/*`, `shared/rule-fixtures/*`) | backend + extension + web + android (the clients bundle that code) |
| ci (`.github/`) | every `.github/scripts/tests/*.test.sh` (deploy guard, boot test, Play version, workflow rules, local deploy, gate tests) |
| an app with a screen (android, ios, web, desktop, extension) | **hook only:** `maestro/run-smoke.sh` when that script exists (exit 77 = no device or browser: warning and `NOT run: smoke`); until it exists, a warning |

Always, whatever changed:

- **gitleaks** secret scan of the new commits. gitleaks missing is a failure, not a skip.
- **Semgrep** static security scan, the same version, rule packs and severity as CI, only findings
  new since the base. Semgrep missing is a failure with the install command. On a machine that is
  offline or cannot run it, `GATE_SKIP_SEMGREP=1` skips it with a loud warning and the result line
  says `NOT run: semgrep`.
- the **"tests changed with code"** rule (`cmd_tests`: backend, Android, iOS, Extension, Analytics,
  Desktop source changes need a test change, or the `no-tests-needed` label plus a reason in
  **Testing**).

**Then the independent review**, which no script can do: reviewers that did not write the code read
the diff with [`prompts/code-review.md`](prompts/code-review.md) (bugs, design, flow, tests) and
[`prompts/security-review.md`](prompts/security-review.md); serious findings are re-checked by
another reviewer; the result is a PR comment starting `## Independent review (AI)` and the line
`Local review: PASS — <commit> — <n> finding(s) fixed, <m> open` under **Testing**. Claude:
`/pr-check` does all of it. Before a PR is merged, `bash .github/scripts/pr-gate.sh merge-check <PR>`
checks that both lines and the comment are there for the PR's head commit and that the comment's
verdict is PASS (PR-RULES §8 says what is enforced by a machine and what rests on the author).

**Release.** On `develop` the gate compares with `origin/main`, so it tests everything queued since
the last release together: run it and the review there, put both lines in the release note, and open
the release PR `develop → main` as a draft (`gh pr create --draft --base main --head develop`); the
PR Gate does not run on drafts. Mark it ready (`gh pr ready`) only after both pass: Actions minutes
are limited (PR-RULES §8).

| Check | Local gate | CI (release PR only) |
|---|---|---|
| Secret scan (gitleaks) | yes | yes |
| Static security scan (Semgrep, new findings) | yes | yes |
| Tests changed with code | yes | yes (PR Rules) |
| backend: typecheck, lint, unit tests, offline evals, audit | yes | yes |
| web: lint, unit tests, build, internal links, audit | yes | yes |
| android, ios (YiglyCore), extension, analytics | yes | yes |
| desktop: `cargo test`, frontend tests, audit | yes | **no** (Windows runner) |
| CI script tests (`.github/scripts/tests`) | yes | yes |
| Review of bugs, design, flow, tests, security | independent review (`/pr-check`), recorded on the PR | Claude review job |
| Both result lines on the PR | `merge-check` (run by whoever merges) | PR Rules (release note) |
| Device and browser smoke flows | hook (`maestro/run-smoke.sh`) | no |
| Deploy guard | no (it judges the merge) | yes (Release) |

### 1.2 Running the gate on Windows (this project's PC)

The gate is a bash script: run it from **Git Bash**. Known environment quirks (none of them are code
problems; fix the environment, never the test):

| Symptom | Fix |
|---|---|
| Android step: `SDK location not found` | `export ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"`, or copy `Android/YiglyChecker/local.properties` (`sdk.dir=...`, gitignored) from the main checkout into a new worktree. JDK 17: `JAVA_HOME="C:/Program Files/Microsoft/jdk-17.0.20.101-hotspot"`; `--offline` works when Gradle has its cache. |
| iOS step: Docker `-w` path becomes `C:/Program Files/Git/src/...` | Fixed in the script (#322): it runs `env MSYS_NO_PATHCONV=1 docker run ...` itself, and `workflows.test.sh` keeps it that way. Do **not** export `MSYS_NO_PATHCONV=1` for the whole shell: it can break steps that pass Windows paths to `node`/`npm`, which rely on MSYS path conversion. If you set it globally, run the gate as `env -u MSYS_NO_PATHCONV bash .github/scripts/pr-gate.sh local`. |
| iOS step by hand | From the repo root (the tests read `shared/` and `iOS/` by path, so mount the **whole repo**): `MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD:/src" -w /src/iOS/Packages/YiglyCore swift:6.0 swift test` |
| iOS step: `docker` hangs, or Docker Desktop dies at start with "The file cannot be accessed by the system" | Stale sockets. Quit every Docker process, rename `%LOCALAPPDATA%\Docker\run` and `%LOCALAPPDATA%\docker-secrets-engine` (e.g. `*.broken-<time>`), start Docker Desktop again. Wrap `docker info` in `timeout 10`: it hangs while the engine is down. |
| iOS step skipped: "swift not available" | Start Docker Desktop (image `swift:6.0`). CI runs it anyway, but run it locally when `iOS/` or `shared/` changed. |
| `npm ci` wipes another checkout's `node_modules` | Never junction (`mklink /J`) a worktree's `node_modules` to the main checkout; run a real `npm ci` per worktree. |
| Desktop vitest: `Could not resolve vitest/config` | A dev/preview server was running during `npm ci`. Stop it, `rm -rf Desktop/node_modules && npm ci`. Same for `vite preview` in `Analytics/` (EPERM on rolldown's `.node`). |
| gitleaks / jq "not installed" | `winget install gitleaks jqlang.jq`, then restart Git Bash (PATH). Without gitleaks the gate fails; without jq the audit is skipped with a warning (CI still runs it). |
| "Semgrep not installed" | Native Windows works (no Docker): `python -m venv ~/.yigly-tools/semgrep`, then `~/.yigly-tools/semgrep/Scripts/python -m pip install semgrep==1.183.0`. The gate looks there, on PATH and in `SEMGREP_BIN`. It downloads the rule packs from semgrep.dev on every run (about a minute); "did not run" after two tries means the network. |
| `play-promote` CI test: `Could not open file or uri for loading private key from /proc/…/fd/63` | A native Windows OpenSSL (`/mingw64/bin/openssl`) is first on PATH and cannot read bash's process substitution. Run the gate with Git's own first: `PATH="/usr/bin:$PATH" bash .github/scripts/pr-gate.sh local`. |
| `ios-prepare` CI test (was `ios-ci-post-clone`): `Secrets.xcconfig is private to its owner` wants 600, gets 644 | Open (found 2026-12-11): NTFS under Git Bash does not keep file modes, so this one assertion fails on Windows whenever `.github/` changed; it passes on Linux and macOS (CI). Needs a maintainer's decision (a commented "filesystem keeps no modes" exception in the test), not a silent skip. |
| A backend test run leaves `benchmark/research/tibetan-engine/results/ground-truth-check.md` modified | `git checkout` it; never commit it. |
| `tests/eval/*` live suites | `english-chain.live`, `honorific-eval` and `humanize-eval` need real keys and are billed: by hand only. The gate runs `tests/unit` and the two offline eval suites. |
| `npm run eval` (`tests/eval/grammar-eval`): `Cannot find module './grammar-cases.json'` | The case file was never committed: `backend/.gitignore` ignores `*.json`. Found 2026-12-11 when the gate first tried the suite; open. Fix: commit the file with a `!tests/eval/grammar-cases.json` exception, then add the suite to `BACKEND_OFFLINE_EVALS`. |
| Tibetan output garbled from Python | `python -X utf8` (Windows writes cp1252 by default). |
| Disk full (C: at 0 MB) during builds | Old worktrees' `target/`, `build/`, `.output*` and `node_modules` once filled ~230 GB and stopped a session. Check free space before parallel builds; delete build output in finished worktrees only with the owner's OK. |

### 1.3 Tests with code

- **New behaviour → a test** in the same PR. **Bug fix → a regression test that fails before the fix
  and passes after.** State the symptom *and* the root cause in the PR (PR-RULES §3).
- If a test is truly impossible (UI-only, device-only, WebView2 timing), say why in **Testing** and
  attach evidence (screenshot, log, video). Add the gap to this file.
- Shared behaviour is tested once, from shared fixtures, by every app that implements it (see
  [§2.9](#29-shared-fixtures-the-contract-between-apps)). Change a fixture only when every consumer
  changes with it.
- Any new UI string needs an English **and** a Tibetan entry: the parity tests in every app fail
  otherwise. Mark self-drafted Tibetan "needs native review".
- Search for the same bug in the other apps (Android, iOS, Desktop, Extension share designs).

### 1.4 Never

- Call production from tests or reviews (Heroku API, Netlify site, the Firebase project, Upstash
  Redis, real AI providers). Tests use fakes, the Firestore emulator (`demo-` project id), a local
  backend, or Playwright's mocked backend. Live/eval suites (`npm run eval*`, `benchmark/`) are run by
  hand on purpose and their numbers pasted into the PR.
- Skip, delete, weaken or loosen a test or CI check to get green. Never disable a gate check; ask for a
  narrow, commented exception (PR-RULES §10).
- Put secrets, tokens, `.env` files or real user text in tests, fixtures, screenshots or PRs.
  Emulator/app screenshots can show the owner's signed-in account: don't attach those.

### 1.5 Flaky tests (known) and how to handle them

A flaky test is a bug in the test or the code, not noise. Procedure: (1) re-run **that test alone**;
(2) if it passes alone and fails under the full gate's parallel load, note it in the PR with the
command and both results; (3) open/fix it in its own PR with the root cause. Never add a skip, a
longer sleep without a reason, or a retry to hide it. CI's Playwright `retries: 1`
(`Extension/playwright.config.ts`) hides flakes that the local gate (`retries: 0`) shows: trust the
local result.

| Test | Symptom | Status |
|---|---|---|
| `Extension/tests/e2e/signin.spec.ts` (welcome tab) | race on the welcome tab opening | fixed in #283 (2026-11-26); watch for it |
| Extension e2e "EXT-11 underline" + Tibetan font card | measured a detached node / font applied on next frame | fixed in #324 (2026-11-27): measure in one page script (`firstMarkTop`), poll the card's font |
| Extension e2e feedback form (4 tests in `e/tools.spec.ts`): `element is outside of the viewport` | not a flake: the card was placed for 420 px and grew past the window's bottom; shows with Linux fonts (CI) | fixed 2026-12-01: the card moves up when it grows; `e/tools.spec.ts` "stays inside the window" |
| `Extension/tests/e2e/controls.spec.ts` "the top frame tells the popup which site" | "Receiving end does not exist": a fixed 300 ms wait for the content script, once in a full gate run (2026-12-01) | open; passed 5 times alone and in the next full run |
| `Extension/tests/e2e/frames.spec.ts` "underlines follow the text" | fails only under full-gate load | open; re-run alone |
| Extension Tibetan 1,000-text unit test | timeout under parallel gate load | fixed in #320 (30 s timeout) |
| `backend/tests/unit/safety.records.test.ts` (sign-in kinds: sign-up counted twice) | failed 1 run in 3 on main | fixed in #330 (2026-11-30, backend v40): `isNew` was guessed from `createdAt === lastSeenAt` (a second login in the same millisecond) and a real concurrent-first-login race; now a Firestore `create()`. #331 was a duplicate |
| Deploy guard (CI) "unexpected end of JSON input" | GitHub API flake | retries added (#150); re-run the job |
| Web `next build` "An error occurred in next/font" (CI) | Google Fonts download from the runner | the gate retries the build 3× |
---

## 2. Feature matrix

How to read a row: **Automated** = files that run in the gate (unless marked "not in gate") ·
**Live** = the check to run by hand, recipe in §3 · **Last verified** = the last date and PR where the
feature was tested in a running app (not just unit tests); "unit only" means no live run is recorded ·
**Gaps** = what nothing checks. Paths are shortened per table (prefix given above each table).

"Live" runs before 2026-11-30 were recorded in PRs, `Desktop/README.md`, and session notes; where none
was recorded the cell says so. Production deploy state is not tracked here (see
[`LOCAL-DEPLOY.md`](LOCAL-DEPLOY.md) and the PRs).

### 2.1 Backend (`backend/`)

Runner: Jest + ts-jest + Supertest, `npm test -- --ci tests/unit` (gate). Mocks Firebase, BigQuery and
Redis; no emulator needed. `tests/setup.ts` sets fake keys. Prefix `u/` = `backend/tests/unit/`,
`s/` = `backend/tests/unit/security/`, `e/` = `backend/tests/eval/` (eval = by hand, not in gate).

| Feature | Automated | Live | Last verified | Gaps |
|---|---|---|---|---|
| Sign-in / auth / tokens | `u/jwt`, `u/auth.email`, `u/access.resolve`, `u/access.service`, `u/tier.middleware`, `s/be01-refresh-token-not-access`, `s/be05-auth-revocation`, `s/be13-be24-login-gating`, `s/data01-account-deletion` | sign in on the web app against a local backend (§3.1); `/dev/token` for clients | 2026-11-30 (#330 sign-in/sign-up race) | dev-token users can't refresh (by design) |
| Grammar check (AI) `/v1/grammar/check-v2` | `u/grammar.service`, `u/grammar-v2.service`, `u/grammar.prompt`, `u/grammar.mode.route` (grammar/clarity, paid-only clarity), `u/grammar.cache-key`, `u/grammar.sent-offsets`, `u/grammar-diff`, `u/gibberish-detector`, `u/language.detector`, `u/text-sanitizer`, `u/cache*`, `u/try.router`, `s/be11-llm02-model-output-shape`, `s/llm06-languagetool-offsets`, `s/llm08-language-canonical`; eval: `e/grammar-eval`, `e/benchmark` | new English + new Tibetan sentence through a client; post-deploy AI check (§3.9) | 2026-11-30 (#327 gibberish false positive); quality: `GRAMMAR-QUALITY.md` (#276, 2026-11-26) | eval suites never run in CI (by design: billed) |
| Instant rules: server quick check `/v1/grammar/quick` + AI-down fallback | `u/grammar.quick.route` (503 `RULES_BUSY` when Harper is busy or failing), `u/grammar.quick.limits`, `u/quick.harper` (real Harper in its worker: same fixes, main thread free during a slow burst, queue cap), `u/harper-pool` (queue, priority, wait limit, timeout, crash, load failure; fake workers), `u/rules-vs-ai.capture`, `u/rules-vs-ai.compare` | `allowRulesFallback` client with the AI faked down; burst script (Alpine Docker, `harper-pool` from `dist/`: 50/100/1000 checks at once and 1000 over 10 s) | 2026-12-04 (Docker: Alpine, Node 22, 2 CPUs) | English quick check needs a 1 GB dyno (one Harper worker ~+300 MB RSS on Alpine); a burst beyond ~1 s of work is refused (503, the apps back off), not queued; 5000 characters of unknown words take 0.3-3 s each and are refused under load; production memory and real phones' handling of 503 not yet checked |
| Tibetan rules engine (`src/utils/tibetan/`) | `u/tibetan-{case,corrections,guards,honorifics,model-veto,numbers,order,orth,possible-issues,punct,sentence,verbs,rules,rules-version,extension-contract}`; eval: `e/tibetan-ground-truth`, `e/tibetan-rules-safety`; bundle drift: `node tools/rules-bundle/build.mjs --check` (android area) | Tibetan text in web editor / extension | 2026-11-26 (#256–#273 stack) | `u/tibetan-corrections` corpus part skips when the corpus file is absent; native-speaker review of rules pending |
| Tone (incl. friendly) | `u/tone.service`, `u/tone.prompt`, `u/tone.fresh`, `u/profile` | Rewrite tab in any client | 2026-11-23 (#250, #263); quality `TONE-QUALITY.md` | friendly warmth judged mild (doc); Tibetan tone cases need native review |
| Translation | `u/translation.service`, `u/language-names` | Translate tab in any client | unit only | the gibberish detector refused non-Latin, non-Tibetan text (audit 2026-11-27); #327 (2026-11-30) now counts letters in any script, but no live translate run is recorded |
| Humanize | `u/humanize.service`, `u/english-chain.services`; eval: `e/humanize-eval`, `e/english-chain.live` | Humanize tab (Premium) | unit only | — |
| Selection assist (ranged check) | `u/grammar.selection.route`, `u/grammar-v2.selection`, `u/selection-range`; fixtures `shared/selection-fixtures/` | via clients (§2.2/2.5/2.6) | 2026-11-22 (#249) | — |
| Personal dictionary `/v1/user/dictionary` + check filter | `u/dictionary`, `u/dictionary.route`, `u/grammar.dictionary`, `u/grammar.dictionary.route`; fixtures `shared/rule-fixtures/dictionary.json` | local e2e: Firestore emulator + Redis on 6390 + fake AI + dev JWT (§3.1) | 2026-11-27 (#286, #301–#303, local e2e) | — |
| Fair use / plans / quota | `u/fair-use` (rolling 5 h / 24 h windows, rules-only answer), `u/word-plans`, `u/tier.middleware`, `u/ai-queue-and-stream-refund`, `s/be03-word-quota-on-close`, `s/be06-word-quota-atomic`, `s/be20-one-quota` | admin config with a tiny window, check until `429 WORD_LIMIT_REACHED` `scope:'fair-use'` | 2026-11-28 (#295, backend v39) | AI budget is a lifetime total per provider with no alert (audit 2026-11-27 H-list) |
| Upgrade / `PREMIUM_REQUIRED` | `u/grammar.selection.route`, `u/grammar.mode.route`, `u/tier.middleware`, `u/app.smoke` | — | unit only | — (Google Play billing: see its own row) |
| Feedback | `u/feedback`, `s/data02-feedback-text-consent` | 👎 / "Wrong suggestion?" from a client | unit only | `platform` enum has no `desktop` (desktop sends `web` + screen) |
| Rate limiting | `u/rate-limit.double-count`, `s/be25-shared-rate-limits`, `s/be04-admin-limiter-shared`, `s/be07-public-write-caps`, `s/be04-be12-be16-public-surface.fixed` | — | 2026-11-26 (#281) | production has no Redis: limits are per dyno, in memory (audit 2026-11-27) |
| AI providers, chains, monitoring | `u/model-chain`, `u/model-routing`, `u/models`, `u/ai-executor`, `u/ai-monitor`, `u/request-timings`, `u/ai.error`, `u/ai.pricing`, `u/openrouter.provider*`, `u/check-ai-models.script`, `s/be08-llm03-chain-amplification` | post-deploy check + `check-ai-models.js` on a one-off dyno (§3.9) | 2026-11-26 (#277, #278, #282: all 8 chain models answered) | green CI does not prove providers work: always run §3.9 after a dependency bump |
| Analytics events + aggregates | `u/analytics`, `u/analytics.server-events`, `u/request-timings`, `analytics-agg/{aggregate-job,calculations,screens}`, `analytics-jobs/{analytics-snapshot,warehouse}` (fake warehouse), `s/data10-analytics-linkability`, `s/data11-retention` | `analytics-aggregate.js --dry-run` against BigQuery (owner) | unit only (merged 2026-11-27, #304–#318) | SQL never run against real BigQuery; no Heroku Scheduler in prod, so jobs never run |
| Safety layer (IP/geo, encrypted texts) | `u/safety.context` (fake MaxMind DB via `tests/helpers/mmdb-writer.ts`), `u/safety.records`, `u/safety.texts` (AES-256-GCM), `u/safety.final-text`, `u/logger.policy`, `s/data06-cache-privacy` | off unless `SAFETY_SINK` + `SAFETY_TEXT_KEY`; watch dyno memory (+137 MB geo) | unit only (#313, #314, #332) never enabled in production |
| Staff analytics API / admin | `u/admin.access.api`, `u/admin.config.api`, `u/config.repository`, `u/config.schema`, `analytics-admin/{analytics-admin.api,staff-auth}`, `s/be14-be15-be18-platform-config`, `s/be17-be21-errors-and-admin-input`, `s/be23-blocklist-last-good` | dashboard against a local backend (§3.7) | unit only | dashboard sign-in reply shape mismatched the backend (audit 2026-11-27) |
| Firestore rules (deny-all) | `firebase/test/rules.test.mjs` (emulator, **not in gate**), `s/data07-firestore-rules` (rules file stays deny-all) | `cd firebase && npm test` | — | emulator test not in the gate; rules not deployed by CI |
| Boot / config | `u/app.smoke`, `u/customer-errors`, CI `heroku-boot-test.test.sh`; deploy workflow boot-tests the image | `/health` after deploy | every deploy | production logger silent unless `NODE_ENV=development` (by design) |
| Reply `/v1/reply` (A1) | `u/reply.route` (moods, extras charging, 413/429, refund, Tibetan flag off/on, prompt injection, fence breaking, output shape) | Reply tab in a client against a local backend | unit only (2026-12-07) | Tibetan replies wait for native review (`AI_ACTIONS_TIBETAN_ENABLED` off); no live quality run yet |
| More-tab actions `/v1/assist/{summary,continue,explain}` + `/capabilities` (A2) | `u/assist.route` (each action, one vs. 3 results, explainIn, 404 unknown action, extras charging, 413/429, refund, Tibetan flag, injection, output shape, capabilities) | More tab in a client against a local backend | unit only (2026-12-07) | Tibetan waits for native review (`AI_ACTIONS_TIBETAN_ENABLED` off); no live quality run yet |
| Honorific converter `/v1/assist/honorific` (A2, **off**) | `u/honorific` (403 while off, nothing charged; on: both directions, Tibetan-only, capabilities; fixed set well-formed, words from the seed table, not in the prompt, listed in the review doc); eval: `e/honorific-eval` (live, by hand) | none until switched on | unit only (2026-12-07) | needs native review of the prompt and all 22 cases (`docs/ai-models/HONORIFIC-CONVERTER-REVIEW.md`) before `AI_HONORIFIC_ENABLED=true` |
| My tones, grammar notes, My assistants (A4, A5; Premium): `/v1/user/ai-preferences`, `/v1/tone/custom`, `/v1/assist/presets`, `/v1/assist/run` | `u/ai-custom.route` (Firestore in memory: save/replace, ids, 15 validation 422s, Premium-only saving and running, 404 unknown/other user's ids, presets hide our instructions, Tibetan preset refused, injection: fixed system prompt whatever is saved, fenced instruction and notes, obeyed injection → 502, runaway answer, capabilities) | Profile screen + Rewrite / More tab in a client against a local backend | unit only (2026-12-07) | grammar notes not yet applied to the grammar check or built-in tones; Tibetan waits for native review |
| Google Play billing `/v1/billing/play/verify` + RTDN `/v1/billing/play/rtdn` | `u/play-subscription` (states, grace, expiry, notification decoding), `u/premium-grants`, `u/play-api` (fake fetch, signed JWT), `u/play-billing.service` (memory Firestore: bind, other account, renew, cancel, hold, refund, linked token), `u/billing.route`, `u/access.service` (grants) | After Tashi's Play Console setup: Pub/Sub "Send test notification" → Heroku log shows `Play notification outcome=test`; licence tester buys on the internal track (with #437) → `play_purchases` doc appears, user's plan = premium; cancel in Play → RTDN arrives, Premium stays until expiry; refund in Play Console → Premium ends (docs/billing/PLAY-BILLING-POLICY.md) | unit only (2026-12-07) | never run against Google; needs Tashi's Play Console setup; access cache is per dyno (a plan change shows within 30 s on other dynos) |
| Referral `/v1/referral` + `/v1/referral/claim` (B3) | `u/referral.domain` (codes, refusal order, caps, person key, day maths), `u/referral.service` (memory Firestore: code made once, reward to both, extend running days, one claim per account, per phone and per person, 3/day and 10 total caps, inviter caps across re-created accounts, racing claims, deleted owner), `u/referral.route`, `u/security/data01-account-deletion` (referral records forgotten) | Two test accounts on the internal track (with the Android invite card PR): A copies the invite link → B installs from it, signs up, verifies → both get 7 days (Profile shows Premium until …); B tries again → "already used"; B deletes the account and signs up again with the same email → "already used" | unit only (2026-12-07) | `forgetUser`'s Firestore query is mocked, not run against Firestore; the device cap trusts the app's hash |

### 2.2 Website (`Web/landing/`)

Runner: Vitest + jsdom + Testing Library, `npm test`. The gate and CI run them since 2026-12-11,
with a link check on the built site (`scripts/check-links.mjs`, tests in
`scripts/check-links.test.mjs`). Prefix `src/`.

| Feature | Automated | Live | Last verified | Gaps |
|---|---|---|---|---|
| Sign-in / auth (+ desktop and extension hand-off) | `contexts/AuthContext.test.tsx`, `contexts/AuthContext.session.test.tsx`, `lib/auth.test.ts`, `lib/api-client.test.ts`, `lib/desktop-signin.test.ts`, `lib/extension-signin.test.ts` (dev extension ID on the allow-list), `components/DesktopHandoff.test.tsx`, `components/ExtensionHandoff.test.tsx` | sign in/out on `npm run dev` (§3.2); desktop sign-in through `/desktop-signin` | 2026-11-30 (#330) | — |
| Grammar check (AI) in the editor | `components/editor/useReview.test.ts`, `lib/ai-result-cache.test.ts`, `components/editor/{doc-roundtrip,possible-issues,useDocuments}.test.ts` | editor, English + Tibetan, local backend | 2026-11-26 (#268) | no browser e2e for the editor |
| Instant rules (Harper + Tibetan) + basic label | `lib/basic-check/index.test.ts`, `lib/basic-check/harper-words.test.ts`, `components/editor/basic-issues.test.ts` (real Harper, 60 s), `components/editor/useReview-basic.test.ts` (`i.basic` flag; instant misspellings kept after the AI answer) | instant-check harness `e2e/instant-check/` (§3.2) | 2026-11-30 (#334 spelling on, pick-from-3) | web says "basic fixes" (no "Basic check" label test); kept misspellings are not saved, so they are gone after a reload of an AI-checked paragraph |
| Accept / Accept all / Undo | `components/editor/useReview-basic.test.ts`, `useReview-dictionary.test.ts`, `ReviewPanel-dictionary.test.tsx` (Undo), `components/editor/selection/state.test.ts` | editor | 2026-11-18 (#220) | — |
| Tone | `lib/tone-hint.test.ts` | Rewrite in editor | unit only | — |
| Translation / Humanize | only via selection assist: `selection/{state,SelectionAssist,useSelectionAssist}.test.ts(x)` | selection-assist harness | 2026-11-22 (#251) | no dedicated test for the editor's translate/humanize screens |
| Selection assist | `components/editor/selection/{SelectionAssist,useSelectionAssist,state,snap,text-map}.test.*`, `lib/selection-prefs.test.ts` | `e2e/selection-assist/` harness, `?plan=premium|free` | 2026-11-22 (#251) | — |
| Personal dictionary | `lib/dictionary-store.test.ts`, `components/profile/DictionarySection.test.tsx`, `useReview-dictionary.test.ts`, `ReviewPanel-dictionary.test.tsx` | — | unit only (#310, 2026-11-28) | no live run recorded |
| Fair use / plans / upgrade links | `components/editor/ErrorNote.test.tsx` (429, fair-use "basic fixes until …"), `lib/links.test.ts`, `app/component/marketing-honesty.test.tsx` | — | 2026-11-30 (#333, web deploy live check) | "Upgrade" is `mailto:` (no checkout); `/#pricing` lands on the footer (mobile audit) |
| Feedback ("Wrong suggestion?", thumbs) | `ReviewPanel-dictionary.test.tsx`, `components/feedback/FeedbackThumbs.test.tsx` | — | unit only | — |
| UI language English ↔ Tibetan | `lib/i18n/messages.test.ts` (every Tibetan key, placeholders, Tibetan script unless allow-listed, no stale allow-list, no duplicate keys), `app/no-hardcoded-english.test.ts` (fails on English JSX text/attributes), `app/a11y-i18n.test.tsx`, `app/fonts.test.ts`, `lib/languages.test.ts` (language names follow the interface), `lib/dates.test.ts` (no English month in Tibetan), `lib/numbers.test.tsx` + "Tibetan digits" in `lib/i18n/messages.test.ts` (Tibetan digits; no Western digits in Tibetan strings outside listed names) | switch language, both themes; signed-in pages without Firebase: `e2e/tibetan-layout/` harness (`?page=profile` or `editor`, `&lang=bo`, `&plan=free`/`starter`/`premium`; mock API) | 2026-11-30 (#339; Tibetan layout round: audit `i18n-audit-2026-11-30-web-layout.md`) | ~drafted Tibetan needs native review (plan names, feedback, delete-account, countries now drafted too); no `?lang=bo` link |
| Tibetan typography (sizes, line heights, control heights) | `app/typography.test.ts` (tokens in `app/typography.css` per `docs/design/TIBETAN-TYPOGRAPHY.md`, Tailwind text sizes overridden, no per-component `[lang=bo]` rules, no sub-14 px literals, Tibetan font in the editor/profile stacks) | harness + `npm run dev`, Tibetan at desktop and phone width; compare with English | 2026-11-30 (Tibetan layout round) | visual only by hand; no screenshot diff test |
| Footer "Last updated" (build date) | `lib/build-date.test.ts` (commit date, `YIGLY_BUILD_DATE`, fallback), `app/component/Footer.test.tsx` (en "Last updated 30 Nov 2026", bo, no date) | after a deploy: footer shows the deployed commit's date | 2026-11-30 (Tibetan layout round) | date is the commit's (UTC), not the deploy's |
| Internal links (every page, the sitemap) | `scripts/check-links.mjs` on the build output (gate step "internal links of the built site resolve"), `scripts/check-links.test.mjs` | — | 2026-12-11: 1,644 links on 62 prerendered pages resolve | no `#fragment` check; pages rendered per request and links built only in the browser are not seen; external links are not fetched |
| Links (support, privacy, terms) | `lib/links.test.ts`, `app/component/Footer.test.tsx` | click each link on the deployed site | 2026-11-30 (#338) | `support@kharagedition.com` routing to be confirmed by owner |
| Desktop download section | `app/component/DesktopAppSection.test.tsx` (en/bo, with/without installer, URL + installer validation); `.github/scripts/tests/local-deploy.test.sh` (installer copy) | after web deploy: `/downloads/Yigly-Setup-x64.exe` 200 + size/SHA-256 match (§3.9) | 2026-11-30 (#340) | a CI web deploy removes the installer (by design, see LOCAL-DEPLOY) |
| Account deletion / local data | `app/delete-account/page.test.tsx`, `components/account/DeleteAccountPanel.test.tsx`, `lib/account-deletion.test.ts`, `lib/local-user-data.test.ts`, `components/profile/ProfilePage.test.tsx` | — | 2026-11-18 (#212) | — |
| Analytics (client) / security headers / SEO | `lib/analytics.test.ts`, `lib/security-headers.test.ts`, `app/sitemap.test.ts`, `app/writing/editor-css.test.ts` | — | unit only | — |

### 2.3 Android (`Android/YiglyChecker/`, one `:app` module: app + floating pill + keyboard)

Runner: JUnit4 + MockK + Truth, `./gradlew :app:testDebugUnitTest` (gate), plus the rules-bundle check.
Prefix `T/` = `app/src/test/java/com/kharagedition/yiglychecker/`, `AT/` = `app/src/androidTest/...`
(instrumented Compose tests: **not run by the gate or CI**; `./gradlew :app:connectedDebugAndroidTest`
with an emulator).

| Feature | Automated | Live | Last verified | Gaps |
|---|---|---|---|---|
| Sign-in / auth | `T/presentation/screens/login/{LoginViewModelTest,EmailAuthTest}`, `T/data/repository/AuthRepositoryImplTest` (Google), `T/data/remote/interceptor/{TokenAuthenticatorTest,AuthInterceptorTest}`, `T/data/repository/{AccountDeletionTest,LanguageAfterRefreshTest}`, `T/presentation/screens/profile/ProfileLogoutTest`, `T/assistant/ForgetAccountTest` | emulator, debug build → local backend (§3.3) | 2026-11-18 (#211 Google sign-in) | — |
| Grammar check (AI) in pill / app / keyboard ✨ | `T/assistant/{CheckSessionTest,AssistantControllerTest,TibetanFixPlacementTest,WordChangeTest,TextDiffTest,WriteFirstTest,ModelTextTest,AssistantErrorsTest,ReviewFixturesTest,TibetanGroundTruthTest}`, `T/data/repository/GrammarCheckRequestTest` (`allowRulesFallback`), `T/service/{NodeTextHandlerTest,BubbleWriteTest}` | pill in any app's field; keyboard ✨ panel | 2026-11-18 (#218, #237) | — |
| Instant rules (Tibetan, QuickJS) | `T/assistant/rules/TibetanRulesTest` (real bundle on the JVM), `T/assistant/InstantCheckSessionTest`, `T/TrimMemoryTest`; fixtures `shared/rule-fixtures/` + `shared/rules-bundle/` | type Tibetan with auto-check on | 2026-11-26 (#274: release build never run on a phone) | **no English instant rules on Android** (Harper not bundled); no "Basic check" label; release build untested on device |
| Accept / Accept all / Undo | `T/assistant/{CheckSessionTest,PillStateTest,CheckReportTest,InstantCheckSessionTest,DictionarySessionTest}`, `T/keyboard/{ReplaceSpanTest,ReplaceSelectionTest}` | pill + keyboard | 2026-11-18 (#218) | — |
| Floating pill: where it stays off (password/PIN fields, blocked apps, bank and payment apps, screens with a password field) and what the accessibility service asks for | `T/service/{FieldPolicyTest,BubblePrivacyTest,ScreenPolicyTest,AccessibilityServiceConfigTest}`, `T/data/local/{DefaultBlocklistTest,OverlayPreferencesBlocklistTest}` | phone with the service on: type in a chat app (pill shows), switch to a bank or UPI app and open its PIN screen (no pill, also when the PIN pad is the app's own); any app's sign-in screen (no pill in the user-name field either); back in the chat app the pill returns. Google Pay India: pay with the service on and note whether "Payments blocked for safety" still shows (it is Google Pay's own check, not ours) | unit only (2026-12-10) | `ScreenPolicy` and the service's use of it never run on a phone; an app whose package name has no bank/pay/wallet/upi part and is not listed is covered only by the password-field rules; name-matched apps cannot be switched on by the user; Google Pay India blocks payments while the service is on and no code change is known to lift that |
| Tone / Translation / Humanize | `T/assistant/{AssistantControllerTest,WritingPreferencesTest,PlanLimitTest,LanguageRepositoryTest}`, `AT/keyboard/KeyboardAssistantTabsTest` (not in gate) | keyboard and pill tabs | 2026-11-23 (#263 friendly) | `LanguageRepository` list not compared with `shared/languages/languages.json` |
| Personal dictionary | `T/data/dictionary/{PersonalDictionaryTest,ApiDictionaryRemoteTest}`, `T/assistant/DictionarySessionTest`, `T/assistant/rules/DictionaryBundleTest`, `T/presentation/screens/profile/appsettings/DictionaryViewModelTest`, `AT/keyboard/DictionaryCardTest` (not in gate) | Settings › App › Your dictionary: add a word, remove it (emulator) | 2026-11-30 (mobile parity, emulator: add/remove only) | sync to the server not checked live; "Add to dictionary" from a card not run on a device |
| Fair use / plans / upgrade links | `T/assistant/PlanLimitTest`, `T/assistant/InstantCheckSessionTest` (`fairUseUntil`), `T/data/repository/QuotaMapperTest`, `T/domain/model/{PlanCardsTest,UserQuotaTest,WordsTest}`, `T/utils/AppLinksTest` (no code links to the website pricing, legal links), `T/keyboard/KeyboardParityTest` | — | unit only (#321, #333) | not on Play internal until Actions runs |
| Feedback (thumbs, "Wrong suggestion?") | `T/assistant/{FeedbackSessionTest,CheckReportTest}`, `T/data/feedback/FeedbackRequestTest`, `T/keyboard/KeyboardParityTest` | — | unit only | keyboard panel has no 👍/👎 (comment box can't be typed into from the IME) |
| UI language English ↔ Tibetan | `T/utils/TibetanStringsTest` (every `values/strings*.xml` key has a non-English `values-bo` value with the same placeholders), `T/utils/NumberLocalizationTest`, `T/data/repository/LanguageAfterRefreshTest` (regression), `T/presentation/screens/profile/appsettings/AppSettingsViewModelTest`, `T/assistant/AssistantErrorsTest` | switch to བོད་ཡིག: keyboard view, pill and toasts rebuild (§3.3) | 2026-11-30 (#336, emulator) | ~299 drafted Tibetan strings need native review |
| Keyboard (IME): Tibetan standard + Wylie, English, prediction | shared fixtures: `T/keyboard/{WylieFixtureTest,TibetanScriptFixtureTest,TypingFixtureTest,TibetanPredictFixtureTest,EnglishFixtureTest,AlternatesFixtureTest,LayoutFixtureTest}` via `SharedFixtures.kt`; also `T/keyboard/{KeyboardOptionsTest,ClipboardHistoryTest,FieldPrivacyTest,TypingEnginePrivacyTest,KeyboardParityTest}`, `T/service/{FieldPolicyTest,BubblePrivacyTest}` | IME on emulator: `DemoFieldActivity` (§3.3) | 2026-11-18 (#226 parity, #218) | backspace per code point, Return performs editor action (KEYBOARD.md) |
| Analytics events | `T/data/analytics/{EventTrackerTest,FirebaseEventMapperTest,CompositeEventSinkTest,ConsentGatedDestinationTest}` | — | unit only | tracking numbers wrong on the dashboard (audit 2026-11-27) |
| Settings look + About line (Help and feedback, Language and theme, version · last updated) | `T/utils/AppVersionLineTest` (format, YYYY-MM-DD only, `BuildConfig.BUILD_DATE` is a commit date), `T/utils/TibetanStringsTest` | Settings › Help and feedback in English, Tibetan, dark (`docs/design/mobile-parity/`) | 2026-11-30 (mobile parity, emulator) | no Compose UI test for the screens; parity with iOS tracked in `docs/design/MOBILE-PARITY.md` |
| Help: Premium and payment questions + Contact support (H3) | `T/presentation/screens/profile/help/SubscriptionFaqTest`, `T/utils/TibetanStringsTest` | Settings › Help and feedback: open each of the 5 Premium questions in English and Tibetan; Contact support opens the email app to support@kharagedition.com with subject "Yigly Checker for Android" | 2026-12-07 (unit only) | "Open Upgrade … Restore purchase" and "choose Yearly" are true only once the Play Billing price page (P0) ships; Tibetan answers need native review; no Compose UI test |
| First-run setup questions + ready card (H1) | `T/presentation/screens/setup/{SetupFlowTest,SetupViewModelTest}`, `T/keyboard/HelpFocusTest`, `T/utils/TibetanStringsTest` | Fresh install (or Home › Finish setup): answer each question; the Yigly keyboard opens in the chosen script and layout; the ready card lists the saved values; Change opens the question and Next returns; Skip changes nothing; English only skips the layout question; English and Tibetan UI | 2026-12-07 (unit only) | no Compose UI test; `aiHelpFocus` has no visible effect until the K1/A3 AI buttons ship; Tibetan strings need native review |
| Settings: "Get Yigly on your computer" card (H4) | `T/presentation/screens/profile/ComputerCardTest`, `T/utils/TibetanStringsTest` | Settings (bottom): Copy link, then paste it somewhere (Android 12 and below shows "Link copied"); Share opens the share sheet with one line and https://yiglychecker.kharagedition.com/#desktop; the link opens the website's desktop section; English and Tibetan | 2026-12-07 (unit only) | no Compose UI test; the price page (P0) should show the same card |
| Home + Settings: "Yigly pop-up (Accessibility)" quick entry (on/off, one tap to the phone's setting, payment-app note) | `T/utils/AccessibilityScreenTest` (Android 13+ opens Yigly's own Accessibility page, older the list; falls back to the list when the phone has no such page; component is the manifest's service; consent only when turning on), `T/utils/TibetanStringsTest` | Home: card under the keyboard card says on or off; tap while off → disclosure → Yigly's Accessibility page; tap while on → the page straight away; switch it there and come back: the card and Settings › Assistant row show the new state; open "A banking or payment app shows a safety warning?" → note + 3 steps; same row and note in Settings; in བོད་ཡིག too | unit only (2026-12-10) | never run on a phone or emulator (none was running); the card's Compose UI has no test; the one-service page is untested on Samsung/Xiaomi settings apps (falls back to the list if it is missing, but a page that opens on the wrong place would not be caught); Tibetan strings are an AI draft |
| Settings › Guides (H2) | `T/presentation/screens/setup/GuidesTest`, `T/utils/TibetanStringsTest` | Settings › Writing › Guides: Try it here opens the demo and Done returns to Guides; with no links filled in, only the demo card and the "on the way" line show; after pasting a test https link into `Guides.kt`, its card shows (still, title, length) and opens in the browser; English and Tibetan | 2026-12-07 (unit only) | no videos recorded yet; no Compose UI test |
| Price page + Google Play Billing (P0, B2 intro offer) | `T/domain/model/PlanOffersTest` (cards from Play's offers, per-month rounded up, real saving only, intro offer only when Play returns one), `T/presentation/screens/plans/PlansViewModelTest` (buy, pending, cancel, failed, other account, try later, restore, already owned, start-up sync, signed out, Play missing), `T/data/billing/PremiumPurchasesTest` | licence tester buys on the internal track with Play Console products set up (backend #422 deployed with its config vars): open Upgrade → price page shows Play's yearly and monthly prices → buy yearly with a test card → "Premium is on" → Profile shows Premium; cancel in Play → Premium ends at period end; Restore purchase on a second phone signed in to the same account | unit only (2026-12-07) | Play Billing wrapper (`PlayBillingGateway`) untested without Play; screen not screenshot-tested; Tibetan strings need native review |
| Invite card + install referrer (B3, Android) | `T/data/referral/ReferralTest` (codes, referrer parsing, device hash, server answers, auto-claim keep/drop, card state) | Internal track, two Google accounts on two phones, #422 + #441 deployed: phone A → price page → Share → send link; phone B opens the link → installs from Play → signs up → verifies → both see Premium (Profile) and A's card says "1 friend joined. You earned 7 days."; phone B → "Have an invite code?" → A's code again → "You have already used an invite." | unit only (2026-12-07) | `PlayInstallReferrer` untested without Play; no screenshot test; Tibetan strings need native review |
| Keyboard typing switches (K4): double space → full stop, backspace undoes autocorrect, capitalise the first word | `T/keyboard/TypingSwitchesTest` | `DemoFieldActivity`, English: Settings › Keyboard › Typing shows all three on; `ok` + two spaces → `ok. ` (off → two spaces); `teh ` → `the `, backspace → `teh` (off → one character); empty field Shift on, `hi. there` → `Hi. There` (off → unchanged, Shift still works by hand); Tibetan: second space after a tsheg stays a space with double space off | unit only (2026-12-07, #420) | not yet run on the emulator |
| Keyboard clipboard choices (K3): keep for 1 hour / 1 day / until deleted, keep 10 / 25 / 50, Clear all | `T/keyboard/ClipboardChoicesTest` | `DemoFieldActivity`: defaults 1 hour and 25; Until deleted shows the warning line; copy 12 with the limit at 10 → newest 10, pinned stay and don't count; Clear all → confirm → empty, pinned too; Tibetan UI | unit only (2026-12-07, #427) | not yet run on the emulator |
| Keyboard size and fit (K2): height 80–130 %, key text 80–140 %, separate landscape height, borderless keys | `T/keyboard/KeyboardSizeSettingsTest` | `DemoFieldActivity`: preview follows both sliders; old short/normal/tall opens as 88/100/112 %; landscape uses the portrait height until its own slider is moved, then each keeps its own; borderless keys have no fill and still show a press; light and dark; Tibetan layout fits at 80 % and 130 % | unit only (2026-12-07, #428) | not yet run on the emulator |
| Keyboard key sound: own samples (Soft click, Typewriter, Pop), a lower variant for space / delete / return, quiet on silent, vibrate and Do Not Disturb, independent of the phone's "Touch sounds" setting | `T/keyboard/KeySoundTest` (style saved and read, key → sample, silent / vibrate / DND → no sound, the six samples ship and are ≤ 60 ms, regression: no system key click effect in the keyboard), `T/utils/TibetanStringsTest` | a real phone with sound on and the phone's Touch sounds **off**: Settings › Yigly keyboard › Key sound on → the three chips appear, each tap plays that sound; type in English and Tibetan → every key sounds, space / delete / return lower; ringer on vibrate or silent, or Do Not Disturb on → no sound; system volume changes the loudness; switch off → no sound | unit only (2026-12-10) | **sound never heard by a person yet** (an AI cannot listen): how the three samples sound and how loud they are needs the owner's ear; samples are regenerated with `python tools/key-sounds/generate.py` |
| Keyboard number pad for number, PIN, phone and date fields (from `EditorInfo.inputType`): digits 1–9 and 0 in three columns, delete and the action key; `-` / `.` only in signed / decimal fields; dial-pad symbols for phone; `/ - : .` for dates; Tibetan keyboard: number and date pads open on ༡༢༣ with a 123 ⇄ ༡༢༣ key, never in PIN and phone fields (always ASCII) | `T/keyboard/NumberPadTest` (inputType → pad for every class and flag, the keys of each pad, Tibetan digit rule, a PIN typed on a Wylie keyboard is ASCII, PIN privacy: no learning, suggestions, AI buttons, paste chip or clipboard capture) + shared fixture `number-pad.json` | `DemoFieldActivity` (PIN, Amount, Phone number, Date fields): PIN → digits only, no balloon over a pressed key, empty bar; Amount → `-` and `.`, on a Tibetan keyboard the ༡༢༣ key switches the digits and back; Next moves to the phone field with its dial pad; Date → `/ - : .`; landscape; another theme; a real banking app's M-PIN field | 2026-12-10, emulator `Medium_Phone_API_37.0` (PIN, Amount with the ༡༢༣ key, Phone, landscape, default theme, Tibetan keyboard) | not tried: a real banking app, the other themes, an English keyboard on screen (unit tests only), web page number fields; a standard Android number field drops Tibetan digits (seen on the emulator), so on a Tibetan keyboard, where number and date pads open on ༡༢༣ (owner's decision), the user taps 123 there; iOS side is a separate PR |
| Keyboard landscape layout (setting Keyboard settings → Layout → Landscape layout: Full width / Split (default) / Split + 123): in landscape the letters are in two halves with an empty middle or a 3×4 number pad there (Tibetan digits first on a Tibetan keyboard, 123 ⇄ ༡༢༣ key); a numeric field's pad is centred; portrait unchanged | `T/keyboard/SplitLayoutTest` (setting default/saved/unknown, where the English, Tibetan, Wylie, shift, number-row and symbol rows are cut, no key lost or repeated, half-rows fill their half, unique ids, middle pad digit rule) + shared fixture `split-layout.json` | `DemoFieldActivity`, phone on its side: Split → two halves, both type (English, Tibetan, Wylie), space on both sides; Split + 123 → pad in the middle types digits, on a Tibetan keyboard ༡–༠ first and the 123 key switches; PIN field → centred pad; Full width → as before; upright → as before; Keyboard settings → Layout → chips and the small picture | 2026-12-10, emulator `Medium_Phone_API_37.0` (Split and Split + 123 in English and Tibetan, middle pad and its key, centred PIN pad, portrait, settings chips and picture, Paper theme) | not tried: Full width on screen after the change (unit tests + same drawing code), other themes, borderless keys, Wylie on screen, a real phone in the hands, iOS |
| Keyboard emoji skin tone (K6) | `T/keyboard/EmojiSkinToneTest` | long-press 👍 → strip of 6 tones, pick one → typed with it; 👋 🙏 then open with that tone, 😀 ❤️ unchanged; Recents has one entry per emoji; tone remembered after reopening the keyboard | unit only (2026-12-07, #430) | not yet run on the emulator |
| Keyboard paste chip for what you just copied (K5) | `T/keyboard/PasteOfferTest` | copy in another app → chip with the first 16 characters in the bar, tap pastes and the chip goes; after 60 s no chip; never offered twice; no chip in password, no-learning (incognito) fields or for clips marked sensitive (Android 13+) | unit only (2026-12-07, #431) | not yet run on the emulator |
| Keyboard undo key after AI changes + mic key (K7) | `T/keyboard/{AiUndoTest,VoiceInputTest}` | signed in on the local backend: apply an AI change → undo key, tap → text back; moving the cursor or changing field removes it; undo of a selection change restores the selection text; with Google voice typing installed the mic key opens it, without it or in a password field no mic key; API 26–27 and 28+ | unit only (2026-12-07, #432) | not yet run on the emulator |
| Keyboard one-tap AI buttons in the suggestion bar (K1) | `T/keyboard/AiBarTest` | signed in on the local backend: bar shows Check, Rewrite, Humanize (labels with no suggestions, icons only with them); tap → ✨ panel opens on that tab with the field's text; panel tabs list the bar buttons first; no buttons in password / no-send fields or while typing Wylie | unit only (2026-12-07, #433) | not yet run on the emulator |
| Choose and order your AI buttons (A3) | `T/keyboard/AiButtonsChoiceTest` | Settings › Keyboard › AI buttons: drag reorders and is kept, bar and ✨ tabs follow; TalkBack offers Move up / Move down; remove all → "No buttons"; at most 3; fresh install: setup's "what do you want help with" puts that button first; Tibetan UI | unit only (2026-12-07, #434) | not yet run on the emulator |
| Keyboard colour themes (L1): Paper, Night, Snow, Saffron, Maroon, Turquoise, Juniper; light/dark follows the app | `T/keyboard/KeyboardColorThemeTest` (picker order, lookup, unknown → Paper, saved choice, Paper = old colours, every set ≥ 4.5 : 1 for key text, bar icons and return, accent always blue, opaque) | Settings › Keyboard › Layout › Theme shows Paper; pick each theme (ring and preview move); `DemoFieldActivity` Tibetan + English: keys, bar, popup and return use the theme; app Light/Dark/System → keyboard follows | unit only (2026-12-07, #429) | not yet seen on the emulator; Tibetan theme names need native review; iOS has no themes (MOBILE-PARITY F14) |
| Keyboard "Use my photo" (L2, Premium): system photo picker, copy in `filesDir/keyboard/`, dimming 0–80 % | `T/keyboard/KeyboardPhotoTest` (Premium + switch + copy only, defaults, saved switch and dimming, clamped and bad values, sample size, EXIF rotation, private path) | Free: switch on → Premium notice; Premium: picker opens with no permission prompt, a sideways portrait shows upright, dimming changes the preview, photo behind the keys only (not the bar or ✨ panel), change and remove photo; back to Free → plain theme | unit only (2026-12-07, #436) | `KeyboardPhotoStore` has no instrumented test; not yet seen on the emulator; Tibetan strings need native review; iOS later (F14) |
| Reply tab (A1) in the pill sheet and keyboard ✨ panel | `T/assistant/ReplyTest`, `T/data/repository/ReplyRequestTest`, `T/assistant/AssistantControllerTest` (tab order) | local backend with `/v1/reply`: pill › Reply; nothing sent on open, Paste or mood change; paste, choose a mood, Write replies → 3 cards; ↻ 3 more; long-press copies; Use replaces the field text; keyboard panel works with Paste; Tibetan with the server flag off → "coming soon" notice, no retry; Free with extras used up → lock notice, nothing sent | unit only (2026-12-07, #423) | never run on a device or against the backend; overlay focus for typing/paste untried on a phone; keyboard panel has no selection prefill and cannot Use into an empty field; Tibetan strings need native review |
| More tab (A2): Summary, Continue writing, Explain, Honorific | `T/assistant/MoreTest`, `T/data/repository/AssistRequestTest`, `T/assistant/AssistantControllerTest` (tab order) | local backend with `/v1/assist`: only capabilities requested on open, Honorific hidden; Summary one card, Use replaces; Continue 3 cards, ↻ 3 more, "Add to my text" appends; Explain one card in the app's language, Copy only; with honorific on: Tibetan text shows Honorific and the direction chips; repeat in the keyboard ✨ panel; Free with extras used up → lock notice | unit only (2026-12-07, #435) | never run on a device or against the backend; Continue appends at the end, not at the cursor; Tibetan strings need native review |
| My tones and My assistants (A4, A5, Premium) | `T/assistant/MyAiTest`, `T/presentation/screens/profile/aicustom/AiCustomViewModelTest`, `T/data/repository/AiCustomDtoTest` | local backend with the custom routes, Premium test account: Profile › My tones & assistants: add a tone, a preset and your own assistant, set grammar notes; Rewrite › My tones runs (3 cards, 3 more, Use); More › My assistants (one card, Use); Free: crowned chips + Upgrade notice, nothing sent, items read-only, Delete all after confirm | unit only (2026-12-07, #439) | never run on a device or against the backend; instructions with `<<<`/`>>>` refused only by the server; Tibetan strings need native review |

### 2.4 iOS (`iOS/`: app + keyboard extension; only `iOS/Packages/YiglyCore` is tested)

Runner: XCTest via `swift test` in Docker `swift:6.0` (gate, Linux). Prefix `Y/` =
`iOS/Packages/YiglyCore/Tests/YiglyCoreTests/`. **The App and Keyboard targets have no tests and are
never compiled outside a Mac.** `JSCRulesEngineTests` and Keychain/`Security` tests compile out on
Linux (Mac only).

| Feature | Automated | Live | Last verified | Gaps |
|---|---|---|---|---|
| Sign-in / auth | `Y/EmailAuthTests`, `Y/AuthRefreshTests`, `Y/APIClientTests`, `Y/AccountDeletionTests`, `Y/HistoryStoreTests` (Keychain, Mac only) | Mac + device only | 2026-11-21 (#224, unit only) | no Mac build since the November changes |
| Grammar check (AI) in keyboard Review | `Y/ReviewSessionTests`, `Y/AssistantReviewTests`, `Y/AIUnavailableReviewTests`, `Y/APIClientTests` (`RulesFallbackAPITests`), `Y/CorrectionLocatorTests`, `Y/ReviewFixtureTests`, `Y/ModelTextTests`, `Y/DocumentEditorTests`, `Y/WordReplaceTests` | Mac + device | unit only | UIKit code never compiled (owner's Mac build owed) |
| Instant rules (Tibetan, JavaScriptCore) + check while typing | `Y/TibetanRulesTests` (156 fixture cases via `CorrectionLocator`; `JSCRulesEngineTests` Mac only), `Y/InstantReviewTests`, `Y/TypingRulesTests` | by hand in WebKitGTK `jsc` (§3.4); device memory check in Instruments | 2026-11-27 (#296–#299; jsc 159/159) | JSC tests never in CI; keyboard memory (50–60 MB limit) unmeasured; no "Basic check" label |
| English spelling alerts in the keyboard, offline (Apple `UITextChecker`; a choice of up to 3 words, never in Accept all) | `Y/SpellingAlertsTests` (which words are read, UTF-16 offsets after emoji, mixed Tibetan/English, names/links/handles left alone, the word being typed, limits, merge with the server's fixes, personal dictionary), `Y/SpellingReviewTests` (Review: shown until the AI answers, pick another word, Accept all leaves them, dismissed stays gone; ✨ count while typing, server busy or offline) | device: misspell a word in Notes with the network off, open ✨ | 2026-12-04 (unit only, Docker `swift:6.0`) | **keyboard code never compiled** (`SystemSpellChecker`, the card's word chips): Mac build + device check owed; `UITextChecker` time per pause on a long field unmeasured; the two new Tibetan strings need native review; with a selection (no single Accept) an alert can only be dismissed |
| English rules of our own in the keyboard, offline (layer 2: repeated word, a/an, capital after . ! ? and "I", spacing; sure fixes, in Accept all; same JS context as the Tibetan rules; iOS only) | JS: `Extension/tests/unit/shared/english-rules.test.ts` (fixture `shared/rule-fixtures/english-rules.json`: 19 cases that fire, 28 false alarms that must not; UTF-16 after emoji, applying every fix leaves nothing, a/an sounds, no other app's source uses it) and `node tools/rules-bundle/build.mjs --check` (the bundle answers every case; its function list is fixed); Swift: `Y/EnglishRulesTests` (fixture through the Swift half with a fake engine, the word being typed not read, bad answers dropped, one engine shared with Tibetan, merge order Tibetan > server Harper > own > spelling alert, language of a device fix; real bundle in JSC Mac only), `Y/EnglishRulesTypingTests` (✨ count after the pause, no flicker, private field, dictionary filter; Review shows them and Accept all applies them, not alerts) | device: type "I have a apple . i think so" in Notes with the network off, open ✨ | 2026-12-04 (unit only, Docker `swift:6.0` + Node) | **keyboard code never compiled** (`AssistantModel` wiring): Mac build + device check owed; JSC now loads for English-only text too (keyboard memory unmeasured); time per pause on a long field unmeasured; the rule set is deliberately small (Harper on the server and the AI find the rest) |
| English quick check in the keyboard (server Harper, `POST /v1/grammar/quick`) only when there is enough text: finished sentences (`.` `!` `?`, closing quote, line break) at a 2 s pause or every 8 words, at least 6 English words per call (a short sentence waits and goes with the next), the sentence being typed only after a 5 s pause; Review sends any length; 503 `RULES_BUSY` backs off at least `Retry-After` (capped 5 min) and caches nothing; per-sentence cache, one call at a time, no private fields, nothing queued offline | `Y/QuickCheckThrottleTests` (below/at the 6-word threshold, short sentence rides along, unfinished sentence waits for 5 s, the 8-word trigger never sends half a sentence, line break / closing quote, Review sends anything, Retry-After longer and shorter than the back-off, typical-session estimate 14 → 2 calls), `Y/EnglishQuickCheckTests` (typing under 6 words sends nothing but Review does, Review sends the sentence being typed, busy server: no call before Retry-After, no "no mistakes" cache), `Y/APIClientTests` (`RulesBusyError` from the `Retry-After` header, else `details.retryAfterSeconds`, else 5; other errors stay `APIError`) | device: type a short reply and a long paragraph in Notes with a proxy, count `/v1/grammar/quick` calls | 2026-12-04 (unit only, Docker `swift:6.0`) | **keyboard never compiled with it**; the call saving is an estimate from one simulated session, not measured on a device; server side of `RULES_BUSY` is PR #381 (not merged); a short last sentence ("Thanks for your help") gets no Harper while typing, only the device layers and Review |
| Accept / Accept all / Undo | `Y/ReviewFixesTests` (KBD-2), `Y/InstantReviewTests`, `Y/ReviewSessionDictionaryTests`, `Y/TypingEngineTests` (autocorrect undo) | device | 2026-11-21 (#213, unit only) | — |
| Tone / Translation / Humanize | `Y/AssistantTests` (tone, Rewrite tiles, Humanize choices), `Y/AccountAPITests`, `Y/FeedbackTests`, `Y/ProfileTests` | device | unit only | no translate UI / language-list test |
| Personal dictionary | `Y/PersonalDictionaryTests`, `Y/PersonalDictionaryFixtureTests` (`shared/rule-fixtures/dictionary.json`), `Y/ReviewSessionDictionaryTests` | device | unit only (#312, 2026-11-28) | never built or run |
| Fair use / plans / upgrade links | `Y/ProfileTests` (plan cards, quota), `Y/AuthRefreshTests` (plan-limit codes), `Y/AssistantTests` (extras 429) | StoreKit sandbox (`iOS/docs/ios-purchases.md`) | 2026-11-21 (#228, unit only) | no upgrade/pricing URL test |
| Feedback | `Y/FeedbackTests` (Wrong suggestion, thumbs, check report), `Y/KeyboardUILogicTests` | device | unit only | — |
| UI language English ↔ Tibetan | `Y/LocalizationParityTests` (en/bo `.lproj` parity, #337) | Mac build | 2026-11-30 (#337 merged, unit only) | **never built on a Mac**; drafted Tibetan needs native review |
| Settings › About: version · last updated, FAQ | `Y/AppVersionLineTests` (format en/bo, bad dates, keys in both tables, `project.yml` stamps `YiglyBuildDate` from `git log -1`) | Mac build: `plutil -p` the built Info.plist (`docs/design/MOBILE-PARITY.md` §4) | 2026-11-30 (unit only) | build phase and FAQ rows never compiled |
| Keyboard: Tibetan standard + Wylie, English (LatinIME), prediction | shared fixtures: `Y/SharedFixtureTests` (Wylie, TibetanScript, Typing, TibetanPredict, English, Alternates, Layout), `Y/WylieConverterTests` (210 EWTS vectors), `Y/TibetanPredictionTests` (`.ylm` parity); also `Y/{TypingEngineTests,TibetanScriptTests,LatinEnglishEngineTests,KeyboardOptionsTests,KeyboardUILogicTests,EmojiClipboardTests,FieldPrivacyTests,SuggestionTests}` | device checklist in `iOS/README.md` | 2026-11-21 (#240, unit only) | `LayoutFixtureTests` covers only the letter grid + QWERTY geometry (Kotlin covers all pages) |
| Key sound: three choices (Soft click = the iPhone keyboard's own clicks, Typewriter, Pop), a variant for delete and for space/return/Shift, same on English and Tibetan keys; chips with preview in Settings | `Y/KeySoundTests` (three choices and their saved values, unknown → Soft click, every key action → letter/delete/modifier, system sounds 1104/1155/1156, file names, off or no Full Access → nothing, the six WAV files exist and are 16-bit mono PCM ≤ 60 ms ≤ 6 KB, not clipped), `Y/AccountAPITests` (`keySoundChoice` key), `Y/LocalizationParityTests` (titles in en + bo); `python3 iOS/Tools/KeySounds/generate_key_sounds.py --check` (files match the generator) | device checklist in `iOS/README.md` ("Key sound"): each sound on letters, ⌫, space; silent switch; Keyboard Clicks off; music keeps playing; Settings chips preview | 2026-12-10 (unit only, Docker `swift:6.0`) | **app and keyboard code never compiled or heard on a device** (`KeySoundPlayer`, `KeyFeedbackPlayer`, `KeySoundChoiceRow`); whether System Sound Services plays in a keyboard extension on current iOS, and the loudness of our samples next to the system click, need a device; Tibetan chip names are an AI draft |
| Number pad in number fields: `.numberPad` / `.asciiCapableNumberPad` / `.decimalPad` (and `.phonePad`) show a phone-style pad (Android's four-column grid) instead of the bar and keys; 123 ⇄ ༡༢༣ toggle, opening on the digits of the keyboard's default language (Tibetan → ༠–༩), ASCII only and no toggle for phone, ASCII-number, password/PIN/code/card fields; `.numbersAndPunctuation` opens the full keyboard on 123 | `Y/NumberPadTests` (keyboard type → pad, every other type keeps the keyboard, the number, decimal and phone rows written as Android's fixture cases read, 🌐 in an empty place, every pad has each digit, ⌫ and return once and rows 10 wide, where the toggle shows, the default-language rule (8 cases) and field → digits end to end, ༠–༩ code points, symbols typed as is, toggle label, key sound variants, digits not fed to Wylie and a pending syllable committed first), `Y/LocalizationParityTests` (VoiceOver labels in en + bo) | device checklist in `iOS/README.md` ("Number pad"): number and decimal fields, height and landscape, themes, Tibetan toggle, text ⇄ number field, `.numbersAndPunctuation`, VoiceOver | 2026-12-10 (unit only, Docker `swift:6.0`) | **keyboard code never compiled or seen on a device** (`NumberPadView`, `KeyboardModel` pad state, root view switch); not yet read from `shared/keyboard-fixtures/number-pad.json` (Android's PR #525 adds it; the Swift cases are written in its shape and must move to it once it is on `develop`); iOS shows its own keyboard for phone pads and secure fields, so those paths can't be reached on a device; decimal separator is always "."; Borderless keys is not applied to the pad |
| Split keyboard in landscape: Settings › Landscape layout = Full width / Split (default) / Split with number pad; two halves at the thumbs, space on both, pad `1–9, 123⇄༡༢༣ 0 .` in the gap with the default-language digit rule; portrait and iPad full width | `Y/SplitKeyboardTests` (the three choices and saved values, unknown → Split, portrait and iPad → full; every English, Tibetan, Wylie, 123 and symbol row splits where the design says, with and without 🌐; space on both halves and never under 1.25 units; each half's widths add to 1 and no key is lost or doubled; odd inputs; column widths fit the screen; the gap pad's rows and where its toggle shows; the `landscapeLayout` key), `Y/LocalizationParityTests` (titles in en + bo) | device checklist in `iOS/README.md` ("Split landscape keyboard"): every page on both halves, previews and long-press at the inner edges, rotation, the three choices, the gap pad's digits | 2026-12-10 (unit only, Docker `swift:6.0`) | **app and keyboard code never compiled or seen on a device** (`SplitKeysView`, `GapPadView`, `LandscapeLayoutRow`); the tests split copies of the rows' widths (the real rows are in the keyboard target, which is not compiled here), so a changed layout needs its test row changed too; no shared fixture with Android yet (`feat/android-landscape-split` was not on the remote); key sizes on real phones and the 38 % / 22 % widths are untried; Tibetan strings are an AI draft |
| Analytics events | `Y/AnalyticsTests` (batching, event names from `backend/src/analytics/event-names.ts`, consent) | — | unit only | — |
| Reply in the keyboard ✨ panel (A1, `POST /v1/reply`): message = selection or Paste (pasteboard read only on tap, Full Access), 4 moods, 3 replies per mood, 3 more = `fresh`, Use types over the selection or at the cursor | `Y/ReplyTests` (request body, client path + `X-Request-ID`, per-mood cache, stale answers dropped, extras lock, `LANGUAGE_NOT_AVAILABLE` notice with no retry, replies cleaned of newlines and hidden characters, 3000-character limit, strings are keys) | device: select a message in Notes, ✨ › Reply, each mood, Use; copy a message in Messages, Paste | 2026-12-07 (unit only, Docker `swift:6.0`) | **keyboard code never compiled** (Mac build owed); no intent box (a keyboard can't type into its own fields); no 👍/👎 on replies yet; not run against a server with `/v1/reply` |
| More tab in the keyboard ✨ panel (A2, `POST /v1/assist/{action}`, `GET /v1/assist/capabilities`): Summary (Use replaces), Continue writing (3 suggestions, 3 more = `fresh`, Add appends after the selection or at the cursor), Explain (Copy only, `explainIn` = app language), Honorific (only when `honorific: true`, direction toggle, hidden on 403 `FEATURE_NOT_AVAILABLE`) | `Y/AssistActionTests` (per-action body fields, client path + GET capabilities, missing capability = off, 403 hides the tile for the session, results per tile and per honorific direction, stale answers dropped, extras lock, `LANGUAGE_NOT_AVAILABLE` notice, cleaning per use, append spacing incl. tsheg/shad, strings are keys) | device: ✨ › More on a paragraph in Notes, each tile; Honorific needs the server flag on | 2026-12-07 (unit only, Docker `swift:6.0`) | **keyboard code never compiled** (Mac build owed); no 👍/👎 on results yet; not run against a server with `/v1/assist` |
| My tones in Rewrite and My assistants in More (A4, A5, Premium): list from `GET /v1/user/ai-preferences` cached in the App Group (cleared on sign-out), run with `POST /v1/tone/custom` (3 versions, 3 more) and `POST /v1/assist/run` (Use replaces, Copy); 403 `PREMIUM_REQUIRED` locks, 404 `NOT_FOUND` hides the chip and reads the list again | `Y/CustomRunTests` (list decode + defaults, only saved/named/Premium entries run, PUT sends only given fields and new entries without id, DELETE with no body, presets, App Group store round trip, run bodies incl. exactly one of assistantId/presetId, `CustomRunSession` rules, strings are keys) | device: Premium account with a tone and an assistant saved on the web or Android; ✨ › Rewrite › My tones, ✨ › More › My assistants | 2026-12-07 (unit only, Docker `swift:6.0`) | **keyboard code never compiled**; **no iOS settings screen yet** to add/edit/delete tones, grammar notes and assistants (client methods `updateAIPreferences` / `deleteAIPreferences` / `assistPresets` are ready and tested); not run against a server with these routes |

### 2.5 Desktop (`Desktop/`, Tauri 2, Windows)

Runners: `cargo test` in `src-tauri` (inline `#[cfg(test)]` modules) + Vitest/jsdom `npm test` (both in
gate, Windows runner). Prefix `rs/` = `Desktop/src-tauri/src/`, `D/` = `Desktop/src/`.

| Feature | Automated | Live | Last verified | Gaps |
|---|---|---|---|---|
| Sign-in (browser loopback, refresh token in OS store) | `rs/auth.rs`, `rs/api.rs` (refresh), `rs/lib.rs`, `D/windows/SettingsWindow.test.tsx` (sign out on all devices), `D/windows/CardWindow.test.tsx` (signed-out prompt) | dev sign-in against local backend; production sign-in via website `/desktop-signin` | 2026-11-18 (#225) | dev sign-in lost on restart (dev token can't refresh) |
| Grammar check (AI), check window around the caret | `rs/api.rs`, `rs/session.rs` (5 s debounce, unchanged text, undo/redo), `rs/issue.rs`, `rs/offsets.rs`, `D/windows/CardWindow.test.tsx`; fixtures `shared/review-fixtures/windows.json` | app matrix (§3.5) | 2026-11-30 (#328, #329; app installed from cb26d543) | — |
| Instant rules (Harper + Tibetan in hidden webview) + "Basic check" label | `D/lib/rules.test.ts` (Harper, mixed English/Tibetan), `D/windows/CardWindow.test.tsx` ("marks the instant rules' fixes as Basic check"); `rs/session.rs` (rule misspellings the AI skips stay after its answer, Accept all leaves them, no second check, long text, dismissed); `rs/text_access/windows.rs` (46 fixes all underlined) | type with rules always on; type a line of misspellings ("so whcih speeling chekcing scrreenhot flickeing appd chrashed"), wait for the AI check: the words it skips keep their underline; 40+ misspellings all underlined | 2026-12-01 (unit only for kept misspellings and the 100-underline cap) | gate's `cmd_areas` does not mark Desktop changed for `shared/basic-check/*` (audit 2026-11-27) |
| Accept / Accept all / Undo (write-back) | `D/windows/CardWindow.test.tsx`, `rs/session.rs`, `rs/popup.rs`, `rs/lib.rs` (accept-all undo), `rs/text_access/windows.rs` (merging a line's fixes, a fake field failing midway, waiting for a slow app; the real UIA write has no test, check by hand: §3.5) | Notepad, Word, Chrome, Edge, Claude app | 2026-11-30 (#329 write in place) | Slack Accept never tested in a real workspace; Outlook/Teams untested; insertions get no underline |
| Pill, placement | `rs/placement.rs` (incl. a word card above its word stays above), `rs/assistant.rs` | real app | 2026-11-30 (#326) | `Pill.tsx` has no test; the sticky side (2026-12-01) not seen in the real app |
| Card (layout, scroll) | `D/windows/CardWindow.test.tsx`, `D/windows/CardWindow.fit.test.tsx` (height that depends on `fits`: no flicker), `D/styles.test.ts` (same body width with and without `fits`), `D/windows/Marks.test.ts` | card harness (body width equal in both states, 2026-12-01) + real app: hover a word near the screen's bottom, the card stays still | 2026-12-01 (harness); real app 2026-11-30 (#326) | flicker fix not seen in the real app; "card cut off at 150 % scaling" never reproduced; #248 added a safety check |
| Suggestions left after a change (typing, Accept, Accept all, half-finished write) | `rs/session.rs` (`stale_tests`: one per reported bad card), `rs/issue.rs` (`follow`, `changes`, whole-word search, tsheg/shad), `u/core/stale-fixes.test.ts` (same in the extension) | accept some fixes, type before the others, check every card still shows a sensible word | 2026-12-01 (unit only) | Android and iOS still search inside words and keep old offsets; not tried in a real app |
| Hover cards | `rs/hover.rs` (13, incl. a word under the open card), `rs/assistant.rs` (`no_lock_is_held_in_an_if_let`), `CardWindow.test.tsx` | real app, Notepad (two lines of mistakes, mouse into the card over the next line, fast switching between words) | 2026-11-30 (hover hang fix) | hang itself is a timing race: no live repro, guarded by the lock test; Claude app chat box not re-tested |
| Tray (Pause), per-app switch, autostart | `rs/settings.rs`, `rs/privacy.rs`, `rs/config.rs`, `SettingsWindow.test.tsx` (autostart only mocked) | by hand: Pause from tray, Settings → Apps | 2026-11-04 (README matrix) | **tray has no test; autostart has no test; no auto-update exists** |
| Selection assist (Premium) | `D/windows/SelectionPopup.test.tsx`, `Marks.test.ts`, `rs/selection.rs`, `rs/popup.rs` (21); fixtures `shared/selection-fixtures/` | local mock backend: Notepad, Word, Chrome textarea/input, password box | 2026-11-20 (#253; screenshots `docs/desktop/screenshots/selection-assist/`) | — |
| Tone / Translation / Humanize tabs | `CardWindow.test.tsx`, `SelectionPopup.test.tsx` (Friendly chip), `D/lib/languages.test.ts`, `rs/lib.rs` (rewrite limit) | real app | 2026-11-23 (#263) | — |
| Personal dictionary (Rust port) | `D/lib/dictionary.test.ts`, `rs/dictionary.rs` (every case of `shared/rule-fixtures/dictionary.json`), `rs/dictionary_store.rs`, `SettingsWindow.test.tsx`, `CardWindow.test.tsx` | — | unit only (#317, 2026-11-28) | never run in the real app |
| Fair use / plans / upgrade links | `CardWindow.test.tsx` (fair-use note, See plans), `SelectionPopup.test.tsx` (crown), `SettingsWindow.test.tsx` (plan links) | — | 2026-11-30 (#333, unit) | — |
| Feedback (thumbs, "Wrong suggestion?", report) | `D/lib/feedback.test.ts`, `CardWindow.test.tsx`, `rs/hover.rs`, `rs/api.rs` | — | unit only | — |
| UI language English ↔ Tibetan | `D/lib/i18n.test.ts` (same keys, Tibetan script, placeholders, Rust strings), `rs/ui_language.rs`, `SettingsWindow.test.tsx`, `CardWindow.test.tsx`; Tibetan typography tokens pinned by `D/styles.test.ts` ("Tibetan typography": one face, no size-adjust, no Tibetan font-size/width, Himalaya last); no Tibetan text under 14 px (size tokens, `D/styles.test.ts`), plan names translated (`D/lib/i18n.test.ts`, `SettingsWindow.test.tsx`) | Settings → App language, real app; harness screenshots en/bo at 100 %/150 % (`docs/desktop/screenshots/tibetan-layout/`) | 2026-11-30 (#335 live; layout PR live) | drafted Tibetan needs native review; rule in `docs/design/TIBETAN-TYPOGRAPHY.md`; translate chips show language names in English |
| Settings version line ("Updated <build date>") | `D/lib/buildDate.test.ts` (commit date, `YIGLY_BUILD_DATE`, no-git fallback), `D/lib/i18n.test.ts` (`buildDateLabel` en/bo), `SettingsWindow.test.tsx` (line in both languages) | Settings footer in the built app | 2026-11-30 (layout PR) | date is the commit date of the build, not the release date |
| Privacy (password/secret fields, terminals, never-read apps) | `rs/privacy.rs`, `rs/text_access/*`, `rs/lib.rs` (CSP, capabilities) | Edge password field: no pill | 2026-11-04 | — |
| Analytics events | none | — | — | **Desktop sends no analytics events** (audit 2026-11-27) |
| Installer build | none (CI `build-desktop.yml` builds it, main only) | `npx tauri build --ci`, install, launch | 2026-11-30 (installer from 1d3dfce9) | unsigned (SmartScreen warning) |
| macOS: menu-bar app (no Dock icon), mac bundle config, app language from macOS | `rs/ui_language.rs` (Tibetan language tags, status rows in both languages), `rs/settings.rs` (menu names the user), `cargo test` on macOS (274 pass, 2026-12-08) | `npm run tauri dev` on macOS 27 (Apple silicon): runs as an accessory app (`lsappinfo` type UIElement), Settings opens when signed out | 2026-12-08 (unit + dev run) | menu-bar icon, menu rows, ⌘, / ⌘Q, Pause, sign-in + Keychain not yet seen by a person on a Mac; `.dmg` not built |
| macOS: non-activating floating windows (pill, card, underlines, selection button/popup) | `rs/panel.rs` (collection behaviour) | `YIGLY_PANEL_SPIKE=1 npm run tauri dev` (debug only: the pill stays at 400,300): on macOS 27 every floating window logs `prevents activation: true` and the pill shows, floating. **To check by hand:** type in TextEdit, click the pill: TextEdit stays the active app, the caret stays, typing goes on in TextEdit | 2026-12-08 (mechanism only) | the click itself not tested (no event-posting permission in the session); card taking the keyboard for the feedback form untested |
| macOS: Accessibility permission window + menu row, reading the field (AX), native write, underline boxes, selection, Secure Input, bundle-id deny-list | `rs/text_access/macos.rs` (editable roles, password fields, read window around the caret, offset ↔ AX range, back-to-front edits, line split, points → pixels per display), `rs/privacy.rs` (mac deny-list + browsers), `rs/accessibility.rs`, `D/windows/PermissionWindow.test.tsx`, `D/lib/i18n.test.ts` | permission window opens at start while not allowed (macOS 27, 2026-12-08). **To check by hand** after allowing the dev build: TextEdit, Notes, Safari, Chrome, Slack, Mail; a password field (no pill); Terminal (no pill); Secure Input on (no pill) | 2026-12-08 (unit + start only) | nothing read from a real app yet (needs the permission); typed/paste fallbacks and undo not built (step 4); no "Secure Input is on" message |

### 2.6 Browser extension (`Extension/`, WXT + Preact, Chrome/Edge)

Runners: Vitest/jsdom `npm test` + Playwright `npm run e2e` (both in gate). Prefix `u/` =
`Extension/tests/unit/`, `e/` = `Extension/tests/e2e/` (fixture pages in `e/pages/`: textarea,
controlled, contenteditable, lexical, prosemirror, quill, model-editor, mail, frames, dark, tibetan,
extension-signin).

| Feature | Automated | Live | Last verified | Gaps |
|---|---|---|---|---|
| Sign-in (website hand-off, dev ID) | `u/bg/signin.test.ts`, `u/ui/popup.test.tsx`, `u/config-build.test.ts`, `e/signin.spec.ts`, `e/account.spec.ts` | dev profile + local backend (§3.6) | 2026-11-18 (#217) | `e/signin.spec.ts` welcome-tab race (§1.5) |
| Grammar check (AI), underlines, hover card | `u/bg/{api,worker}.test.ts`, `u/core/{issue,offsets,session,review-fixtures,placement,window}.test.ts`, `e/check.spec.ts`, `e/behaviour.spec.ts`, `e/possible.spec.ts`; fixtures `shared/review-fixtures/` | dev profile on a local page | 2026-12-01 (card kept in the window) | real sites never checked (§3.6) |
| Instant rules (Harper + Tibetan) + "Basic check" (dashed underline) | `u/bg/basic*.test.ts` (basic, basic-real, basic-spelling, basic-mixed, basic-dictionary), `u/bg/tibetan.test.ts`, `u/content/controller-basic.test.ts`, `e/basic.spec.ts`; `u/core/session.test.ts` (misspellings kept after the full check, 46 underlines); typo-heavy lines vs other Latin-script languages (`u/bg/basic-spelling.test.ts`, `backend/tests/unit/harper-lints.english.test.ts`); measurements by hand: `HARPER_MEASURE=1`, `MEASURE_MIXED=1` | — | 2026-12-01 (unit only for kept misspellings) | short chat lines of 2-3 letter typos ("teh mesage didnt sned agian") still count as not English |
| Accept / Accept all / Undo | `e/check.spec.ts` (check, underline, hover card, accept, accept all, undo), `e/selection.spec.ts`, `e/tools.spec.ts` | — | 2026-11-27 | — |
| Rich editors, frames, shadow DOM | `e/check.spec.ts` (Lexical, ProseMirror, Quill, model editor, controlled), `e/tools.spec.ts` (Rewrite in rich editors), `e/mail.spec.ts` + `u/adapters/contenteditable.test.ts` (Gmail/Outlook quoted text), `e/frames.spec.ts` (EXT-6 iframes, EXT-7 shadow DOM, EXT-11, EXT-19), `u/content/frame.test.ts`, `u/content/site.test.ts` | — | 2026-11-27 (#324) | Google Docs only asserted "unsupported" (`u/policy/sites.test.ts`); `frames.spec.ts:54` flaky under load |
| Field / site policy (password, card, never-check) | `u/policy/{fields,sites}.test.ts`, `e/check.spec.ts` (password and card fields), `e/controls.spec.ts` | — | 2026-11-18 | — |
| Tone / Translate / Humanize, selection assist | `e/tools.spec.ts`, `e/selection.spec.ts`, `u/content/assist.test.ts`, `u/core/{selection-tabs,languages,selection-fixtures}.test.ts`, `u/bg/selection.test.ts`, `u/overlay/{selection-popup,language-picker}.test.tsx`, `u/adapters/selection-rects.test.ts` | — | 2026-11-22 (#252) | — |
| Personal dictionary | `u/bg/{dictionary,worker-dictionary,basic-dictionary}.test.ts`, `u/core/session-dictionary.test.ts`, `u/shared/{dictionary,words,split}.test.ts`, `u/overlay/cards-dictionary.test.tsx`, `u/ui/options-dictionary.test.tsx`, `e/dictionary.spec.ts` | — | 2026-11-28 (#316, e2e) | not tried in a real browser profile |
| Fair use / plans / upgrade links | `u/content/fair-use-note.test.ts`, `u/ui/popup.test.tsx`, `e/behaviour.spec.ts` (EXT-10, EXT-20 See plans), `e/check.spec.ts` (plan limit), `e/selection.spec.ts` (403 `PREMIUM_REQUIRED`) | — | 2026-11-30 (#333) | — |
| Feedback | `u/core/feedback.test.ts`, `e/tools.spec.ts` (EXT-14) | — | 2026-11-17 (#206) | Tibetan feedback-form strings stay English on purpose |
| Settings, popup, options, dark mode | `u/ui/{popup,options,options-dictionary}.test.tsx`, `u/settings.test.ts`, `u/overlay/theme.test.ts`, `e/controls.spec.ts`, `e/smoke.spec.ts` (permissions) | — | 2026-11-18 (#245) | — |
| Version line (version + build date) in Options and popup | `u/ui/version.test.tsx` (en/bo, UTC, no date, `resolveBuildDate`), `u/ui/pages-css.test.ts` (bundled Tibetan font on body before system-ui, Tibetan ≥ 14 px) | `npm run build`, open Options and the popup: "Version 0.1.0 · built <commit date>" | 2026-11-30 (Tibetan layout round) | — |
| UI language English ↔ Tibetan | `u/i18n.test.ts` (parity; Tibetan digits, none Western in `bo.ts`), `u/ui/version.test.tsx` (Tibetan date digits), `e/controls.spec.ts` (Tibetan UI, bundled Tibetan font) | dev profile | 2026-11-30 (#338/#339 links) | `bo.ts` drafts need native review |
| Analytics events | none | — | — | **extension sends no analytics events** (decision 11: no analytics in v1) |
| Store release | `webstore.test.mjs` (version from store + tags, pending review skips a push / fails a manual run, upload polling, submit, API errors with the setup hint), `workflows.test.sh` (a push only uploads a draft; zip kept one day); store zip built locally with `YIGLY_STORE_BUILD=1 npm run zip` after `npm version 1.5.0` (manifest 1.5.0, MV3, no `key`) | Release → `extension` = `draft`, then `submit`; real-site checklist before each submit (§3.6) | 2026-12-10 (unit + local zip); never run against the real Web Store | `Web/landing/src/lib/extension-signin.ts` has `RELEASE_EXTENSION_IDS = []`: a store-installed extension cannot sign in until its item ID is added there; the store setup (STORE-RELEASE-SETUP §D) is not done yet |

### 2.7 Analytics dashboard (`Analytics/`, Vite + React)

Runner: Vitest/jsdom `npm test` (gate) + `VITE_DATA_SOURCE=sample npm run build`.

| Feature | Automated | Live | Last verified | Gaps |
|---|---|---|---|---|
| Staff sign-in, 401 → refresh → retry once → sign out | `Analytics/src/auth/{AuthContext.test.tsx,access.test.ts}`, `Analytics/src/api/client.test.ts` | `VITE_DATA_SOURCE=api` against a local backend (§3.7) | unit only (#307, 2026-11-27) | sign-in reply shape mismatched the backend (audit 2026-11-27); never deployed |
| Screens (Overview, Funnel, Users, timeline, audited "view text") | `Analytics/src/screens/{screens,Users}.test.tsx`, `Analytics/src/lib/{lib,screens,users}.test.ts`, `Analytics/src/api/sample/{sample,users}.test.ts` | sample data: `npm run dev` | unit + sample (#308, #311) | real data never shown |
| Config / CSP | `Analytics/src/config.test.ts`, `Analytics/csp.test.ts` | `npm run preview` (production CSP) | unit only | — |

### 2.8 CI, gate and deploy (`.github/`, `scripts/deploy-local/`)

| Feature | Automated | Live | Last verified | Gaps |
|---|---|---|---|---|
| PR gate areas + tests-with-code | `.github/scripts/tests/pr-gate-tests.test.sh` (Markdown, docs/, IDE settings and .gitignore mark no area), `workflows.test.sh` (actions pinned, no `${{ inputs.* }}` in scripts, production and tag jobs on `main` behind the guard, reusable workflows callable only, PR workflows only for PRs into `main`, source-branch step, app jobs for every changed area, Windows only in Build Desktop and macOS only for iOS and the Mac on standard runners behind the fork guard, Docker digests, `MSYS_NO_PATHCONV` docker call, AI review comments when it fails, web release carries the installer without a Windows build, Build Desktop manual, Dependabot targets `develop`) | `bash .github/scripts/pr-gate.sh local` | release PR only | 2026-12-09 (unit); live run pending the first release PR | `shared/basic-check` doesn't mark Desktop; firebase rules test not run; Desktop never runs in CI |
| Local gate: scans, result line, lists shared with CI | `.github/scripts/tests/pr-gate-local.test.sh` (fake Semgrep and gitleaks: arguments, findings, missing tool fails, `GATE_SKIP_SEMGREP` shows as `NOT run`, a scan that did not run is not a pass; the result line of `local` on a throwaway repository; smoke hook exit codes; Semgrep version/packs, offline eval list, web tests and link check the same in `pr-gate.sh` and `pr-gate.yml`) | `bash .github/scripts/pr-gate.sh local` | 2026-12-11 (real Semgrep 1.183.0 and gitleaks on Windows) | the per-area steps of `local` are not run by a test (they need the toolchains) |
| Gate and review lines, `merge-check` | `.github/scripts/tests/pr-gate-receipt.test.sh` (a code change without either line fails, head commit passes, older commit warns on the release note and fails in `merge-check`, open findings and `NOT run` warn, `FAIL` or an HTML comment does not count, only docs need nothing: unknown paths, deletions and the rule files count as code; `merge-check` with a fake `gh`: newest review comment must name the head commit under its heading with verdict PASS or OK, a PR with more files than GitHub lists judged as code) | PR Rules on the release PR; `merge-check` before a merge into `develop` | 2026-12-11 | trust-based: CI cannot prove the run or the review happened; nothing forces `merge-check` to be run for a PR into `develop` |
| Windows installer carried forward | `workflows.test.sh`, `local-deploy.test.sh` (`.json` written) | the web release smoke test checks `/downloads/Yigly-Setup-x64.exe` | 2026-12-02 dry run of the step against the live site | the home-page version fallback breaks if that text changes; it is only used until the first local installer deploy writes `.json` |
| Deploy guard | `.github/scripts/tests/deploy-guard.test.sh` (incl. PR source must be `develop` or `hotfix/*` of this repository, never a fork's branch of that name; `hotfix` label only on `hotfix/*`; only the newest commit on `main` deploys, so a re-run of an older run is refused) | first job of Release | 2026-12-09 (unit); live run pending | — |
| Backend boot test | `.github/scripts/tests/heroku-boot-test.test.sh` | Release boot-tests the image | — | cannot run locally (needs config vars); local deploy says so |
| Android versioning | `.github/scripts/tests/play-check-version.test.sh` | Release → android build: versionCode = Play highest + 1 | — | — |
| Local deploy scripts | `.github/scripts/tests/local-deploy.test.sh` | `deploy-backend.ps1`, `deploy-web.ps1` + post-deploy checks (§3.9) | backend v43 (cb26d543) and web 2026-11-30 | — |
| Release: what changed, tags | `.github/scripts/tests/release-areas.test.sh` (per-area comparison with the last release tag, retry of a failed release, docs, IDE settings and `.github`-only pushes ship nothing, manual ticks and store modes (`ios`/`extension`/`mac`), a push maps to testflight/draft/draft, invalid modes refused, guard output), `release-tag.test.sh` (tags only what succeeded, never a preview, a promote, an iOS submit or a skipped store area, a taken name warns, API failure is a warning, hostile version names refused) | Actions → Release run summary ("Release plan" table) | 2026-12-09 (unit); live run pending | tags are created by the `tag` job with `contents: write`; a lost tag only repeats one release |
| Release workflow (backend → web, Android, iOS, extension, Mac) | `workflows.test.sh` (triggers, box per area, every client after the backend, no re-test, artifacts only while private, never the IPA, zip and DMG one day, a push never submits or publishes (mode and manual run both required), one release per area at a time and never cancelled, no Web Store key after `npm ci`, Mac compiled before the keychain exists, signing keys non-extractable and always removed, each store workflow gets only the secrets it declares and Release passes all of them (no `secrets: inherit`), `contents: write` only in the tag and GitHub Release jobs, which tag the extension and Mac right after their build); actionlint (`.github/actionlint.yaml` names the `xcode-27` runner) | Actions → Release | 2026-12-09 (static); live run pending | no release tags exist before the first run, so the first push to `main` releases only its own changes: commits that were stranded earlier (Actions blocked on 2026-12-09) ship only through a manual Release run, which also creates the first tags |
| Android promote (no rebuild) | `.github/scripts/tests/play-promote.test.sh` (fake Play API: tracks GET/PUT, edit commit, staged `userFraction` 5% = 0.05, input validation) | Release → android → promote | 2026-12-09 (unit) | never run against the real Play API: do a promote to `alpha` first |
| iOS release (TestFlight, App Store submit) | `ios-prepare.test.sh` (version `1.<build>`, both Info.plists read it from the build settings, Secrets.xcconfig, xcodegen, hostile values refused, no Xcode Cloud hook), `appstore.test.mjs` (fake App Store Connect: JWT, next build across pages, processing wait, TestFlight group automatic or added, submit request order, busy review, first-submission refusal hint), `ios-profile.test.mjs` (expired, development, wrong team or bundle ID, missing App Group or keychain group), `release-preflight.test.sh` (missing secrets skip a push, fail a manual run) | Release → `ios` = `testflight`, then `submit` ([`IOS-RELEASE.md`](IOS-RELEASE.md)) | 2026-12-10 (unit; unsigned local archive with XcodeGen 2.46.0 and version 1.3 (3): app and keyboard both 1.3 (3), after patching the compile error below in a scratch copy) | never signed, uploaded or run on the `xcode-27` runner; the app does not compile on `develop` (`PlansView.swift` uses `BillingLine.introEach`, which YiglyCore lacks), so the first TestFlight run fails until that is fixed; setup (STORE-RELEASE-SETUP §A–B) not done yet |
| Mac release (signed, notarized DMG) | `release-assets.test.sh` (fake `gh`: draft vs published, Latest only for a Mac publish, re-run uploads again, a tag on another commit refused, SHA-256 in the notes), `release-preflight.test.sh`, `workflows.test.sh` | Release → `mac` = `draft`, then `publish` ([`Desktop/README.md`](../../Desktop/README.md#releases)) | 2026-12-10 (unit; universal app and DMG built locally, unsigned, version from `--config`) | never signed or notarized in CI yet; Desktop on `develop` does not build with its current Tauri packages (crate 2.12 vs `@tauri-apps/api` 2.13), so the first Mac run fails until they match; the macOS text adapter is a stub; a change to the shared rules code Desktop bundles (`shared/basic-check`, the backend Tibetan engine) does not mark `desktop`, so it starts no Mac release (run `mac` = `draft` by hand); setup (STORE-RELEASE-SETUP §A, §C) not done yet |

### 2.9 Shared fixtures: the contract between apps

A case that passes on one app and fails on another is a bug in that app, never a fixture to edit on
one side. Change a fixture only together with every consumer.

| Folder | Contents | Consumers (tests) | Gate area |
|---|---|---|---|
| `shared/keyboard-fixtures/` | EWTS vectors (210), Wylie extras, Tibetan script, typing engine, prediction model + parity, English (LatinIME), long-press alternates, layout | Android `T/keyboard/*FixtureTest` · iOS `SharedFixtureTests`, `WylieConverterTests`, `TibetanPredictionTests` | android + ios |
| `shared/rule-fixtures/` | `tibetan-quick-check.json` (156 cases, generated by `tools/rules-bundle`), `script-split.json`, `dictionary.json`, `english-rules.json` (iOS only, hand-written) | Android `TibetanRulesTest`, `DictionaryBundleTest` · iOS `TibetanRulesTests`, `PersonalDictionaryFixtureTests`, `EnglishRulesTests` · Desktop `rs/dictionary.rs` · Extension `u/shared/*` · backend `u/dictionary` | extension + web + android (**not ios, not desktop**) |
| `shared/rules-bundle/` | `yigly-rules.min.js` built by `tools/rules-bundle/build.mjs` from `shared/basic-check` | Android assets + tests · iOS app resource, `JSCRulesEngineTests` (Mac) | android (`build.mjs --check`) + ios |
| `shared/basic-check/` | instant-check TypeScript (re-exports `backend/src/utils/basic-check/`), Tibetan engine wrapper, Harper lints, Himalayan words | Web, Extension, Desktop (frontend), Android via the bundle | extension + web + android (**not desktop**) |
| `shared/review-fixtures/` | offsets, safety filters, follow-edits, windows | Extension `u/core/review-fixtures` · Desktop `rs/session.rs` (windows) · Android `ReviewFixturesTest` · iOS `ReviewFixtureTests` | extension only (**android, ios, desktop not run**) |
| `shared/selection-fixtures/` | `snap.json`, `filter.json` (server is the reference) | backend, Desktop `rs/selection.rs`/`popup.rs`, Extension `u/core/selection-fixtures` | android + ios (catch-all; **not backend/desktop/extension**) |
| `shared/languages/` | 95 translation languages + suggested | Web `lib/languages.test.ts`, Extension `u/core/languages.test.ts`, Desktop `D/lib/languages.test.ts` | android + ios (catch-all) |
| `shared/analytics-contract/` | staff analytics API types | Analytics | analytics |

The "Gate area" column is what `cmd_areas` in `pr-gate.sh` triggers today. Where it is narrower than
the consumers list, **run the other consumers' tests by hand** when you change the fixture (and see §5).
---

## 3. Live-test recipes

Automated tests prove logic. A feature is "verified" only after a live run of the changed flow in the
real app (or the closest local stand-in below), with the result written in the PR's **Testing**
section and the row's "last verified" updated here. None of these recipes touch production unless the
step says so (post-deploy checks only).

### 3.1 Local backend (the base for most live tests)

```bash
cd backend
cp .env.example .env          # never commit .env; fill only what the test needs
# NODE_ENV=development enables /dev/token and /docs (both 404 in production)
npm ci && npm run dev         # http://127.0.0.1:3000
```

- **Sign-in without Firebase:** `POST http://127.0.0.1:3000/dev/token` (development only) returns a dev
  JWT. Dev-token users fail `/v1/auth/refresh` ("User no longer exists"), so dev sign-in is lost when a
  client restarts: sign in again.
- **Firestore without the real project:** the Firestore emulator (`firebase/`, Java 21+; Android
  Studio's bundled `jbr` works) with `FIRESTORE_EMULATOR_HOST` set for the backend. Rules test:
  `cd firebase && npm ci && npm test` (project id `demo-yigly-rules`, cannot reach a real project).
- **Redis** (shared cache, shared rate limits): `docker run -d -p 6390:6379 redis:7` and
  `REDIS_URL=redis://127.0.0.1:6390`. The shared AI cache serves an answer only after 3 distinct users
  confirmed it (`CONFIRMATIONS_NEEDED`): use three dev users to test cache hits.
- **AI without paying or calling a provider:** a fake AI server plus a Node preload that redirects the
  provider host (the grammar task is wired to Gemini: `generativelanguage.googleapis.com`), as used for
  the personal-dictionary e2e (#301–#303). Real models only through the eval scripts (§3.8).
- Clients point at it: website `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:3000`; Android debug builds
  use `http://10.0.2.2:3000/v1/` by default (real phone: `adb reverse tcp:3000 tcp:3000`); Desktop
  `Desktop/.env` `YIGLY_API_BASE_URL=http://127.0.0.1:3000` + `YIGLY_DEV_SIGNIN=1`; Extension
  `YIGLY_ALLOW_LOCAL=1 YIGLY_API_BASE_URL=http://127.0.0.1:3000 npm run dev`.

### 3.2 Website (Web/landing)

```bash
cd Web/landing && npm ci
npm test                      # vitest: run it yourself, the gate does not (§5)
npm run dev                   # http://localhost:3000 (pick another port if the backend uses 3000: npx next dev -p 3001)
```

- Needs `NEXT_PUBLIC_FIREBASE_*` in `.env.local` (public values; GitHub repository variables, read
  with `gh variable list`). Never commit `.env.local`.
- **Instant check harness** (real Harper + Tibetan engine, mocked API, no Firebase):
  `node scripts/copy-harper.mjs`, `node e2e/selection-assist/mock-api.mjs` (127.0.0.1:4010), then
  `npx vite --config e2e/instant-check/vite.config.mts` → `http://localhost:5179/`.
- **Selection assist harness:** same mock API, `npx vite --config e2e/selection-assist/vite.config.mts`
  → `http://localhost:5178/?plan=premium` | `?plan=free` | `?plan=premium&token=free`. Steps:
  `Web/landing/e2e/selection-assist/README.md`.
- **Tibetan UI:** switch the language in the header; the locale is stored in localStorage
  `yigly.locale` (no `?lang=` parameter exists). Check the changed screen in both languages, light and
  dark.
- **Preview of a branch on Netlify:** GitHub Actions → Release → Run workflow, choose the branch, tick
  `web`, leave `prod` unticked (draft URL). Uses Actions minutes.

### 3.3 Android (app, floating pill, keyboard)

```bash
cd Android/YiglyChecker
./gradlew :app:testDebugUnitTest                         # all unit tests
./gradlew :app:testDebugUnitTest --tests "com.kharagedition.yiglychecker.keyboard.*"   # keyboard + shared fixtures
./gradlew :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

- Emulator: AVD `Medium_Phone_API_37.0` (1080×2400). Debug builds call `10.0.2.2:3000` (your local
  backend), never production.
- **Keyboard (IME):**
  `adb shell ime enable com.kharagedition.yiglychecker/.keyboard.ime.YiglyInputMethodService`,
  `adb shell ime set com.kharagedition.yiglychecker/.keyboard.ime.YiglyInputMethodService`,
  `adb shell am start -n com.kharagedition.yiglychecker/.DemoFieldActivity` (debug-only plain field).
  The emulator reports a hardware keyboard, so the IME overrides `onEvaluateInputViewShown`.
- **Floating pill:** enable the accessibility service in the emulator's Settings, open any app's text
  field, type, wait 5 s (auto-check) or tap the pill.
- **Tibetan UI:** Profile → app language → བོད་ཡིག; the keyboard view and floating pill must rebuild,
  toasts must be Tibetan.
- The emulator may hold a signed-in session of the owner's account: don't attach those screenshots to
  PRs.
- Release builds (`assembleRelease`/bundle) need the keystore; not part of a normal test.

### 3.4 iOS (YiglyCore on Windows/Linux; app + keyboard on a Mac only)

```bash
# from the repo root, Docker running (Git Bash: keep MSYS_NO_PATHCONV=1 on this one command)
MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD:/src" -w /src/iOS/Packages/YiglyCore swift:6.0 swift test
```

- Mount the whole repo: the tests read `shared/` and `iOS/App`, `iOS/Shared` by path.
- Everything under `iOS/App`, `iOS/Keyboard`, `iOS/Shared` (UIKit/SwiftUI) is **not compiled** by CI
  or on Windows. A Mac build (xcodegen, Xcode) is owed before merging changes there and is the only
  live test: install on a device, enable the keyboard (Settings → General → Keyboard → Keyboards →
  Add → Yigly → Allow Full Access), test in Notes/Messages. Device checklist: `iOS/README.md`
  ("Check on a real device").
- `JSCRulesEngine` tests (`#if canImport(JavaScriptCore)`) run only on macOS. On Linux the same bundle
  can be checked by hand in WebKitGTK's `jsc` (Ubuntu 24.04 `libjavascriptcoregtk-bin`,
  `JSC_useJIT=false` ≈ iOS): 159/159 identical on 2026-11-27.

### 3.5 Desktop (Windows)

```bash
cd Desktop && npm ci
npm test                                   # vitest (frontend)
(cd src-tauri && cargo test)               # Rust
npm run tauri dev                          # the real app, hot reload, reads Desktop/.env (debug only)
npx tauri build --ci                       # installer: src-tauri/target/release/bundle/nsis/Yigly_<ver>_x64-setup.exe
```

- **Real app, local backend:** `Desktop/.env` with `YIGLY_API_BASE_URL=http://127.0.0.1:3000` and
  `YIGLY_DEV_SIGNIN=1` → "Dev sign-in" button (uses `/dev/token`). Logs: run with `RUST_LOG=debug` and
  redirect stderr.
- **Apps to try** (the 2026-11-04 matrix in `Desktop/README.md`): Notepad (also Tibetan, a 7,000-char
  file is checked around the caret), Word (AutoCorrect curly apostrophe), Chrome textarea/
  contenteditable, Edge input (password field: no pill, never read), the Claude desktop app, Slack
  (Accept not yet tested in a real workspace). Rich-editor repro: a local Quill 1.3.7 page.
- **Card harness (layout only, not committed):** a scratch `Desktop/mock-card.html` that defines
  `window.__TAURI_INTERNALS__` (`metadata.currentWindow.label = "card"`, `invoke`,
  `transformCallback`) and `window.__TAURI_EVENT_PLUGIN_INTERNALS__`, then loads `/src/main.tsx` from
  `npm run dev` (vite, port 1420). Never commit it. Good for static layout and CSS; **not** for
  resize/timing: the background browser pane skips `ResizeObserver` callbacks, which once looked like a
  real bug and was not.
- **Card width check (in the harness):** give `body` the window's 380 px (`position: relative`), then toggle
  `.panel`'s `fits` class: the `.panel-body` content width (`clientWidth` less padding) must not change,
  also while it is measured (`flex: none; height: auto`). If it changes, a wrapping row can make the
  card flicker for ever (2026-12-01).
- **Test hazards on this PC:** `SetForegroundWindow` can fail silently (use WScript.Shell
  `AppActivate(pid)` and check the foreground before typing); never coordinate-click into Electron apps
  (Slack can overlap the Claude window); Edge throwaway profiles auto-sign into the owner's Microsoft
  account; Windows 11 Notepad garbles fast SendInput (Yigly pastes there); UIA counts a Tibetan stack as
  one character.
- **Accept all by hand (after any write-back change):** in the Claude desktop app's chat box and a
  Chrome contenteditable, type three lines with two or three mistakes each, one line a bulleted
  list item, one with a bold word between two mistakes, plus a Tibetan line. Check, then Accept all:
  each line changes at once, no "partly changed" message, lines and bullets stay (bold between two
  fixes on a line is expected to be lost), your clipboard is as before and Win+V shows nothing new.
  Press Undo: the text is as typed. Repeat in Notepad and Word.
- Tray (Pause), Settings → Apps (per-app off switch), autostart and "Check while I type" are checked
  by hand only (§5).

### 3.6 Browser extension (Chrome/Edge)

```bash
cd Extension && npm ci
npm test                                   # vitest
npx playwright install chromium            # once
npm run e2e                                # builds .output-e2e/chrome-mv3, mock backend on 127.0.0.1:4321 (or a free port)
YIGLY_ALLOW_LOCAL=1 YIGLY_API_BASE_URL=http://127.0.0.1:3000 npm run dev   # dev build against the local backend
```

- e2e: headless bundled Chromium, fresh profile per run, extension loaded with `--load-extension`,
  backend mocked by `tests/e2e/serve.mjs` (fixed answers, fake `/extension-signin`, `/__log`,
  `/__reset?dict=`), open shadow root only in e2e builds (`YIGLY_E2E=1`). Port: `YIGLY_E2E_PORT`;
  `YIGLY_E2E_REUSE=1` reuses a server you started.
- **Dev profile by hand:** `npm run build` (or `npm run dev`), then `chrome://extensions` → Developer
  mode → Load unpacked → `.output/chrome-mv3`. Non-store builds have the fixed dev ID
  `focjkdfkblkchdadpkcbcldapobfnpho`, which the website's sign-in allow-list
  (`Web/landing/src/lib/extension-signin.ts`) must match (a unit test checks).
- **Real sites** (Gmail, Outlook web, Slack, WhatsApp Web, Facebook, LinkedIn, X) by hand before each
  store release, with the checklist in `docs/extension/BROWSER-EXTENSION-PLAN.md` §12–13. Not done yet
  (phase 8).
- Store build: `YIGLY_STORE_BUILD=1 npm run zip` (leaves the dev key out). Merging publishes nothing.

### 3.7 Analytics dashboard

```bash
cd Analytics && npm ci && npm test
VITE_DATA_SOURCE=sample npm run dev        # http://localhost:5180, made-up data, no backend, no sign-in
npm run build && npm run preview           # :5181 with the production CSP (stop it before npm ci)
```

`VITE_DATA_SOURCE=api` needs a backend with `/v1/admin/analytics/*` and a staff Firebase login; the
build refuses Netlify production with sample data or a localhost API.

### 3.8 Live AI quality (by hand, billed, never in CI)

When a prompt, model or chain changes, run the matching eval and paste the numbers into the PR:
`npm run eval` / `eval:humanize` / `eval:chain` (`RUN_LIVE_AI=1` + key) in `backend/`, and the
benchmark scripts in `benchmark/` (tone: `benchmark/scripts/tone-quality.mjs`; grammar prompts:
`benchmark/research/grammar-prompts/`). Results docs: `GRAMMAR-QUALITY.md`, `TONE-QUALITY.md`. Keys
come from your local `backend/.env`; never print them.

### 3.9 Deploy and post-deploy smoke checks

Normal path: merge the release PR into `main` → **Release** deploys what changed (backend Heroku, then
web Netlify, Android Play internal, iOS TestFlight, the extension as a Web Store draft and the Mac DMG
as a draft GitHub Release). Android reaches alpha, beta or production by Release → `android` →
`promote` (no rebuild); iOS reaches App Store review by `ios` = `submit` (no rebuild), the extension by
`extension` = `submit`, and the Mac release is published by `mac` = `publish`. When
Actions cannot run: [`LOCAL-DEPLOY.md`](LOCAL-DEPLOY.md) (`scripts/deploy-local/deploy-backend.ps1`,
then `deploy-web.ps1`; only commits on `origin/main`; the user signs in; never ask for tokens).
Script tests: `.github/scripts/tests/local-deploy.test.sh` (also runs the installer copy on a fake
file). After **every** backend deploy (CI or local):

1. `https://yiglychecker-api-db06ea020fe1.herokuapp.com/health` = 200 and a new release in
   `npx --yes heroku@latest releases -a yiglychecker-api -n 3`.
2. AI providers ([`AI-PROVIDER-MONITORING.md`](AI-PROVIDER-MONITORING.md#check-after-every-backend-deploy)):
   one **new** English and one **new** Tibetan check in the web app; New Relic shows `AiAnswer` rows from
   `openrouter` for `en` and `bo`, no `refused = true`; no `refused our account` in the Heroku logs.
   After a model/host/key/AI-library change, also run `backend/scripts/check-ai-models.js` on a
   one-off dyno (every model `OK`).
3. Web: the site returns 200 **and serves the new scripts** (not just HTTP 200: a failed deploy once
   printed "OK" against the old site); the installer URL `/downloads/Yigly-Setup-x64.exe` returns 200
   with the size and SHA-256 shown on the page.
4. Report the commit, the release/deploy id and the check results in the chat/PR.
---

## 4. Before starting a new feature

1. **Read the area's rows in §2** and the gaps. If your feature builds on a row with no live
   verification, verify it first (or say in the PR that you built on an unverified base).
2. **Run the existing suite for the area** on a clean `origin/main` branch, so you know what was
   green before you touched anything:
   - backend `cd backend && npm ci && npm test -- tests/unit`
   - web `cd Web/landing && npm ci && npm test && npm run lint`
   - Android `cd Android/YiglyChecker && ./gradlew :app:testDebugUnitTest`
   - iOS (Docker) `MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD:/src" -w /src/iOS/Packages/YiglyCore swift:6.0 swift test`
   - Desktop `cd Desktop && npm ci && npm test && (cd src-tauri && cargo test)`
   - Extension `cd Extension && npm ci && npm test && npm run e2e`
   - Analytics `cd Analytics && npm ci && npm test`

   A failure on clean main is a separate bug: note it, don't build on it, don't "fix" it inside your
   feature PR.
3. **Add the feature's row** (or extend the existing row) in §2 in the same PR: the test files, the
   live recipe and the gaps. A feature that spans apps gets a row in every app it touches.
4. **Write the tests with the code.** Logic → unit test; shared behaviour → a shared fixture case
   that every implementing app runs; route → 400/401/403 cases, not only success; UI strings →
   English + Tibetan entries (parity tests fail otherwise); bug → regression test that fails first.
5. **Run the live recipe** (§3) for the changed flow, in both UI languages when there is UI, and put
   the result (and screenshots without personal data) in the PR's **Testing** section.
6. **Update "last verified"** for the row (date + PR) and the gaps (remove what you closed, add what
   you found).
7. Run `bash .github/scripts/pr-gate.sh local` and `/pr-check`; open the PR into `develop`. For the
   release PR (`develop → main`), open it as a draft and mark it ready only when the local gate is
   green.

---

## 5. Top gaps (no or weak tests)

Ordered by risk. Each is a candidate for its own PR; none is fixed by this document.

1. **Website: no "tests changed with code" rule.** The gate and CI run the Vitest suite and the
   built-site link check since 2026-12-11, but `cmd_tests` has no web rule, so a web change without
   a test still passes. There is no browser e2e for the website.
2. **iOS app and keyboard are never compiled outside a Mac**, have no test target, and there is no
   iOS UI-language parity test on `main` (#337 waits for a Mac build). Every November iOS feature
   (instant rules, dictionary, Tibetan UI) is unit-tested in YiglyCore only; `JSCRulesEngineTests` and
   keyboard memory have never run.
3. **Personal dictionary never run in a real app** on any client (web, extension, desktop, Android,
   iOS): unit + extension e2e only.
4. **Shared-fixture gate gaps:** `shared/review-fixtures/` runs only the Extension (Android, iOS,
   Desktop also read it); `shared/selection-fixtures/` and `shared/languages/` trigger only
   Android/iOS (their real consumers are backend, Desktop, Extension, Web); `shared/basic-check/` and
   `shared/rule-fixtures/` don't trigger Desktop or iOS. Until `cmd_areas` is fixed, run the other
   consumers by hand.
5. **No client sends analytics from Desktop or the Extension**, and dashboard numbers were wrong in
   the 2026-11-27 audit; the BigQuery aggregate SQL has never run against BigQuery, and production has
   no Scheduler to run it.
6. **Android instrumented tests** (`DictionaryCardTest`, `KeyboardAssistantTabsTest`) never run in
   the gate or CI; the Android Tibetan-rules release build was never run on a phone; Android has no
   English instant rules.
7. **Desktop tray, autostart and `Pill.tsx` have no tests**; real-app runs are manual and Slack /
   Outlook / Teams Accept were never tested.
8. **Extension real sites never checked** (Gmail, Outlook web, Slack, WhatsApp Web, Facebook,
   LinkedIn, X); Google Docs is only asserted "unsupported".
9. **Firestore rules emulator test** (`firebase/`) is not in the gate; rules are deployed by hand.
10. **Known flaky test** still open: `Extension/tests/e2e/frames.spec.ts` "underlines follow the text"
    (§1.5). (`safety.records.test.ts` was fixed in #330.)
11. **Live AI quality** is measured by hand only (eval scripts, benchmarks); after a dependency bump,
    green CI says nothing about the providers: run the post-deploy check (§3.9).
12. **~800 drafted Tibetan UI strings** across apps need native review; the parity tests check that a
    Tibetan value exists, not that it is right.
