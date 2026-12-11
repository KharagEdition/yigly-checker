---
name: pr-check
description: Run the Yigly PR Gate locally before opening or updating a pull request — tests, secret scan, Semgrep, dependency audit, "tests changed with code", then an INDEPENDENT review of the diff (bugs, design, flow, tests, security) by fresh subagents that did not write the code, recorded as a PR comment and a "Local review" line, and a filled-in PR description. Use before every `gh pr create` or push to an open PR, or when the user asks "is this ready for a PR", "check my branch", "pre-PR check", "review this PR".
---

# PR check (run before every PR)

The rules are in `docs/engineering/PR-RULES.md`; this skill applies them to the current branch.
CI runs nothing for a PR into `develop`, so this run is the test run **and** the review. You are
helping the author, who may be a human or another AI, so every problem you report must say **what
is wrong, why it matters and exactly how to fix it**.

## Steps

1. **Scope.** The base is `origin/develop` for a feature or fix branch, and `origin/main` on
   `develop` itself or a `hotfix/*` branch (the release PR; the gate script picks the same one).
   `git fetch origin main develop`, then `git diff --stat <base>...HEAD` and
   `git log --oneline <base>..HEAD`. If there are uncommitted changes, say so; ask whether to
   commit them before continuing only if they look unrelated to the branch.
2. **Mechanical gate.** Run `bash .github/scripts/pr-gate.sh local` (Git Bash on Windows). It runs
   the secret scan, Semgrep, "tests changed with code", and per-area typecheck/lint/tests/build/
   audit for the areas the branch touches. Fix failures that are clearly within the branch's scope
   (a missing test, a lint error); for anything bigger, report it. Commit first, and keep the
   `Local gate: PASS — <commit> …` line it prints for the PR's **Testing** section. Run it again
   after every new commit. Never set `GATE_SKIP_SEMGREP` yourself; that is the user's call.
3. **Independent review.** You may have written this code, so you do not review it: reviewers that
   start with no memory of writing it do.
   - Start **fresh subagents** (Agent tool, a general-purpose agent, **never a fork**: a fork
     inherits your context and is not independent). At least two, in one message so they run
     together: one follows `docs/engineering/prompts/code-review.md`, one follows
     `docs/engineering/prompts/security-review.md`. For a large diff, one pair per area.
   - Give each only: the repository path, the base and head commits (`git diff <base>...<head>`),
     the prompt file to follow, and "report in the prompt's output format; do not edit files".
     **Do not give them your summary of the change, your reasoning or what you think is fine**: a
     reviewer handed the author's view returns it confirmed. They may read the PR description as
     a claim to check.
   - **Verify adversarially.** For every Critical, High or Medium finding, start another fresh
     subagent with only the finding and the code, told to try to disprove it (is there a guard
     elsewhere, can the state be reached, does the scenario really fail?). Keep what survives;
     list what was disproved, with the reason, as dismissed.
   - **Fix** every confirmed Critical and High, and Medium unless there is a written reason. Add
     the test each fix needs, commit, run the gate again (step 2), and have a fresh subagent
     review the fix commits (`git diff <reviewed commit>..HEAD`). Repeat until a review of the
     head commit confirms no Critical or High.
   - If you cannot start subagents, say so and stop at "review: NOT DONE". Do not review your own
     code and call it independent.
4. **Rules check.** One concern per PR? Refactors mixed with behaviour? New dependencies with
   licences? User text logged/stored/sent somewhere new? Changes to `.github/`, `AGENTS.md`,
   `CLAUDE.md` or `docs/engineering/` (they need a human line-by-line review — say so)?
5. **Record the review** (only when the user asked you to open or update the PR; otherwise put
   both texts in your output for them to post).
   - Post one PR comment (`gh pr comment <n> --body-file <file>`) in exactly this shape:

     ```
     ## Independent review (AI)
     Commit: <full head sha> · Base: <base branch> · Verdict: PASS | CHANGES NEEDED
     Reviewers: <n> fresh agents (<model>) that did not write this code — code-review.md, security-review.md; serious findings re-checked by <m> verifier agents
     Author of the code: <model or person>

     | ID | Severity | Where | Finding | Verified | Status |
     |---|---|---|---|---|---|
     | BUG-1 | High | path:line | one line | confirmed | fixed in <sha> |
     | SEC-1 | Medium | path:line | one line | confirmed | open — <reason> |
     | FLOW-1 | Medium | path:line | one line | disproved — <reason> | dismissed |

     Checked: <flows walked, files read beyond the diff>
     Not checked: <what the reviewers could not judge, e.g. on-device behaviour>
     ```

     Never put a secret's value or exploit detail for an unfixed security finding in the comment.
     `Commit:` must be the commit the reviewers read, on the line right under the heading
     (`merge-check` looks for the head commit there, not in the table). Verdict PASS = no confirmed
     Critical or High open (the prompts' `OK`, `OK WITH NOTES`, or `FIX BEFORE MERGE` whose Mediums
     are fixed or explained); CHANGES NEEDED = anything else (`BLOCK`), and `merge-check` refuses it.
   - Put this line in the PR description under **Testing**, next to the gate line, only when the
     verdict is PASS for the head commit:
     `Local review: PASS — <full head sha> — <n> finding(s) fixed, <m> open`
     `<n>` = confirmed findings fixed, `<m>` = confirmed findings left open (each explained under
     **Security & privacy** or **Testing**). Writing this line without the review is a false
     statement in a release document; treat it like faking a test.
   - A new commit makes both stale: review the new commits and post again.
6. **PR description.** Draft the body from `.github/pull_request_template.md` with every section
   filled: Why (root cause for bugs), What changed, Risk & rollback, Testing (the gate line, the
   review line), Security & privacy (the security verdict and how each finding was handled),
   AI-authored (`yes — <model>, <session>` when you wrote the code).
7. **Before anyone merges.** `bash .github/scripts/pr-gate.sh merge-check <PR number>` must pass:
   it checks both lines name the PR's head commit and that the review comment exists. You never
   merge; a human does.

## Output

```
## PR check — <branch>
Gate: PASS | FAIL (<n> failures)
Independent review: PASS | CHANGES NEEDED | NOT DONE — <n> reviewers, <n> confirmed findings (C/H/M/L), <n> fixed, <n> open, <n> dismissed
Ready for PR: YES | NO — <what must happen first>

<each failure / finding in the what / why / how-to-fix format>

<the review comment and the two lines>

<the drafted PR body>
```

Do not open the PR or push unless the user asked for it. A feature or fix PR goes into `develop`
(`gh pr create --base develop`); CI runs nothing for it. Only the release PR `develop → main` runs the
PR Gate: before opening it, run this whole check on `develop` (the gate compares with `origin/main`,
so everything queued is tested and reviewed together), open it as a draft
(`gh pr create --draft --base main --head develop`) with both lines in the release note, and run
`gh pr ready <n>` only once this check passes, because every gate run costs GitHub Actions minutes
(PR-RULES §8). Never use `--no-verify`, never skip or weaken a test or check to get a PASS, and
never merge.
