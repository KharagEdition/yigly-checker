# Audit brief (all reviewers) — 2026-11-27, main 3fce69ba

Repo: Yigly grammar checker monorepo. backend/ (Node/TS on Heroku), Web/landing (Next.js, Netlify),
Extension/ (WXT), Desktop/ (Tauri, Windows), Android/, iOS/, Analytics/ (staff dashboard), shared/,
.github/. Read AGENTS.md first. Earlier audits (do not repeat what is fixed; say when an old finding is
still open): docs/security/2026-11-04/ (findings.json) and docs/audits/FULL-AUDIT-2026-11-17.md.
Read docs/audits/2026-11-27/raw/production-facts.md: read-only facts from production.

Why this audit: from 5 to 26 Nov every OpenRouter call failed (401) and a fallback (Gemini) answered
everything; nobody noticed (docs/engineering/AI-PROVIDER-MONITORING.md). The owner wants every bug of
that size found now: security, wrong behaviour, wasted money, lost quality, broken tracking.

Rules:
- READ ONLY. Work only in this worktree (the current directory). Do not edit code, commit, push, open PRs,
  install packages, run builds or the PR gate, or switch branches. Do not call any production or outside
  service (no Heroku, Netlify, Firebase, BigQuery, New Relic, no HTTP to the live API).
- Write ONE file: docs/audits/2026-11-27/raw/<your-area>.md. Nothing else.
- Only report what you verified by reading the code path end to end (entry point to effect). For each
  finding, try to disprove it once before you write it; mark it CONFIRMED or PLAUSIBLE (say what is unverified).
- Security findings: say what, why it matters and the fix. No step-by-step exploit and no exploit code.
- Never print secrets or user text.

Format per finding:
### <AREA>-<n> — <one-line title>
- Severity: Critical | High | Medium | Low (Critical = money/data/security loss happening now or trivially;
  High = likely and serious; Medium = real but limited; Low = minor)
- Status: CONFIRMED | PLAUSIBLE
- Where: file:line (all relevant places)
- What happens: concrete scenario (inputs/state -> wrong result)
- Impact: who is hurt, cost/quality/privacy
- Fix: exact change, in which file, and why it is the right fix
- Test that would catch it: the regression test or the alert to add
End the file with: a table of all findings sorted by severity, "Checked and found fine" (so the next
audit need not redo it), and "Not checked" (be honest).
Aim for depth over count: 10 verified findings beat 40 guesses. Write plain English.
