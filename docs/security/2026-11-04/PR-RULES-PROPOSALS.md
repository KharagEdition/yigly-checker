# Proposed additions to `docs/engineering/PR-RULES.md` — from the 2026-11-04 security audit

`PR-RULES.md` lives on branch `chore/pr-gate` (PR #105). Every finding in `SECURITY-REPORT.md` was
mapped to the table in §2 "Security rules". Where a finding was not covered by any row, the text
below is the exact wording to add.

Finalised against the verified verdicts (`raw/verify/*.md`). Finding IDs are the primary IDs in
`findings.json`; IDs that were merged into another finding during verification are not repeated here.
Every rule below traces to at least one CONFIRMED or PLAUSIBLE finding; nothing here rests on a
rejected candidate. Rows are grouped by the table area they extend; new areas are
marked **(new row)**. The gate prompt `docs/engineering/prompts/security-review.md` should get the
same bullets in its "Categories" list.

## §1 The ten non-negotiables — add one line to rule 2

> 2. **The `PR Gate` check must be green.** No admin override except the emergency rule in §9.
> *Until the repository plan allows branch protection, the deploy workflows verify that the
> deployed commit came from a merged pull request whose `PR Gate` and `PR Rules` checks passed, and
> refuse to deploy otherwise. `KharagEdition` is a free-plan organisation, so branch protection needs
> GitHub Team (Pro applies only to personal accounts).* (CI-1)

## §2 Security rules — table rows

| Area | Add to the rule |
|---|---|
| Auth | Access and refresh tokens carry a `type` claim and each verify function checks it; the JWT library is called with an explicit `algorithms` list. (BE-1) |
| Auth | Blocking or deleting an account invalidates its refresh tokens within one refresh cycle; `/v1/auth/refresh` checks the blocklist and Firebase `disabled`. (BE-5) |
| Auth | A page or endpoint that forwards a credential to a target taken from the request (loopback port, deep link, redirect URL) needs an explicit user gesture and a proof of possession (PKCE or a verifier that never leaves the initiating app). Tokens never travel in a URL query string. (WEB-1, WEB-2, DSK-1) |
| Auth | New sign-in or sign-up paths state which signal stops scripted account creation (verified e-mail before a paid-for quota, App Check / Play Integrity / App Attest, per-IP cap on `/v1/auth/login`). (BE-13) |
| Authorization | Admin and auth endpoints have their own rate limiter (anything mounted outside `/v1` must mount one), admin keys are compared in constant time, and every admin mutation records a named actor. (BE-4) |
| Input | Every `z.string()` in a request schema has a `max`; enum-like fields (`language`, `targetLang`, `sourceLang`, `voice`, `tone`) are allow-listed, not free text; path parameters and headers the app reads or echoes (`X-Request-ID`) are validated with an explicit pattern. (BE-2, BE-12, BE-19, BE-24) |
| Input | Unauthenticated write endpoints (`/v1/feedback`, `/v1/events`, `/v1/try/*`) have a per-identity daily cap and a body size cap well below the global 1 MB limit. (BE-7) |
| Quota **(new row)** | Quota is reserved atomically before an LLM call and refunded on provider error; a client disconnect cancels the provider call; every input that reaches a prompt (not only `text`) counts against the plan; at most N provider calls per user request, enforced in `executeAiChain`. A concurrent-request test proves the reservation. (BE-3, BE-6, BE-8) |
| LLM | Model output is validated against a Zod schema (type, emptiness, length relative to the input) before it is used or cached; a failed check is `AI_INVALID_RESPONSE`, never a cached result. Model text written into another app is sanitised: no control or bidi characters, newlines only if the source had them, length capped. (BE-11, IOS-6) |
| LLM | User text is fenced in the prompt and declared as data in every prompt (not only humanize); the fence characters are stripped from user text. (BE-8) |
| Cache | Shared-cache values hold no input text (re-attach `original` from the request), keys are an HMAC with a server secret, and entries are keyed by prompt version so a prompt fix flushes poisoned results; custom-voice requests are not cached. (DATA-6) |
| Data | Account deletion exists as `DELETE /v1/user/me` and cascades to every collection, BigQuery table and cache listed in `DATA-MODEL.md`; a PR that adds a store names its deletion path. (DATA-1) |
| Data | Firestore and Storage rules live in the repo, deploy only from CI, and have an emulator test; a PR may not claim a console setting as a control. (DATA-7) |
| Data | Anything written to Redis, BigQuery or a third party is listed in the "Where user text lives" table with its TTL; feedback text has a retention limit. (DATA-11) |
| Privacy **(new row)** | Any upload of user text outside the request the user explicitly made (👍 feedback, telemetry) shows what is sent before the first tap and honours the analytics consent and under-18 flags server-side. Analytics props are identifiers, counts or enums, never prose; anonymous ids rotate on sign-out. (DATA-2, DATA-10) |
| Mobile | Keyboards and readers skip password fields by input type (`TYPE_TEXT_VARIATION_*PASSWORD`, `TYPE_NUMBER_VARIATION_PASSWORD`, iOS `textContentType` password / OTP / card), honour `IME_FLAG_NO_PERSONALIZED_LEARNING`, and never learn words in those fields; the block list is enforced at every read site, not only where the pill is shown. (AND-2, AND-3, IOS-1) |
| Mobile | Readers of other apps' text ship a default deny-list (password managers, banking, authenticators, terminals, remote desktops) and require first-run consent before anything is sent. (AND-7, DSK-5) |
| Mobile | No request/response body logging in release builds (`HttpLoggingInterceptor.Level.NONE` unless `BuildConfig.DEBUG`; `redactHeader("Authorization")`). (AND-1) |
| Mobile | `allowBackup` is off, or backup and data-extraction rules exclude every file that holds tokens or user text; user text kept on device is cleared on sign-out and account deletion. (AND-4, IOS-2) |
| Mobile | Token refresh is serialised, stores a rotated refresh token when the server sends one, and drops the session only on an explicit 401/403 from `/auth/refresh`, never on a transport error. (AND-5) |
| Web/Desktop | The website ships CSP, `frame-ancestors`, `Referrer-Policy`, `nosniff` and HSTS; the deploy smoke test checks them. The web keeps the access token in memory and the refresh token is rotated and revocable. (WEB-3, WEB-4) |
| Web/Desktop | Desktop write-back re-verifies the foreground window and focused element immediately before any simulated input and aborts on mismatch; whole-value writes happen only when the whole value was read; clipboard writes of user text are marked `CanIncludeInClipboardHistory=0` / `CanUploadToCloudClipboard=0`. (DSK-3, DSK-4, DSK-7) |
| Web/Desktop | Clients compile dev-only sign-in and endpoint overrides out of release builds; the base URL is `https://` only. (DSK-8) |
| CI | Deploy jobs run only for `refs/heads/main`; manual runs from other branches may only produce draft/preview deploys. CI never exports production config to a runner; boot/smoke tests use staging or a filtered, masked subset. (CI-2, CI-4) |
| CI | Changes under `.github/`, `.gitleaks.toml` and new `nosemgrep` markers fail the gate unless a maintainer adds the `gate-change` label; the gate always runs the base branch's copy of itself. No `${{ }}` of `inputs.*`, `github.event.*` or step outputs inside `run:` — pass them through `env:`. (CI-3, CI-6) |
| CI | Dependabot alerts are on and `dependabot.yml` covers every manifest (npm ×3, cargo, gradle, swift, docker, actions); every High/Critical alert gets an issue within 7 days. CI credentials are scoped to one app, expire, and are rotated at most every 90 days; a secret no workflow references is deleted. Runtimes stay on a supported release and base images are digest-pinned. (CI-5, CI-8, CI-9) |
| Observability **(new row)** | No credential-bearing header (`X-Admin-Key`) or user text may reach a third-party agent; changes to `newrelic.js`, `logger.ts` or `error.middleware.ts` state which request fields can reach a third party. Error bodies (JSON and SSE) carry only `AppError` messages in production; API documentation is not served from production. (BE-9, BE-16, BE-17) |

## §4 Testing rules — add to "New code needs"

| Area | Add |
|---|---|
| backend | a route test proving the auth, blocklist and quota middleware chain for every new LLM-calling route; a concurrent-request test for any quota change; `tests/unit/security/*` stay green and are updated (assertion flipped) when a listed finding is fixed |
| Android / iOS | a test that the keyboard engine does not learn in a password or no-learning field; shared fixture in `shared/keyboard-fixtures` for the secure-field rule |
| Desktop | a `cargo test` for every pure predicate extracted from `text_access` (write-allowed, editable-kind, replacement sanitiser) |

## §6 Dependencies — add

> The gate runs `npm audit --omit=dev --audit-level=high` in `backend/`, `Web/landing/` and
> `Desktop/`, `cargo audit` in `Desktop/src-tauri`, and fails on a new High/Critical. Existing
> advisories are tracked in Dependabot alerts (enabled), not in a spreadsheet.
