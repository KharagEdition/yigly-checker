<!--
Fill in every section. Rules: docs/engineering/PR-RULES.md
Feature and fix PRs go into `develop` (no CI runs for them, so the reviewer is the check).
The `develop → main` release PR: this description is the release note. List the PRs released,
the risk and the rollback. If it changes Desktop/, also paste the "Local gate: PASS" line
(CI does not test Desktop, so PR Rules checks for it).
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
     App code changed? CI does not run for a PR into develop: run `bash .github/scripts/pr-gate.sh local` and
     paste the "Local gate: PASS — <commit> ..." line it prints; re-run after each push.
     Release PR: only needed when Desktop/ changed. -->
TODO

## Security & privacy
<!-- Result of the security review (docs/engineering/prompts/security-review.md): verdict and any findings + how they were handled.
     Does this change log, store, cache or send user text anywhere new? New dependencies and their licences? -->
TODO

## AI-authored
<!-- "no", or "yes — <model>, <chat/session name>". AI-authored PRs need a human approval. -->
TODO

## Checklist
- [ ] Ran `bash .github/scripts/pr-gate.sh local` on the latest commit, it passed, and its "Local gate: PASS" line is under Testing
- [ ] Tests added/updated (or `no-tests-needed` label with a reason above)
- [ ] No secrets, `.env`, keystores or service-account files in the diff
- [ ] No new GPL/AGPL/non-commercial dependencies
- [ ] One concern only; refactors are in a separate PR
