<!--
Fill in every section. Rules: docs/engineering/PR-RULES.md
Feature and fix PRs go into `develop` (no CI runs for them, so the reviewer is the check).
The `develop → main` release PR: this description is the release note. List the PRs released,
the risk and the rollback, and paste the "Local gate: PASS" and "Local review: PASS" lines from
a run on develop (PR Rules checks for both when the release changes code).
-->

## Why
<!-- The problem or goal. For a bug: symptom AND root cause. Link the issue/report. -->
TODO

## What changed
<!-- Bullet list of the changes, by area (backend / web / android / ios / desktop / ci). -->
TODO

## Risk & rollback
<!-- What could break, who is affected, and how to undo it (revert, Heroku rollback, Netlify publish older deploy, Play halt). -->
TODO

## Testing
<!-- Tests added/changed and what they prove. Manual checks (device, screenshot, preview URL).
     If no tests: label `no-tests-needed` and say why here.
     Code changed? CI does not run for a PR into develop: run `bash .github/scripts/pr-gate.sh local` and
     paste the "Local gate: PASS — <commit> ..." line it prints; re-run after each push.
     Then the independent review (PR-RULES §8; Claude: /pr-check): post its "## Independent review (AI)"
     comment on this PR and paste "Local review: PASS — <commit> — <n> finding(s) fixed, <m> open" here. -->
TODO

## Security & privacy
<!-- Result of the independent security review (docs/engineering/prompts/security-review.md): verdict and any findings + how they were handled.
     Does this change log, store, cache or send user text anywhere new? New dependencies and their licences? -->
TODO

## AI-authored
<!-- "no", or "yes — <model>, <chat/session name>". AI-authored PRs need a human approval. -->
TODO

## Checklist
- [ ] Ran `bash .github/scripts/pr-gate.sh local` on the latest commit, it passed, and its "Local gate: PASS" line is under Testing
- [ ] Reviewed by someone who did not write the code (fresh AI agents or a person): the "## Independent review" comment is on this PR and the "Local review: PASS" line is under Testing
- [ ] Tests added/updated (or `no-tests-needed` label with a reason above)
- [ ] No secrets, `.env`, keystores or service-account files in the diff
- [ ] No new GPL/AGPL/non-commercial dependencies
- [ ] One concern only; refactors are in a separate PR
