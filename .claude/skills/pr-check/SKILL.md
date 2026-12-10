---
name: pr-check
description: Run the Yigly PR Gate locally before opening or updating a pull request — tests, secret scan, dependency audit, "tests changed with code", a deep security review of the diff, and a filled-in PR description. Use before every `gh pr create` or push to an open PR, or when the user asks "is this ready for a PR", "check my branch", "pre-PR check".
---

# PR check (run before every PR)

The rules are in `docs/engineering/PR-RULES.md`; this skill applies them to the current branch so
CI's PR Gate passes the first time. You are helping the author, who may be a human or another AI,
so every problem you report must say **what is wrong, why it matters and exactly how to fix it**.

## Steps

1. **Scope.** The base is `origin/develop` for a feature or fix branch, and `origin/main` on
   `develop` itself or a `hotfix/*` branch (the release PR; the gate script picks the same one).
   `git fetch origin main develop`, then `git diff --stat <base>...HEAD` and
   `git log --oneline <base>..HEAD`. If there are uncommitted changes, say so; ask whether to
   commit them before continuing only if they look unrelated to the branch.
2. **Mechanical gate.** Run `bash .github/scripts/pr-gate.sh local` (Git Bash on Windows). It runs
   the secret scan, "tests changed with code", and per-area typecheck/lint/tests/build/audit for the
   areas the branch touches. Fix failures that are clearly within the branch's scope (a missing
   test, a lint error); for anything bigger, report it. CI runs nothing for a PR into `develop`, and
   on the release PR it skips Desktop, so this run is the test run: commit first,
   and keep the `Local gate: PASS — <commit> …` line it prints for the PR's **Testing** section
   (the release PR needs it only when `Desktop/` changed). Run it again after every new commit.
3. **Security review.** Read `docs/engineering/prompts/security-review.md` and follow it on
   `git diff <base>...HEAD`, reading the surrounding code for every changed entry point. For a
   large diff, review one area per subagent and give each the prompt file. Then, for each Critical
   or High candidate, have a fresh subagent try to disprove it before you report it.
4. **Bug review.** On the same diff, look for correctness bugs the tests would not catch: wrong
   offsets, null/empty handling, race conditions, error paths that skip a step, platform
   differences (Android vs iOS vs Desktop for shared logic). Report each with a failing scenario.
5. **Rules check.** One concern per PR? Refactors mixed with behaviour? New dependencies with
   licences? User text logged/stored/sent somewhere new? Changes to `.github/`, `AGENTS.md`,
   `CLAUDE.md` or `docs/engineering/` (they need a human line-by-line review — say so)?
6. **PR description.** Draft the body from `.github/pull_request_template.md` with every section
   filled: Why (root cause for bugs), What changed, Risk & rollback, Testing (paste the gate
   result), Security & privacy (paste the security verdict and how each finding was handled),
   AI-authored (`yes — <model>, <session>` when you wrote the code).

## Output

```
## PR check — <branch>
Gate: PASS | FAIL (<n> failures)
Security: <verdict from the prompt> (<n> findings: C/H/M/L)
Bugs: <n> found
Ready for PR: YES | NO — <what must happen first>

<each failure / finding in the what / why / how-to-fix format>

<the drafted PR body>
```

Do not open the PR or push unless the user asked for it. A feature or fix PR goes into `develop`
(`gh pr create --base develop`); CI runs nothing for it. Only the release PR `develop → main` runs the
PR Gate: open that one as a draft (`gh pr create --draft --base main --head develop`) and run
`gh pr ready <n>` only once this check passes on `develop`, because every gate run costs GitHub
Actions minutes (PR-RULES §8). Never use `--no-verify`, never skip or weaken a test or check to get a
PASS, and never merge.
