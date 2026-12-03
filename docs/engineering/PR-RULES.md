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

All of these run in `bash .github/scripts/pr-gate.sh local` (§8). On a pull request CI runs only
the backend row (and every row for Dependabot PRs).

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

`.github/pull_request_template.md` is filled in, not deleted. Required sections: **Why**,
**What changed**, **Risk & rollback**, **Testing**, **Security & privacy**, **AI-authored**.
The gate fails if a required section is empty or still contains the placeholder text.
Dependabot PRs are the one exception: the bot writes its own description, so only this
check is skipped for them. Every other check still runs.

## 6. Dependencies

- Lockfiles are committed and updated in the same PR as `package.json`/Gradle/Cargo changes.
- The gate fails if the PR **adds** a High/Critical `npm audit` advisory compared with `main`.
  Existing advisories are tracked separately and do not block unrelated PRs.
- New dependency → say in the PR what it is for, its licence, and why existing code can't do it.
- Dependabot (`.github/dependabot.yml`) opens monthly PRs for **minor and patch** updates only,
  grouped per area. Merge them once the PR Gate is green. Major upgrades (Express 5, Node 26,
  Gradle 9, ...) are not opened by the bot: they break APIs, so plan each one as its own PR
  with the migration, tests and a rollback note.

## 7. Environments: dev → staging → production

| Stage | What it is today | Entry rule |
|---|---|---|
| dev | local machine and PR branches | anything, but no production credentials on dev machines beyond what the task needs |
| staging | Netlify draft deploy (Deploy Web, untick *prod*), Play **internal** track, iOS TestFlight. **Backend has no staging yet** (see below) | PR Gate green; manual smoke test of the changed flow |
| production | `main` → Heroku, Netlify prod; Play/App Store promotion by hand | PR Gate green, approved, merged; promotion from internal/TestFlight to production only after the staging smoke test |

Gap to close: the backend deploys straight from `main` to production. Before risky backend changes
(auth, quota, data model, prompt/model chain), create a Heroku staging app (`yiglychecker-api-staging`)
and deploy the branch there by hand first.

## 8. Before you open a PR (humans and AIs)

**The app tests are the author's job, on the author's machine.** Since 2026-12-02 CI runs only
three things on a pull request: the scan (secrets, Semgrep), the Claude review and the backend
tests (the backend is tested in CI because every app stops when it breaks, and Deploy Backend tests
it again before Heroku). The web, Android, iOS, Desktop, extension and analytics checks in §4 run
on your PC:

```bash
bash .github/scripts/pr-gate.sh local
```

It runs every check for the areas your branch changes and, when they all pass on committed code,
prints one line such as `Local gate: PASS — 3f9c…e21 — areas: extension — 0 warning(s)`. Paste
that line under **Testing**. PR Rules fails a PR that changes app code without it, and warns when
the line names an older commit than the PR's head: run the script again after every push and
replace the line. If a check could not run on your machine (for example iOS without Docker), the
line says `NOT run: ios`; say why in the PR, and the reviewer decides. Pasting a line for a run
that did not pass is a false statement in a release document; treat it like faking a test.

Why: GitHub's free plan gives 2,000 Actions minutes a month and every job is billed as at least
one minute. Re-running every app's tests on every push used the month up in a week (November
2026), and then every check and deploy stopped. The deploys still build and test their own app
before releasing (Deploy Web builds the site, Deploy Android runs the unit tests, Deploy Backend
runs the tests and a boot test), so a broken build stops at the deploy, not in production.
Dependabot PRs, which no one runs locally, still get the app jobs in CI.

Claude: run the `/pr-check` skill, which runs that script, does the AI security review of your diff
with [`prompts/security-review.md`](prompts/security-review.md), and fills the PR template. Paste
its summary into the PR.

**Open the PR as a draft, mark it ready once.** GitHub Actions minutes are limited (the free plan
gives 2,000 a month, and every job is billed as at least one minute). On a draft PR the PR Gate
runs nothing. So:

1. `gh pr create --draft ...` while you are still pushing fixes.
2. Run the local gate (and `/pr-check`) on your PC until it passes.
3. `gh pr ready <number>`: the PR Gate runs once on GitHub. Push again only for real fixes.

Every push to a ready PR runs the gate again: the scan, the Claude review, PR Rules, the summary
job, and the backend tests when the backend changed. That is about 4 billed minutes even for a
one-line change. If a PR
needs several more fixes, turn it back into a draft (`gh pr ready --undo <number>`), push them, and
mark it ready once more. Dependabot PRs get no Claude review (the bot cannot read the Claude secret).

PR Rules still runs on drafts (it is cheap and checks the description), but only when something it
checks changes: new commits, the description or base branch, or the `gate-change` /
`no-tests-needed` label. A skipped run shows as "skipped" and does not replace the last real result.

## 9. Emergency hotfix

Production is down or leaking data. Then: smallest possible fix, PR still required, `PR Gate` may be
bypassed by a repo admin **only** with the `hotfix` label and a follow-up PR (tests + review) within
24 hours. Write what was bypassed in the PR.

## 10. When the gate is wrong

False positive? Do not disable the check. Explain in the PR why it is a false positive and ask a
maintainer to add a narrow exception (e.g. `.gitleaks.toml` allowlist entry for one test fixture,
a `# nosemgrep: rule-id` with a reason). Every exception carries a reason comment.
