# Rules for AI agents and humans working in this repo

Read this before changing anything. Full rules: [`docs/engineering/PR-RULES.md`](docs/engineering/PR-RULES.md).

**`main` deploys to production on every push** (backend → Heroku, web → Netlify, Android → Play
internal, iOS → TestFlight, extension → Chrome Web Store draft, Mac → draft GitHub Release). Merging
into `main` is releasing. Store review and publishing happen only in a manual Release run. Work lands on `develop`
first, and only the `develop → main` pull request runs CI ([PR-RULES §8](docs/engineering/PR-RULES.md)).

## Must do

1. Work on a branch and open a pull request **into `develop`**. Never push to `main`, and never
   open a feature PR into `main`: CI refuses it. A human opens the release PR `develop → main`.
2. Before opening or updating a PR, run the local gate and fix what it reports:
   `bash .github/scripts/pr-gate.sh local`. CI runs nothing on a PR into `develop`, so this is the
   test run: paste the `Local gate: PASS — …` line it prints under **Testing**, and run it again
   after every push. The release PR (`develop → main`) runs the tests in CI: open it as a draft
   and mark it ready (`gh pr ready`) only when `develop` is ready to ship, because the PR Gate does
   not run on drafts and every run costs GitHub Actions minutes. Its release note needs the gate
   line and the review line (3) from a run on `develop` ([PR-RULES §8](docs/engineering/PR-RULES.md)).
3. Have the diff reviewed by someone who did **not** write it: fresh AI agents without your context
   (Claude: `/pr-check`) or a person, following
   [`prompts/code-review.md`](docs/engineering/prompts/code-review.md) (bugs, design, flow, tests) and
   [`prompts/security-review.md`](docs/engineering/prompts/security-review.md). Reviewing your own
   code in your own session does not count. Fix every Critical/High; fix Medium or explain why not.
   Post the result as a PR comment starting `## Independent review (AI)` and put
   `Local review: PASS — <commit> — <n> finding(s) fixed, <m> open` under **Testing**.
   `bash .github/scripts/pr-gate.sh merge-check <PR>` must pass before anyone merges the PR.
4. Add tests: new behaviour → test; bug fix → regression test that fails before the fix.
   Explain the root cause of a bug, not just the symptom.
5. Fill in every section of the PR template (Why, What changed, Risk & rollback, Testing,
   Security & privacy, AI-authored). AI agents set `AI-authored: yes` with model and session.
   The release PR's description is the release note: the merged PRs, the risk, the rollback, and
   the `Local gate: PASS` and `Local review: PASS` lines.
6. Keep PRs to one concern. Do not mix refactors with behaviour changes.
7. Test the way [`docs/engineering/TESTING-PLAYBOOK.md`](docs/engineering/TESTING-PLAYBOOK.md) says:
   run the area's suite before you start, and when you add or change a feature, update its row in
   the feature matrix (tests, live check, last verified, gaps) in the same PR.

## Never

- Commit secrets, `.env` files, keystores or service-account JSON. Print secrets in logs or chat.
- Call production services (Heroku API, Netlify site, Firebase project, Upstash Redis) from tests or
  reviews.
- Skip, delete or weaken a test or a CI check to make a PR pass.
- Add GPL/AGPL/non-commercial code or dependencies (Yigly ships closed source).
- Log, store or send user-typed text somewhere new without stating it in the PR's privacy section.
- Merge your own PR as an AI. A human approves AI-authored PRs.

## Deploying when CI cannot (billing block, urgent fix)

Only when the user asks. Use the scripts in `scripts/deploy-local/` and follow
[`docs/engineering/LOCAL-DEPLOY.md`](docs/engineering/LOCAL-DEPLOY.md): only commits already on
`origin/main`, backend first then web, the user signs in to Heroku and Netlify themselves. Do not ask
for tokens or site IDs in chat and do not put them in `.env` files. If you cannot see the Netlify
login, ask the user to run `deploy-web.ps1` rather than asking for a token. Report the commit, the
release and the live check.

## If the gate fails

The failing check prints what is wrong, why, and how to fix it, and the job summary lists every
failed rule. Fix it and push again. If you believe it is a false positive, explain why in the PR and
ask a maintainer for a narrow, commented exception. Never disable the check.

## Where things are

`backend/` API · `Web/landing/` website · `Android/YiglyChecker/` Android app + keyboard ·
`iOS/` iOS app + keyboard (`iOS/Packages/YiglyCore` testable on Linux) · `Desktop/` Tauri app ·
`Extension/` browser extension (merging uploads a Web Store draft; review only by a manual Release run) ·
`shared/keyboard-fixtures/` test vectors both mobile apps must pass · `.github/` CI/CD
(see `.github/README.md`).
