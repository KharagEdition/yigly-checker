---
name: security-audit
description: Full security deep dive of the Yigly monorepo (backend, web, Android, iOS, desktop, databases, CI/infra, LLM features). Threat model first, parallel per-surface review, independent verification of every finding, variant analysis, then a full report with fixes on a new branch. Use when the user asks for a security audit, security check, pentest-style review or hardening report.
---

# Security audit (Yigly)

Goal: find real, exploitable issues, prove each one, and hand back a report a developer can act on
without re-investigating. Fewer verified findings beat a long list of guesses.

Arguments (optional): a scope such as `backend`, `web`, `android`, `ios`, `desktop`, `db`, `ci`, `llm`.
No argument means everything.

## Ground rules (never break)

- Defensive audit of the user's own code. **Never** attack production (Heroku API, Netlify site,
  Firebase project, Upstash Redis). Proofs of concept run only against localhost or unit tests.
- Never print secret values. Report "secret of type X at file:line / commit abc123", redacted.
- Do not change application code on the audit branch except: tests that demonstrate a finding,
  and fixes the user explicitly asked to apply. Proposed fixes go in the report as diffs.
- Before pushing, run `gh repo view --json visibility`. If the repo is **public**, do not push the
  report; leave it local and tell the user (a public report is a public exploit guide).

## Phase 0 — setup

1. Branch `security/audit-<YYYY-MM-DD>` from `origin/main` in a fresh worktree.
2. Output folder `docs/security/<YYYY-MM-DD>/`.
3. Inventory: list every surface, its entry points and its secrets/config files. In Yigly that is
   `backend/` (Express/TS, Firebase Admin, custom JWT, Redis, LLM providers), `Web/landing/`
   (Next.js, Firebase Auth), `Android/` (accessibility service + pill, IME if present), `iOS/`
   (app + keyboard extension with Full Access, StoreKit), `Desktop/` (Tauri, UI Automation reads
   every app), Firestore rules/indexes, `.github/workflows/`, Heroku/Netlify config.

## Phase 1 — threat model first (cuts false positives)

Write `THREAT-MODEL.md`: assets (user text typed in *any* app, auth tokens, API keys, quotas and
paid plans, Firestore data), actors (anonymous internet user, signed-in free user, malicious
user targeting other users, malicious website/app content the assistant reads, compromised
dependency, malicious PR), trust boundaries (client → API, API → LLM, LLM output → client/UI,
accessibility/keyboard/UIA layer → network, CI → Heroku), and the top abuse cases. Every later
finding must name which actor crosses which boundary.

## Phase 2 — automated baseline (cheap, run first)

Run what is available; install with the package manager if missing, and record versions. Treat
scanner output as leads, not findings.
- Dependencies: `npm audit --omit=dev` (backend, Web, Desktop), `osv-scanner -r .`, `cargo audit`
  (Desktop), Gradle dependency check if fast.
- Secrets in the tree **and git history**: `gitleaks detect` (or `trufflehog git file://.`).
- SAST: `semgrep --config p/default --config p/owasp-top-ten --config p/secrets` (+ `p/kotlin`,
  `p/swift`, `p/typescript`, `p/rust`).
- Android: `./gradlew lint`, read `AndroidManifest.xml` for exported components, `allowBackup`,
  `usesCleartextTraffic`, network security config.

## Phase 3 — deep review, in parallel, one agent per surface

Spawn one subagent per surface (backend, web, android, ios, desktop, data, ci-infra, llm). Each
gets: the threat model, the scanner leads for its folder, and its checklist below. Tell each to
work **file by file** through its entry points (routes, handlers, exported components, IPC
commands) and trace source → sink, so it does not stop at the first obvious bug. Each returns
findings in the Finding format (Phase 6) with evidence and a confidence of high/medium/low.

Checklists (map each finding to an ID):
- **Backend / API** — OWASP ASVS 5.0 + Top 10:2025. Authn (Firebase ID token and custom JWT
  verification, algorithm, expiry, refresh rotation, `/dev/token` reachable in production?),
  authz/IDOR on every `:id` route (documents, history, feedback, admin), quota/plan bypass and
  race conditions in the token-reservation middleware, input validation (Zod everywhere?),
  rate limiting, CORS `*` combined with credentials, error leakage, Swagger exposure, SSRF in any
  URL fetch, log content (user text in logs?), header hardening, Redis key injection/poisoning
  (shared cross-user cache!).
