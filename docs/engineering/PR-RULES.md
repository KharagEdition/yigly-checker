# Yigly PR rules — the gate every change passes

These rules apply to **everyone**: humans, Claude, Codex, Cursor, Copilot, any agent. No change
reaches `main` (which deploys to production automatically) unless it passes this gate. If you are
blocked, the failing check tells you what is wrong, why it matters and how to fix it. Read that
message first; this document explains the rules behind it.

`main` deploys on push: backend → Heroku production, web → Netlify production, Android → Play
internal track. **Merging is releasing.** Treat every merge as a production deploy.

## 1. The ten non-negotiables

1. **No direct pushes to `main`.** Every change goes through a pull request from a branch.
2. **The `PR Gate` check must be green.** No admin override except the emergency rule in §9.
   Until the repository plan allows branch protection, the deploy workflows verify that the
   deployed commit came from a merged pull request whose `PR Gate` and `PR Rules` checks passed,
   and refuse to deploy otherwise. `KharagEdition` is a free-plan organisation, so branch
   protection needs GitHub Team. PRs that change CI or these rules need the `gate-change` label,
   added by a maintainer after reading those files line by line.
3. **No secrets in code or history.** Keys, tokens, passwords, service-account JSON, keystores and
   `.env` files never get committed. If one does, rotate it first, then clean history.
4. **No new High/Critical security findings.** Security review (automated + AI) must have no
   unresolved High/Critical finding. Medium needs a fix or a written reason in the PR.
5. **Tests prove the change.** New behaviour gets a test; a bug fix gets a regression test that
   fails before the fix and passes after (§4).
6. **Every PR says why.** The template sections are filled in: why, what, risk, how it was tested,
   how to roll back.
7. **No new High/Critical dependency vulnerabilities**, and new dependencies must have a
   permissive licence (MIT, Apache-2.0, BSD, ISC). Never GPL/AGPL or non-commercial licences —
   Yigly ships closed source.
8. **User text is sensitive.** Nothing that logs, stores, caches or sends user-typed text to a new
   place merges without saying so in the PR's *Privacy* section.
9. **One concern per PR.** Small and reviewable (aim < 400 changed lines excluding lockfiles,
   generated files and models). Refactors are separate from behaviour changes.
10. **AI-authored PRs say so** (`AI-authored: yes`, model and chat/session) and need a human
    approval before merge. The AI must have run the local check (§8) and pasted its result.

## 2. Security rules (what the gate looks for)

The deep-check prompt lives in [`prompts/security-review.md`](prompts/security-review.md). Every
PR is checked against it. The most common blockers in this codebase:

| Area | Rule |
|---|---|
| Auth | Every non-public route uses the auth middleware. Never trust a `uid`, plan, role or quota sent by the client. `/dev/*` routes must be unreachable when `NODE_ENV=production`. |
| Authorization | Any route with an `:id` checks that the record belongs to the caller (no IDOR). Admin routes check the admin secret/role server-side. |
| Input | Validate every request body/query with Zod. Limit text length before calling an LLM. |
| LLM | Treat user text as data, never as instructions; treat model output as untrusted (validate offsets/lengths before applying). Cap tokens per request. Never put secrets or other users' data in prompts. |
| Cache | Shared Redis cache keys must not let one user read another user's private result; never put raw text in keys or logs. |
| Data | Firestore: clients are denied direct access (see `docs/architecture/DATA-MODEL.md`); any change to rules or data model ships with the rules file and a test. Account deletion must delete user data. |
| Mobile | No secrets in the APK/IPA. Tokens in Keystore / Keychain. Skip password/secure fields in the accessibility service, keyboard and desktop reader. No user text in logs in release builds. |
| Web/Desktop | No `dangerouslySetInnerHTML` with model or user output. Tauri: minimal capabilities, CSP on, no broad `fs`/`shell` scope. |
| CI | No `pull_request_target` with checkout of PR code. Pin third-party actions to a SHA. Least `permissions:`. Secrets never echoed. |

## 3. Bugs

- A bug report becomes a PR that states: **symptom**, **root cause** (not just where it crashed),
  **fix**, and **why the fix is correct**.
- Include a **regression test** reproducing the bug. If a test is impossible (UI-only, device
  only), say why and attach evidence (screenshot, log, video) instead.
- Search for the same bug elsewhere: Android, iOS and Desktop share designs and the shared fixtures
  in `shared/keyboard-fixtures`. Fix or file every variant.
- Do not silence errors to make a bug disappear (empty `catch`, `!!`, `try?`, `as any`).

## 4. Testing rules per area

All of these run in `bash .github/scripts/pr-gate.sh local` (§8). CI runs them once, on the
`develop → main` pull request, for every area that PR changes except Desktop (a Windows runner
bills double, so Desktop is tested only in the local gate). A PR into `develop` runs nothing.

