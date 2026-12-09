# Contributing

Every change goes through a pull request and must pass the **PR Gate** check before it can merge.
`main` deploys to production automatically, so merging is releasing.

1. Branch from `main`.
2. Make the change, with tests (bug fixes need a regression test).
3. Run the same checks CI runs: `bash .github/scripts/pr-gate.sh local`
4. Open the PR and fill in every section of the template.
5. If a check fails, its message and the job summary say what to fix and why.

The full rules (security, testing per app, bugs, dependencies, environments, hotfixes) are in
[`docs/engineering/PR-RULES.md`](docs/engineering/PR-RULES.md). AI agents: see [`AGENTS.md`](AGENTS.md).
