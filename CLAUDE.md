@AGENTS.md

## Claude-specific

- Before `gh pr create` or pushing to an open PR, run the `/pr-check` skill. Paste its summary
  into the PR body under **Testing** and **Security & privacy**.
- For a whole-repo security audit use the `/security-audit` skill.
- Never merge a PR (`gh pr merge`) unless the user explicitly asks in chat for that specific PR, and
  never with `--admin` to bypass the gate.