| Area | Must pass | New code needs |
|---|---|---|
| backend | `npm run typecheck`, `npm run lint`, `npm test -- tests/unit` | unit test for every new route/service/util; route tests for auth and validation failures (401/403/400), not just the happy path |
| Web/landing | `npm run lint`, `npm run build` | a test once a test runner is added; until then a screenshot or preview URL in the PR |
| Android | `./gradlew :app:testDebugUnitTest :app:assembleDebug` | JUnit/MockK test for logic; shared-fixture test for keyboard engines |
| iOS | `swift test` in `iOS/Packages/YiglyCore` | XCTest for YiglyCore logic; shared fixtures for keyboard parity; note Xcode-only code that CI cannot build |
| Desktop | `cargo test` + frontend tests in `Desktop/` | Rust test for `text_access` logic and session rules |
| Extension | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run e2e` in `Extension/` | Vitest unit test for logic in `src/`; a Playwright case (local fixture page, mocked backend) for editor behaviour; `shared/review-fixtures` cases for ported Desktop rules |
| Analytics | `npm run typecheck`, `npm run lint`, `npm test`, `VITE_DATA_SOURCE=sample npm run build` in `Analytics/` | Vitest test for logic in `src/lib` (data shaping, maths, auth handling); a Testing Library case for screen behaviour. `shared/analytics-contract` runs this area only |
| shared fixtures | both Android and iOS fixture tests | a change to `shared/keyboard-fixtures` must keep **both** platforms green; `shared/review-fixtures` runs the Extension tests only |

Rules:
- Tests are deterministic: no real network, no real LLM, no production services. Live/eval suites
  (`npm run eval`, `benchmark`) are run by hand and their numbers pasted into the PR when model or
  prompt behaviour changes.
- Never delete, skip or weaken an existing test to make a PR pass without saying why in the PR.
- If you change source in an area without touching any test, the gate fails unless the PR has the
  `no-tests-needed` label **and** a one-line reason in the *Testing* section.

## 5. PR description (template)

`.github/pull_request_template.md` is filled in, not deleted: **Why**, **What changed**,
**Risk & rollback**, **Testing**, **Security & privacy**, **AI-authored**. On a PR into `develop`
nothing in CI reads it, so the reviewer (a human, or an AI plus a human approval) is the check.

The `develop → main` PR is the **release note**. Its description lists the PRs being released
(`git log --merges origin/main..origin/develop`), the risk and how to roll back. A release that
changes `Desktop/` also carries the `Local gate: PASS — <commit>` line, because CI does not test
Desktop. PR Rules fails it when the description is empty or that line is missing for a Desktop
change, and warns when the line names an older commit than the PR's head.
Dependabot writes its own description, so the empty check is skipped for it.

## 6. Dependencies

- Lockfiles are committed and updated in the same PR as `package.json`/Gradle/Cargo changes.
- The gate fails if the PR **adds** a High/Critical `npm audit` advisory compared with `main`.
  Existing advisories are tracked separately and do not block unrelated PRs.
- New dependency → say in the PR what it is for, its licence, and why existing code can't do it.
- Dependabot (`.github/dependabot.yml`) opens monthly PRs into `develop` for **minor and patch**
  updates only, grouped per area. They run no CI (develop runs none); they are tested with
  everything else on the next release PR, so merge them into `develop` once the local gate is green
  on them. GitHub's own security-update PRs ignore `target-branch` and open against `main`: the PR
  Gate fails them on the source-branch check, so retarget one with `gh pr edit <n> --base develop`.
  Major upgrades (Express 5, Node 26,
  Gradle 9, ...) are not opened by the bot: they break APIs, so plan each one as its own PR
  with the migration, tests and a rollback note.

## 7. Environments: dev → staging → production

| Stage | What it is today | Entry rule |
|---|---|---|
| dev | local machine and PR branches | anything, but no production credentials on dev machines beyond what the task needs |
| staging | Netlify draft deploy (Actions → Release → *web*, leave *prod* unticked), Play **internal** track (every Android release), iOS **TestFlight** (every iOS release), the extension as a Chrome Web Store **draft**, the Mac DMG in a **draft** GitHub Release. **Backend has no staging yet** (see below) | PR Gate green on the release PR; manual smoke test of the changed flow |
| production | `main` → Heroku and Netlify prod, automatically; Play alpha/beta/production by Release → *android* → *promote* (no rebuild); App Store review by Release → *ios* → *submit* (no rebuild); Web Store review by Release → *extension* → *submit*; the Mac release by Release → *mac* → *publish* | release PR green, approved, merged; promotion from internal/TestFlight/draft to production only after the staging smoke test |

A push to `main` never sends anything to a store's review queue or to the public beyond the website and
the backend: store review and publishing are always a manual Release run. One-time store setup:
[`STORE-RELEASE-SETUP.md`](STORE-RELEASE-SETUP.md).

Gap to close: the backend deploys straight from `main` to production. Before risky backend changes
(auth, quota, data model, prompt/model chain), create a Heroku staging app (`yiglychecker-api-staging`)
and deploy the branch there by hand first.

## 8. Branches, releases and before you open a PR (humans and AIs)

**Why this shape.** GitHub's free plan gives 2,000 Actions minutes a month and every job is billed
as at least one minute. Running the gate on every push of every PR used the month up in a week
(November 2026), and then every check and deploy stopped. So CI runs once per release, not once per
change:

| Branch / event | What it is | What runs in CI |
|---|---|---|
| feature or fix branch → `develop` | one concern per PR, **squash**-merged | nothing |
| Dependabot → `develop` | monthly minor/patch bumps | nothing |
| `develop` → `main` | the **release PR**, merged with a **merge commit** (keeps each change visible) | PR Gate + PR Rules, once (draft: nothing) |
| `hotfix/<name>` → `main` | emergency only (§9) | PR Gate + PR Rules |
| any other branch → `main` | not allowed | the PR Gate fails the source-branch check, and the deploy guard refuses to deploy the merge |
| push to `main` | the release | **Release**: ships each area that changed since its last release |

GitHub cannot enforce any of this on a private free-plan repository (no branch protection or
rulesets), so the PR Gate's source-branch check and the deploy guard (`deploy-guard.sh`) are the
enforcement. A direct push to `main` does not deploy.

**1. Test on your machine before you open a PR into `develop`.** CI will not run for it.

```bash
bash .github/scripts/pr-gate.sh local
```

It compares your branch with `origin/develop` (`origin/main` when your branch is `develop` or
`hotfix/*`), runs every check for the areas you changed and, when they all pass on committed code,
prints one line such as `Local gate: PASS — 3f9c…e21 — areas: extension — 0 warning(s)`. Paste that
line under **Testing**. If a check could not run on your machine (for example iOS without Docker),
the line says `NOT run: ios`; say why in the PR, and the reviewer decides. Pasting a line for a run
that did not pass is a false statement in a release document; treat it like faking a test.

Claude: run the `/pr-check` skill, which runs that script, does the AI security review of your diff
with [`prompts/security-review.md`](prompts/security-review.md), and fills the PR template. Paste
its summary into the PR.

**2. Release: open `develop → main` as a draft, mark it ready once.**

1. Only when the release changes `Desktop/`: on `develop`, run `bash .github/scripts/pr-gate.sh local`
   until it passes (it compares with `origin/main`) and paste its line into the description. CI
   tests every other area, so there is nothing else to install or run for a release.
2. `gh pr create --draft --base main --head develop`, with the release note in the description (§5).
   A change under `.github/`, `.gitleaks.toml`, `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md` or
   `docs/engineering/` needs the `gate-change` label.
3. `gh pr ready <number>`: the PR Gate and PR Rules run once. About a dozen billed minutes covers a
   release that touches several areas; a docs-only release is about four. If it needs fixes, push
   them to `develop` (the PR updates and the gate runs again); for several fixes in a row turn it
   back into a draft (`gh pr ready --undo <number>`), push, and mark it ready once more.
4. A human reviews and merges with a **merge commit** (never squash: the next release would then
   show every change twice).
5. The push to `main` starts **Release** (`.github/README.md`): backend, then web and Android, each
   only if it changed since its last release. Watch Actions → Release.

Dependabot PRs get no Claude review (the bot cannot read the Claude secret). PR Rules still runs on
drafts' description edits and labels only when something it checks changes; a skipped run shows as
"skipped" and does not replace the last real result.

**Release in a hurry or by hand.** Actions → Release → Run workflow ticks the areas to ship, even if
nothing changed (`.github/README.md`, "Manual release").

## 9. Emergency hotfix

Production is down or leaking data. Branch `hotfix/<name>` from `main`, make the smallest possible
fix, open the PR **into `main`** and add the `hotfix` label. The label lets the deploy guard accept
a merge whose PR Gate or PR Rules did not finish green, and it only counts on a `hotfix/*` branch
(on any other branch it is ignored with a warning). The PR still needs a human approval. Within 24
hours: merge `main` back into `develop`, and add the tests and review the hotfix skipped (a follow-up
PR into `develop`). Write what was bypassed in the PR.

## 10. When the gate is wrong

False positive? Do not disable the check. Explain in the PR why it is a false positive and ask a
maintainer to add a narrow exception (e.g. `.gitleaks.toml` allowlist entry for one test fixture,
a `# nosemgrep: rule-id` with a reason). Every exception carries a reason comment.