- **Web** — XSS (`dangerouslySetInnerHTML`, rendering model output), token storage, CSP,
  open redirects (incl. the desktop sign-in loopback page), Firebase config exposure vs rules,
  server actions/API routes, dependency risks.
- **Android** — OWASP MASVS. Accessibility service scope (what it reads, password fields,
  where text goes), exported activities/receivers/providers, intent injection, deep links,
  WebView settings, token storage (EncryptedSharedPreferences/Keystore), logging of user text,
  cert pinning decision, backup rules, IME privacy if present.
- **iOS** — MASVS. Keyboard extension with Full Access (what leaves the device, secure text
  fields skipped?), App Group/keychain sharing, token storage, ATS exceptions, StoreKit receipt
  verification done server-side, URL schemes/universal links, logging.
- **Desktop** — Tauri: IPC command allowlist/capabilities, CSP, `shell`/`fs` plugin scope,
  updater signing, loopback sign-in (state/nonce, port hijack), UIA reading password fields,
  write-back into the wrong window, token storage (OS keychain?).
- **Data** — Firestore security rules (every collection: can user A read/write user B?
  can a client set its own plan/quota/role?), indexes, Redis TTL/PII retention, backups,
  data deletion on account delete (GDPR-style).
- **CI / infra** — GitHub Actions: `pull_request_target`, untrusted input in `run:`, secret
  exposure to forks, pinned action SHAs, token permissions; Heroku config vars, Netlify env,
  dependabot; secrets in history.
- **LLM** — OWASP LLM Top 10 2025: prompt injection via user text (can a user make the model
  return other content, leak the system prompt, or bloat output to burn quota?), improper output
  handling (model output rendered/applied without validation, offsets out of bounds), unbounded
  consumption (max input/output tokens, cost per request), provider key handling, fallback
  chain leaking data to providers the user did not expect.

## Phase 4 — verify every finding (the most important step)

For each candidate, a **fresh** subagent that did not find it tries to **disprove** it: is the
code reachable from an attacker-controlled input? Is there a guard elsewhere (middleware,
rules, framework default)? What preconditions are needed? Where safe, prove it with a failing
unit test or a localhost request. Outcome per finding: CONFIRMED (with proof), PLAUSIBLE (path
exists, not proven), or REJECTED (say why, keep in an appendix). Re-score severity after
verification. Only CONFIRMED and PLAUSIBLE go in the main report.

## Phase 5 — variant analysis

For every confirmed bug, search the whole repo for the same pattern (same missing check, same
helper misuse, same rule shape) on all platforms. Android and iOS and Desktop share designs, so a
bug in one often exists in the others. Add variants as separate findings linked to the root one.

## Phase 6 — report

`docs/security/<date>/SECURITY-REPORT.md`:
1. Executive summary in plain language: overall risk, top 5 issues, what to fix this week.
2. Table: ID, title, surface, severity (Critical/High/Medium/Low/Info, CVSS 4.0 vector if
   meaningful), status (CONFIRMED/PLAUSIBLE), effort to fix.
3. One section per finding (the Finding format):
   - **ID / title / severity / confidence / standard ref** (ASVS, MASVS, Top 10, LLM Top 10)
   - **Location**: `path:line` (and commit for history issues)
   - **What is wrong** and **attack scenario** (actor, boundary, steps, impact)
   - **Evidence / proof** (code excerpt, test name, localhost request), secrets redacted
   - **Fix**: a concrete diff, plus a regression test to add
   - **Variants**: links to related findings
4. Hardening roadmap beyond bugs: missing controls (rate limits, CSP, monitoring, secret
   rotation, dependency policy, CI security action), ordered by value/effort.
5. Appendix: tool versions and raw scanner summaries, rejected findings with reasons, scope
   not covered and why.

Also write `findings.json` (same fields) so later chats can track fixes.

## Phase 7 — hand-off

Commit the report (and any proof tests, marked `skip` if they would fail CI), push the branch if
the repo is private, open a **draft** PR titled `security: audit <date>` whose body is the
executive summary and table only. Do not merge. Tell the user the top issues in plain words and
offer to fix them in separate branches, one PR per fix group.
