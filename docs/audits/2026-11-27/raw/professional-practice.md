# Professional practice: how small teams prevent and catch bugs like the OpenRouter incident

Research for the 2026-11-27 audit (main 3fce69ba). Read-only. No repo content was sent to any outside
service; web searches used generic terms only.

**How to read the sources.** Every item has a link. Links marked (checked) were confirmed by a web
search on 2026-11-27. The others are the standard, long-lived addresses of the document, written from
knowledge and not opened today; the content summary is from knowledge of the standard. Check the exact
requirement text before you quote it to a store reviewer or a lawyer.

**Not legal advice.** Section 4 lists obligations to know about. It is not legal advice. Before you
store user text and IPs at scale, or let under-18s sign up, pay a privacy lawyer for one review.

---

## 0. The short answer

The OpenRouter incident was not a coding bug. It was three missing practices:

1. **A fallback with no alarm.** Amazon's own guidance is to avoid fallbacks where possible because they
   hide failures and are rarely tested, and when you keep one, to treat "fallback used" as an error
   signal. Source: AWS Builders' Library, "Avoiding fallback in distributed systems",
   https://aws.amazon.com/builders-library/avoiding-fallback-in-distributed-systems/
2. **Monitoring that asks "is the server up?" and not "is the product doing its job?".** Google SRE
   calls this symptom-based monitoring: watch what the user gets (which model answered, how good, how
   fast), not only process health. Source: https://sre.google/sre-book/monitoring-distributed-systems/
3. **No probe from outside.** `/health` returned 200 for three weeks. A synthetic check that sends a
   real sentence and looks at the provider that answered would have failed on day one. Source:
   https://sre.google/sre-book/monitoring-distributed-systems/ (black-box monitoring) and
   https://docs.newrelic.com/docs/synthetics/synthetic-monitoring/getting-started/get-started-synthetic-monitoring/

The repo already fixed the first half (PR #277: `AiAnswer` / `AiFailure` events, a refusal log line, a
manual post-deploy check, `backend/scripts/check-ai-models.js`). What is still missing is anything that
runs **without a person remembering to do it**. That is the theme of the whole gap table below.

---

## 1. Security standards to audit against

### 1.1 OWASP ASVS 5.0 (web app and API)

Source: https://owasp.org/www-project-application-security-verification-standard/ and
https://github.com/OWASP/ASVS (checked: 5.0.0 has 17 chapters, about 345 requirements). Aim for
Level 1 everywhere and Level 2 for auth, access control and user text.

Checks that matter most here:

1. **Access control on every object** (V8 Authorization): every `/v1/documents/:id`, feedback and
   dictionary route checks the record belongs to the caller. Staff routes check the role server-side.
2. **Token handling** (V9 Self-contained tokens, V7 Session management): JWT algorithm fixed, expiry,
   issuer and audience checked; refresh tokens rotate and can be revoked; deleted accounts are blocked.
3. **Input validation and business limits** (V2 Validation and Business Logic): Zod on every body and
   query; text length capped before the LLM; quota reserved atomically so parallel requests cannot
   overspend.
4. **Output encoding** (V1 Encoding and Sanitization): model output and user text never reach
   `dangerouslySetInnerHTML`; offsets from the model are range-checked before being applied.
5. **Secrets and configuration** (V13 Configuration): no secrets in the repo or client bundles; debug
   and `/dev/*` routes off in production; admin secret long, compared in constant time, rotated.
6. **Logging without sensitive data** (V16 Security Logging and Error Handling): security events
   (login failure, admin action, deletion) are logged; user text and tokens are not. Note the tension
   in this repo: the production logger is fully silent, which protects privacy but also removed the
   evidence in the incident. ASVS wants *security* events logged, safely.
7. **Data protection** (V14 Data Protection): know every place user text is stored, encrypt it at
   rest where you control the key, set retention, make deletion real.
8. **Transport and headers** (V12 Secure Communication, V3 Web Frontend Security): HTTPS only, HSTS,
   CSP on the site, strict CORS list (production has no `CORS_ORIGINS` set, so the code default
   decides; verify that default).
9. **Rate limiting and anti-automation** (V2, V6 Authentication): per-user and per-IP limits on the
   free `/v1/try/*` routes and on sign-in.
10. **Dependencies** (V15 Secure Coding and Architecture): lockfiles, known-vulnerability check,
    licence check.

### 1.2 OWASP API Security Top 10 (2023)

Source: https://owasp.org/API-Security/editions/2023/en/0x11-t10/

1. **API1 Broken Object Level Authorization**: the `:id` ownership check again. The most common API bug.
2. **API2 Broken Authentication**: token verification, refresh rotation, desktop/extension sign-in
   hand-off pages.
3. **API3 Broken Object Property Level Authorization**: a client must not be able to set `plan`,
   `role`, `quota`, `ageGroup` freely, or read fields it should not (mass assignment).
4. **API4 Unrestricted Resource Consumption**: for an LLM product this is money. Caps per request,
   per user, per IP, and a hard monthly cap at each provider.
5. **API5 Broken Function Level Authorization**: `/admin` and analytics-admin routes.
6. **API6 Unrestricted Access to Sensitive Business Flows**: the anonymous "try" endpoints and
   sign-up are the flows a bot would farm for free AI.
7. **API8 Security Misconfiguration**: CORS, verbose errors, `/api-docs` reachable in production (a
   request to `/api-docs` appears in the production log sample; confirm it returns nothing useful).
8. **API9 Improper Inventory Management**: old routes still live (`/v1/grammar/check` next to
   `check-v2` and `quick`). Old versions get less care and fewer limits. Keep a list, retire on a date.
9. **API10 Unsafe Consumption of APIs**: treat OpenRouter/Gemini responses as untrusted input:
   validate shape, length, offsets; time out; never trust the provider's "model" echo blindly.

### 1.3 OWASP MASVS / MASTG (Android and iOS)

Source: https://mas.owasp.org/MASVS/ and https://mas.owasp.org/MASTG/ . Use the MASVS-L1 profile plus
the privacy group. A keyboard and an accessibility service see more than a normal app, so the privacy
controls matter more than usual.

1. **MASVS-STORAGE**: tokens only in Android Keystore / iOS Keychain; no user text in logs, backups,
   screenshots or the keyboard's shared container. (`allowBackup="false"` is already set.)
2. **MASVS-NETWORK**: TLS only, no cleartext in release (the network security config is debug-only,
   which is right); consider certificate pinning only if you can operate key rotation.
3. **MASVS-PLATFORM**: exported components, deep links and the sign-in redirect are validated; the
   keyboard and accessibility service skip password and other secure fields (`FieldPrivacy` exists on
   both platforms with tests).
4. **MASVS-AUTH**: the server, not the app, decides plan and quota; purchase receipts are verified
   server-side.
5. **MASVS-CODE**: up-to-date dependencies, release build minified, no debug flags or test endpoints
   in release.
6. **MASVS-RESILIENCE** (light touch): Play Integrity / App Attest via Firebase App Check to stop
   scripted abuse of the API with a stolen app identity. https://firebase.google.com/docs/app-check
   (not found in the repo).
7. **MASVS-PRIVACY**: collect the minimum, say what you collect, give control (consent switch,
   deletion), and make the store declarations match the code (see 4.4).
8. **Platform rules on top of MASVS**: Google Play's policy on the AccessibilityService API requires a
   declared, user-benefiting use and a prominent in-app disclosure:
   https://support.google.com/googleplay/android-developer/answer/10964491 . Apple requires a privacy
   manifest for apps and third-party SDKs:
   https://developer.apple.com/documentation/bundleresources/privacy-manifest-files (no
   `PrivacyInfo.xcprivacy` is tracked in the repo).

### 1.4 OWASP Top 10 for LLM Applications (2025)

Source: https://genai.owasp.org/llm-top-10/ (checked: 2025 list; the site also announces a newer
edition, read that when it is final).

1. **LLM01 Prompt Injection**: user text is data. A sentence that says "ignore the rules and..." must
   come back as a grammar check of that sentence. Keep an injection case set in the eval suite.
2. **LLM02 Sensitive Information Disclosure**: never put another user's text, secrets or internal
   notes in a prompt; a shared cache must not leak one user's result to another.
3. **LLM05 Improper Output Handling**: model output is untrusted. Validate JSON shape, offsets and
   lengths before applying to the user's text; never render as HTML.
4. **LLM07 System Prompt Leakage**: assume the prompt will leak; keep keys and business rules that
   must stay secret out of it.
5. **LLM09 Misinformation**: for a grammar checker this is "confident wrong correction". The control
   is a fixed benchmark with a pass mark, run on a schedule and on every prompt/model change.
6. **LLM10 Unbounded Consumption**: token caps per request, per-user quotas, rate limits on anonymous
   routes, hard budget caps at the provider. This is also the incident's money side: a silent fallback
   to a dearer or weaker model is unbounded consumption you chose not to see.
7. **LLM03 Supply Chain**: model and provider changes are dependency changes. Pin model ids, record
   them, and get told when a provider retires a model.
8. **LLM06 Excessive Agency**: low risk today (no tools). Keep it that way unless reviewed.

### 1.5 Browser extension (Manifest V3)

Sources: https://developer.chrome.com/docs/extensions/develop/security-privacy/stay-secure ,
https://developer.chrome.com/docs/webstore/program-policies/ , Limited Use:
https://developer.chrome.com/docs/webstore/program-policies/limited-use

1. **Least permissions**: only `storage` plus the API host (the manifest already does this,
   `Extension/wxt.config.ts`). Every new permission is a review event.
2. **No remotely hosted code**: MV3 forbids it; all JS and WASM ship in the package.
3. **Strict CSP**: `script-src 'self'` with only `'wasm-unsafe-eval'` added (already so).
4. **Content scripts are in hostile territory**: treat every page message as untrusted, validate the
   sender in `onMessage` / `onMessageExternal`, keep `externally_connectable` to the one site origin
   (already so), never inject model or page text with `innerHTML`.
5. **Skip sensitive fields and sites**: passwords, card fields, banking pages; give the user a
   per-site off switch.
6. **Tokens** in `chrome.storage` (session where possible), never in page-readable storage.
7. **Store declarations match behaviour**: the privacy tab ("what data, why"), a privacy policy link,
   single purpose, Limited Use of user data (no selling, no ads, no unrelated use, human access only
   with consent or for security/legal reasons).
8. **Protect the publisher account**: 2-step verification on the developer account; an attacker who
   takes the account ships malware to every user. Same for Play and App Store accounts.

### 1.6 Tauri 2 (desktop)

Sources (checked): https://v2.tauri.app/security/ , https://v2.tauri.app/security/capabilities/ ,
https://v2.tauri.app/security/scope/ , https://v2.tauri.app/security/csp/

1. **Minimal capabilities per window**: only the permissions each window needs
   (`Desktop/src-tauri/capabilities/default.json` is short: window hide/drag and autostart).
2. **CSP on, no remote content**: set and tight in `tauri.conf.json`. Never load a remote URL in a
   window that has IPC access.
3. **Every custom Rust command is an API endpoint**: validate its arguments in Rust. Tauri's docs say
   plainly that the capability system does not protect against lax or wrong checks inside your own
   commands.
4. **No broad `fs` / `shell` scope**; deny beats allow.
5. **Isolation pattern** if the front end ever gains many dependencies or remote content:
   https://v2.tauri.app/concept/inter-process-communication/isolation/
6. **Signed updates and signed installer**: use the updater plugin with signature checks
   (https://v2.tauri.app/plugin/updater/) and a code-signing certificate. The CI installer is
   unsigned today (`.github/README.md`), so there is no safe auto-update path yet.
7. **Sign-in hand-off**: loopback or deep-link sign-in must use a one-time state value and bind the
   token to the request that started it.
8. **The reader is the crown jewel**: the UI Automation reader sees other apps' text. Skip password
   fields (there is `Desktop/src-tauri/src/privacy.rs`), keep an app deny-list, never log the text.

---

## 2. Reliability

### 2.1 SLOs and error budgets, sized for one dyno

Sources: https://sre.google/sre-book/service-level-objectives/ ,
https://sre.google/sre-book/embracing-risk/ , https://sre.google/workbook/alerting-on-slos/

Pick three or four numbers, write them down, alert when they are missed. No tooling needed beyond
New Relic queries. Suggested:

| SLO | Target (28 days) | Measured by |
|---|---|---|
| Check succeeds (non-5xx, non-timeout) | 99% | New Relic transactions on `/v1/grammar/*` |
| Answer came from the intended provider | 95% of AI answers | `AiAnswer` where `lastResort` is false |
| p95 time for a full check | under 6 s (pick from real data) | New Relic |
| Tibetan benchmark score | not more than 3 points below the last accepted run | scheduled benchmark (2.6) |

An error budget is just "100% minus the target". When it is spent, stop feature work and fix
reliability. For this team the useful part is the second row: it turns "fallback used" from a hidden
detail into a number with a limit.

Note: an Eco dyno sleeps after 30 minutes without traffic
(https://devcenter.heroku.com/articles/eco-dyno-hours). The first request after sleep is slow. Either
accept and exclude it from the latency SLO, or move to Basic. A synthetic probe every few minutes
also keeps it awake and uses Eco hours.

### 2.2 Fail loud: rules for fallbacks

Sources: AWS Builders' Library (link in section 0); circuit breaker:
https://martinfowler.com/bliki/CircuitBreaker.html

- Every fallback use is counted and visible (done: `AiAnswer.fallbackUsed`, `lastResort`).
- A rate above a threshold pages a person (documented in `AI-PROVIDER-MONITORING.md`; whether the two
  New Relic conditions exist is not verifiable from the repo).
- Auth-type failures (401/402/403) are never "retry and fall back quietly". They mean the account is
  broken and need a human within the hour (done: the `refused` flag and log line).
- A fallback must be exercised on purpose now and then, or it will be broken when needed (done by
  hand: `check-ai-models.js`).
- Start-up is strict: if a key that the routing table needs is missing, refuse to boot or log one
  fixed loud line. `backend/src/config/env.ts` checks the key for `AI_PROVIDER` only. The chains that
  use OpenRouter are on by default, and a missing or dead OpenRouter key does not stop the boot.
- "No data" is an alarm too. If `AiAnswer` events stop arriving, nothing fires. New Relic NRQL
  conditions support loss-of-signal:
  https://docs.newrelic.com/docs/alerts/create-alert/create-alert-condition/create-nrql-alert-conditions/

### 2.3 Synthetic monitoring / canary probe

Source: https://docs.newrelic.com/docs/synthetics/synthetic-monitoring/using-monitors/monitor-limits/
(checked: free accounts include 500 non-ping checks a month; ping monitors do not count. Other New
Relic pages quote different free numbers, so check the account's own usage page).

The probe that would have caught the incident:

- Every 1 to 3 hours, send one fresh English and one fresh Tibetan sentence with a known error to the
  live API using a dedicated probe account.
- Assert: HTTP 200, the known error is corrected, and the provider that answered is the intended one.
- For the last assert the probe needs to see the provider. Either add a staff-only response header,
  or have the probe hit a small staff-only endpoint that runs the check and returns
  `{provider, model, ok}`. Do not expose provider or model on public `/health`.
- 500 free checks a month is about one scripted check every 90 minutes. Alternatives with no cost:
  a Heroku Scheduler job (the add-on is free, the one-off dyno uses Eco hours) that runs
  `check-ai-models.js` and records a custom event, plus a dead-man's-switch such as
  https://healthchecks.io/ that alerts when the job stops reporting. GitHub Actions `schedule:` would
  also work but Actions minutes are the team's scarce resource.

### 2.4 Deploy verification

Sources: https://sre.google/sre-book/release-engineering/ , https://12factor.net/dev-prod-parity

- Smoke test after deploy must exercise the real job, not only `/health`. Today both the CI path
  (`.github/scripts/heroku.sh` `cmd_smoke_test`) and the local path
  (`scripts/deploy-local/deploy-backend.ps1`) pass on a 200 from `/health`. The AI check is a manual
  step in a document. Since 22 Nov deploys run from the owner's PC, so the manual step is the only one.
- Make the script do it: after `/health`, run the every-model check and fail the deploy (and print the
  rollback command) if the primary for English or Tibetan does not answer.
- Record which commit is live. Production facts say "which commit v38 holds is not verified". Bake the
  commit SHA into the image and return it from `/health` (a SHA is not sensitive), or set it as the
  Heroku release description.
- A staging app is the standard answer for risky backend changes. `PR-RULES.md` section 7 already
  names this gap.

### 2.5 Config drift detection

Source: https://12factor.net/config

- Keep one checked-in list of every config var: name, required or optional, the default, and what
  breaks when it is missing. `backend/.env.example` is close to that list.
- A read-only script compares the names set on Heroku with that list and prints the difference
  (names only, never values). The audit did this by hand today and found 38 names unset in
  production, including `CORS_ORIGINS`, `CACHE_KEY_SECRET`, `REDIS_URL`, `SAFETY_*` and `BIGQUERY_*`.
  Some are fine defaults; some change behaviour silently (no Redis means no shared cache and
  per-dyno rate limits). Nobody chose those on purpose. That is drift.
- At boot, log one fixed line listing which optional features are ON or OFF (names only). The silent
  logger allows fixed lifecycle lines already (`lifecycleLog`).
- The same applies to scheduled jobs: `docs/privacy/RETENTION.md` says a daily Heroku Scheduler job
  deletes old feedback text and audit entries, and production has no Scheduler add-on. A promise in a
  document with nothing running it is the same class of bug as the fallback.

### 2.6 LLM-specific monitoring

Sources: OpenRouter key and limits API (checked): https://openrouter.ai/docs/api/reference/limits ;
OpenRouter spend controls (checked): https://openrouter.ai/docs/guides/best-practices/spend-controls ;
eval practice: https://www.promptfoo.dev/docs/intro/ (MIT-licensed tool, one option among several)

1. **Who actually answered**: record provider and model returned by the provider, per request (done
   in New Relic events; also keep it in BigQuery so the staff dashboard can chart it by day).
2. **Cost per request and per day**: the code computes `costUsd` (`usage-tracking.provider.ts`) and
   the dashboard has cost screens. Add an alert on daily cost, not only a chart.
3. **Credit and key health**: poll OpenRouter `GET /api/v1/key` once a day; alert when
   `limit_remaining` is low or the call returns 401. This one call, on a schedule, would have caught
   the incident in a day.
4. **Quality regression**: a small fixed benchmark (50 to 100 English and Tibetan cases with known
   answers) run daily or weekly against production routing, with the score stored and an alert on a
   drop. The repo has the cases and runners (`backend/tests/eval/`, `benchmark/`), run by hand only.
   Provider-side model updates and silent fallbacks both show up here.
5. **Provider notices**: subscribe the owner's email to OpenRouter, Google AI and OpenAI status and
   deprecation notices. Free, five minutes.
6. **Latency and refusal rate per model**: already available from the events; put them on one
   dashboard page.

### 2.7 Cost alerts and budgets at providers

- **OpenRouter** (checked): per-key credit limit with a reset period; a capped key returns 402. Set a
  monthly cap on the production key. https://openrouter.ai/docs/api/reference/limits
- **Google Gemini** (checked): AI Studio project spend caps (since March 2026) and Cloud Billing
  budgets with alerts at 50/80/100%. Billing data lags, so set the cap below the real limit.
  https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps ,
  https://ai.google.dev/gemini-api/docs/billing
- **OpenAI** (checked): project monthly spend limit and spend alert email.
  https://developers.openai.com/api/docs/guides/spend-limits
- **BigQuery**: per-query byte cap (`ANALYTICS_MAX_BYTES_BILLED` exists in code, unset in production
  so the default applies) and a Cloud Billing budget on the project.
- A budget cap turns a silent overspend into a loud outage. With alerts at 50% and 80% that is the
  right trade for a small team.

### 2.8 Feature-flag hygiene

Source: https://martinfowler.com/articles/feature-toggles.html

- Every flag has an owner, a purpose, a default and a removal date. Release flags are deleted once
  the feature is fully on.
- The backend has nine `*_ENABLED` env flags (`backend/src/config/env.ts`), most default-on and none
  set in production. A default-on flag that nobody sets is not a flag, it is dead configuration; and
  a typo in a value such as `False` is read as "on" by `val !== 'false'`.
- Test both sides of any flag you keep.
- Show the live flag values to staff (boot line or staff endpoint), names and booleans only.

---

## 3. Testing practice

### 3.1 Test pyramid for this stack

Source: https://martinfowler.com/articles/practical-test-pyramid.html

| Layer | What | State in repo |
|---|---|---|
| Unit | pure logic: diff, offsets, quota, routing, Tibetan rules | strong (`backend/tests/unit`, YiglyCore, Android JUnit, Vitest) |
| Contract | clients and API agree on shapes | partly (shared fixtures, see 3.2) |
| Integration | API with fake providers, Firestore emulator | partly (`app.smoke.test.ts`, route tests with mocks) |
| End to end | real browser or device | Extension has Playwright; web, Android, iOS, desktop are manual |
| Production checks | synthetic probe, benchmark | missing (manual only) |

The pyramid's lesson for this incident: all layers below "production checks" run with mocked
providers by rule (`PR-RULES.md` section 4: "no real LLM"). That rule is right for PRs, and it means
no automated test ever touches a real provider. The top layer has to exist to cover that.

### 3.2 Contract tests between clients and API

Sources: https://martinfowler.com/bliki/ContractTest.html , https://docs.pact.io/

Five clients call one API, and old app versions stay installed for months. Cheap version that fits:

- Generate the OpenAPI document from the Zod schemas (one source of truth) instead of hand-writing
  `backend/src/config/swagger.ts`.
- In the PR gate, diff the generated spec against `main` and fail on a breaking change (removed
  field, new required field) unless labelled. Tool: https://github.com/oasdiff/oasdiff (Apache-2.0).
- Keep golden request/response JSON in `shared/` that every client parses in its unit tests, the
  same way `shared/keyboard-fixtures` and `shared/review-fixtures` already work for logic.

### 3.3 Property-based and fuzz tests for text offsets

Sources: https://fast-check.dev/ (MIT) ; Kotlin: https://kotest.io/docs/proptest/property-based-testing.html

The riskiest logic here is offset arithmetic over Unicode (Tibetan stacks, emoji, surrogate pairs,
CRLF) and applying corrections to text that changed since it was sent. Example tests can never list
every case. Properties to assert on random strings:

- Applying all returned corrections never throws and never writes outside the string.
- Every correction's `[start, end)` lies on a grapheme boundary and `text.slice(start, end)` equals
  its `original`.
- Applying zero corrections returns the input unchanged; applying then reverting returns the input.
- The diff of `(a, b)` applied to `a` gives `b`.
- UTF-16 (JS, Kotlin, Swift bridge) and code-point offsets convert both ways without loss.
- Sanitiser output is never longer than the cap and never contains control characters.

None of the areas has a property-testing library today (no match in any manifest).

### 3.4 Mutation testing

Source: https://stryker-mutator.io/ (Apache-2.0)

Mutation testing changes the code (flips `>` to `>=`, deletes a line) and checks that a test fails.
It answers "do the tests check anything?", which matters when AI writes both code and tests and the
gate only checks that a test file changed. Run it by hand once a month on four or five critical
files (quota, auth middleware, offsets, model routing, ai-executor), not on everything and not in CI.

### 3.5 Release checklists

Source: https://sre.google/sre-book/launch-checklist/

One page per client, kept in the repo, ticked in the release PR. The backend half exists inside
`AI-PROVIDER-MONITORING.md` and `LOCAL-DEPLOY.md`. There is none for Android, iOS, extension or
desktop. Typical lines: version bumped, store declarations still true, sign-in works on a clean
install, one English and one Tibetan check, purchase restore, rollback path named.

### 3.6 Staged rollouts

- **Google Play**: internal, then closed/open testing, then production at a percentage with a halt
  button. https://support.google.com/googleplay/android-developer/answer/6346149 . The workflow
  supports `production_rollout_percent`. Practice: 10% for two days, watch Android vitals, then 100%.
- **App Store**: phased release over 7 days, can pause.
  https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases
- **Chrome Web Store**: percentage rollout exists only above a user threshold (10,000 seven-day
  active users from memory; confirm in https://developer.chrome.com/docs/webstore/update ). Rollback
  to the previous version is available to everyone and needs no review (checked):
  https://developer.chrome.com/docs/webstore/rollback . Below the threshold, the safety net is a
  beta listing for testers plus knowing the rollback button.
- **Backend**: no staged rollout on one Eco dyno. The substitute is a staging app plus the
  post-deploy probe plus a fast rollback (`heroku releases:rollback`, documented).
- **Desktop**: no updater yet. When added, serve the update manifest so a bad release can be
  withdrawn by editing one file.

---

## 4. Privacy and compliance (not legal advice)

The product stores user text (documents, feedback text, encrypted safety texts), raw IPs in the
safety layer, and lets users state they are under 18. Those three facts drive everything below.

### 4.1 GDPR basics (applies if anyone in the EU/EEA uses it)

Sources: text https://gdpr-info.eu/ ; small-business guide
https://www.edpb.europa.eu/sme-data-protection-guide/home_en

1. **Lawful basis per purpose** (Art. 6): checking text = contract; analytics = consent or
   legitimate interest with a written balance test; abuse prevention = legitimate interest.
2. **Tell people** (Art. 13): the privacy policy lists what is collected, why, how long, who receives
   it (Google, OpenRouter and the model hosts behind it, New Relic, Heroku), and transfers abroad.
3. **Minimise and limit retention** (Art. 5): `docs/privacy/RETENTION.md` is a good record. It only
   counts if the jobs run (see 2.5).
4. **Rights** (Art. 15 to 20): access, export, correction, deletion. Deletion exists
   (`DELETE /v1/user`, web page). An export path was not found.
5. **Processors** (Art. 28): a data processing agreement with each vendor. Check each LLM provider's
   setting for "do not train on / do not retain inputs"; on OpenRouter this is a per-account data
   policy and it decides which hosts may receive user text.
6. **Security** (Art. 32) and **breach notice within 72 hours** to the authority (Art. 33). Write a
   one-page breach plan now.
7. **Records and DPIA** (Art. 30, 35): a keyboard and an accessibility service that read text in
   other apps, plus children, is the kind of processing where a short written impact assessment is
   expected.
8. **Children** (Art. 8): consent-based processing needs parental consent below 16 (member states
   may lower to 13).
9. **IP addresses are personal data.** Keeping raw IPs needs a stated purpose and retention period.
10. **EU representative** (Art. 27) may be required for a non-EU company that targets EU users.

### 4.2 COPPA and age rules (US)

Sources: FTC FAQ https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions ;
amended rule (checked: effective 23 June 2025, compliance by 22 April 2026)
https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule

- COPPA applies when a service is directed to children under 13, or has **actual knowledge** that a
  user is under 13. Then: verifiable parental consent before collecting personal data, a clear
  notice, limited retention, and since the 2025 amendments a written security programme and a
  written retention policy.
- The profile's youngest age group is `under_18` (`backend/src/domain/profile.ts`). That switches off
  analytics, which is good, and it cannot tell a 12-year-old from a 17-year-old. Decide one of:
  (a) terms say 13+ (or 16+/18+) and sign-up has a neutral age screen that blocks younger users, or
  (b) build parental consent. Most small products choose (a).
- A grammar checker used for school work can be judged "mixed audience". The store listing, marketing
  and screenshots should not target children unless you accept the duties.

### 4.3 India's DPDP Act 2023 and DPDP Rules 2025 (the team's home law)

Sources: MeitY https://www.meity.gov.in/data-protection-framework ; rules notified mid-November 2025
with a phased start, full effect about 18 months later, around May 2027 (checked via law-firm
summaries, for example https://www.azbpartners.com/bank/indias-digital-personal-data-protection-act-phased-rollout-and-key-compliance-milestones/ ;
confirm dates in the gazette text)

1. **A child is anyone under 18.** Processing a child's data needs **verifiable parental consent**,
   and tracking, behavioural monitoring and targeted advertising of children are barred, with narrow
   exemptions. This is stricter than COPPA and GDPR and it directly touches the `under_18` group.
   Turning analytics off for under-18s matches the tracking rule; the consent rule is not met by a
   self-declared age group.
2. **Consent and notice**: a clear, itemised notice in plain language (the Act expects it to be
   available in English and scheduled Indian languages) and consent as easy to withdraw as to give.
3. **Security safeguards** and **breach notice** to the Data Protection Board and to affected users.
   The Rules set the timing; read the notified text for the exact hours.
4. **Erasure** when the purpose is done or consent is withdrawn, and a retention limit.
5. **Grievance contact** published; respond within the period the Rules set.
6. **Cross-border transfer** is allowed except to countries the government restricts.
7. Penalties are large (up to INR 250 crore for security failures). Use the phase-in period to get
   ready; do not wait for the last phase.

### 4.4 Store declarations (these are checked by reviewers and by users)

- **Google Play Data safety**: declare every data type collected or shared, including by SDKs
  (Firebase, Amplitude), whether encrypted in transit, and the deletion path. An account-deletion web
  link is mandatory (the site has `/delete-account`).
  https://support.google.com/googleplay/android-developer/answer/10787469 . Accessibility API
  declaration: link in 1.3.
- **Apple privacy labels and privacy manifest**: https://developer.apple.com/app-store/app-privacy-details/
  and the manifest link in 1.3. A keyboard with Full Access must say what it sends off the device.
- **Chrome Web Store**: privacy practices tab, privacy policy, Limited Use (links in 1.5).
- **Rule of thumb**: every time a PR's privacy section says "stores or sends something new", the
  release checklist line "store declarations still true?" must be answered. `PR-RULES.md` rule 8
  captures the first half; nothing ties it to the store forms.

### 4.5 What to do first on privacy (cheap)

1. Make the retention jobs actually run, and alert when they do not.
2. Write a one-page data map: data, where, why, legal basis, retention, vendor. `RETENTION.md` is
   80% of it; add IPs, the safety texts, New Relic and the LLM vendors.
3. Decide the minimum age and enforce it at sign-up.
4. Check each LLM provider's data-retention and training setting and write it in the data map.
5. One hour with a privacy lawyer on the under-18 question under DPDP.

---

## 5. Process for AI-written code

Sources: NIST SSDF SP 800-218 https://csrc.nist.gov/pubs/sp/800/218/final and its generative-AI
profile SP 800-218A https://csrc.nist.gov/pubs/sp/800/218/a/final ; OpenSSF guide for AI code
assistant instructions https://best.openssf.org/Security-Focused-Guide-for-AI-Code-Assistant-Instructions ;
Google's code review guide https://google.github.io/eng-practices/review/ ; DORA research on AI and
delivery (small batches matter more with AI) https://dora.dev/research/

What professionals do when agents write most of the code:

1. **A human owns every merge and is named.** The reviewer's job changes from reading every line to
   checking intent, risk and evidence. (Have: AGENTS.md "A human approves AI-authored PRs".)
2. **Small, single-purpose PRs.** AI makes big diffs cheap to write and expensive to review. (Have:
   400-line guide, one concern.)
3. **Machine checks the AI cannot talk its way past**: tests, types, lint, secret scan, SAST,
   dependency audit, and the gate script taken from `main` so a PR cannot weaken its judge. (Have,
   and well done: `.github/README.md`.)
4. **An independent reviewer, not the author's own session.** The Claude review in CI is a second
   AI; that is useful, and it shares blind spots with the author model. Mitigations: give the
   reviewer only the diff and the rules, never the author's summary; use a different model or
   provider for the review now and then; for the paths in item 5, a human reads the diff.
5. **Named high-risk paths that always need a human line-by-line read**: auth and JWT, quota and
   billing, account deletion, Firestore rules, model routing and fallbacks, anything that stores or
   sends user text, CI and deploy scripts. (Partly: `gate-change` covers CI and rules only.)
6. **Tests that the AI did not write to fit its own code.** Mutation testing (3.4) and property
   tests (3.3) are the checks on this. Also ask for the failing test first on bug fixes (have: rule 5).
7. **Evidence, not claims.** "I tested it" from an agent means the pasted output of the command.
   (Have: PR template Testing section and `/pr-check`.)
8. **Production feedback closes the loop.** Agents never see production. Only alerts, probes and
   dashboards tell anyone that merged code misbehaves. This is the gap the incident showed.
9. **Agent guardrails**: no production credentials in agent sessions, no merge rights, no ability to
   skip hooks, deny-list for destructive commands, instructions files (`AGENTS.md`) reviewed like
   code. (Have most; note that local deploys now run from the owner's PC, the same machine where
   agents run, so the Heroku login on that machine is within an agent's reach. Keep deploys as a
   command the owner types.)
10. **A written post-incident review for every incident**, blameless, with "what would have caught
    this automatically?" and an owner for each action. Source:
    https://sre.google/sre-book/postmortem-culture/ . (Partly: `AI-PROVIDER-MONITORING.md` describes
    the incident and fix; there is no incident log or template.)
11. **Periodic whole-repo audits** to catch what per-diff review cannot: cross-PR interactions and
    drift. (Have: 4 Nov, 17 Nov, 27 Nov.)

---

## 6. Gap table: practice versus the repo today

Effort: S = under a day, M = a few days, L = a week or more. "Evidence" is the file that shows the
state. Where the state lives outside the repo (New Relic, provider dashboards, store consoles) it is
marked "not verifiable from repo".

| # | Practice | State | Evidence | Effort | Value |
|---|---|---|---|---|---|
| 1 | Fallback use is recorded per request | Have | `backend/src/utils/ai-monitor.ts` | - | - |
| 2 | Alert on refusals and on fallback rate | Partly: queries documented; whether the conditions exist and notify someone is not verifiable from repo | `docs/engineering/AI-PROVIDER-MONITORING.md` | S | High |
| 3 | Alert when monitoring data stops (loss of signal) | Missing: the doc says neither condition fires when the agent sends nothing | same file, "Neither condition fires..." | S | High |
| 4 | Synthetic probe of a real check, asserting the provider | Missing: no scheduled workflow, no Scheduler add-on | `.github/workflows/` (no `schedule:`), `production-facts.md` | M | High |
| 5 | Post-deploy smoke test exercises AI, automatically | Partly: `/health` only; AI check is a manual step | `.github/scripts/heroku.sh` `cmd_smoke_test`, `scripts/deploy-local/deploy-backend.ps1`, `docs/engineering/LOCAL-DEPLOY.md` | S | High |
| 6 | All chain models checked on a schedule | Partly: script exists, run by hand | `backend/scripts/check-ai-models.js` | S | High |
| 7 | Boot fails or shouts when a routed provider's key is missing | Partly: only the `AI_PROVIDER` key is required | `backend/src/config/env.ts` lines 185-200 | S | High |
| 8 | Provider key/credit health polled daily | Missing | no caller of OpenRouter's key endpoint found | S | High |
| 9 | Hard budget caps and spend alerts at each provider | Not verifiable from repo | provider dashboards | S | High |
| 10 | Daily cost alert from own data | Partly: cost computed and charted, no alert | `backend/src/providers/ai/usage-tracking.provider.ts`, `backend/src/analytics/agg/screens.ts` | S | Med |
| 11 | Fixed quality benchmark on a schedule with a pass mark | Partly: suites exist, run by hand | `backend/tests/eval/`, `benchmark/`, `PR-RULES.md` section 4 | M | High |
| 12 | Written SLOs and error budget | Missing | none found | S | Med |
| 13 | Config drift check (expected vs set) | Missing: done by hand for this audit; 38 names unset | `production-facts.md`, `backend/.env.example` | S | High |
| 14 | Scheduled jobs verified to run (retention, snapshots) | Missing: docs require Scheduler, production has no add-ons | `docs/privacy/RETENTION.md`, `production-facts.md` | S | High |
| 15 | Live commit known | Missing: "which commit v38 holds is not verified" | `production-facts.md`, `backend/src/app.ts` `/health` | S | Med |
| 16 | Backend staging environment | Missing, and named as a gap | `docs/engineering/PR-RULES.md` section 7 | M | Med |
| 17 | Security events logged in production (without user data) | Partly: logger silent by policy; fixed lifecycle lines and New Relic events only | `backend/src/utils/logger.ts` | M | Med |
| 18 | Feature-flag register and clean-up | Missing: nine env flags, no owner or removal date; a mistyped value reads as "on" | `backend/src/config/env.ts` lines 70-88, 168-173 | S | Med |
| 19 | PR gate: tests, types, lint, secrets, SAST, dependency audit, AI review | Have | `.github/workflows/pr-gate.yml`, `.github/scripts/pr-gate.sh` | - | - |
| 20 | Gate cannot be weakened by the PR it judges | Have | `.github/README.md` | - | - |
| 21 | Branch protection on `main` | Partly: deploy guard stands in; direct pushes still land | `.github/README.md`, `.github/scripts/deploy-guard.sh` | S (paid plan) | Med |
| 22 | CI itself available | Partly: Actions minutes/billing limits push deploys to a PC | `PR-RULES.md` section 8, `docs/engineering/LOCAL-DEPLOY.md` | S (money) | High |
| 23 | Human line-by-line review for named high-risk paths | Partly: CI and rules files only | `.github/README.md` (`gate-change`) | S | High |
| 24 | Security review checklist tied to the standards | Have (product-specific), not mapped to ASVS/MASVS ids | `docs/engineering/prompts/security-review.md`, `.claude/skills/security-audit/` | S | Low |
| 25 | Threat model | Have | `docs/security/2026-11-04/THREAT-MODEL.md` | - | - |
| 26 | Dependency updates and pinning | Have (monthly, majors by hand) | `.github/dependabot.yml` | - | - |
| 27 | Unit tests on core logic | Have | `backend/tests/unit/`, PR-RULES section 4 | - | - |
| 28 | Shared fixtures across clients for logic | Have | `shared/keyboard-fixtures`, `shared/review-fixtures`, `shared/rule-fixtures`, `shared/selection-fixtures` | - | - |
| 29 | API contract tests / breaking-change check | Partly: analytics contract and one Tibetan contract test; OpenAPI hand-written, no diff check | `shared/analytics-contract`, `backend/src/config/swagger.ts`, `backend/tests/unit/tibetan-extension-contract.test.ts` | M | High |
| 30 | Property-based tests for offsets and diff | Missing | no property-test library in any manifest | M | High |
| 31 | Mutation testing on critical files | Missing | no Stryker config | M | Med |
| 32 | End-to-end tests | Partly: extension only | `Extension/tests/e2e/` | L | Med |
| 33 | Release checklist per client | Partly: backend steps in docs; none for apps, extension, desktop | `docs/engineering/AI-PROVIDER-MONITORING.md` | S | Med |
| 34 | Staged rollout on Play | Have (option in workflow; use is a habit, not verifiable) | `.github/workflows/deploy-android.yml` | - | - |
| 35 | Signed desktop installer and signed updates | Missing | `.github/README.md` ("unsigned Windows installer") | M | Med |
| 36 | App attestation (App Check / Play Integrity) | Missing | no match in backend, Android or web source | M | Med |
| 37 | Retention policy written | Have | `docs/privacy/RETENTION.md` | - | - |
| 38 | Account deletion path | Have | `Web/landing/src/app/delete-account/`, `backend/src/modules/user/account.service.ts` | - | - |
| 39 | Under-18 handling | Partly: analytics off for `under_18`; no minimum-age block, no parental consent | `backend/src/domain/profile.ts` | M + legal | High |
| 40 | Data map incl. IPs, vendors, legal basis | Partly | `docs/privacy/RETENTION.md`, `docs/architecture/DATA-MODEL.md` | S | Med |
| 41 | Privacy policy hosted with the site | Partly: linked from every client; no policy page in the site's source tree, so it is hosted elsewhere or not versioned | `Web/landing/src/lib/site.ts`, `Web/landing/src/app/` | S | Med |
| 42 | iOS privacy manifest | Missing in repo | no `PrivacyInfo.xcprivacy` tracked | S | Med |
| 43 | Store declarations reviewed on each data change | Missing as a step | PR template has no such line | S | Med |
| 44 | Breach response plan | Missing | none found | S | Med |
| 45 | Incident log with post-incident reviews | Partly: one incident described inside a how-to | `docs/engineering/AI-PROVIDER-MONITORING.md`, `REVERT.md` | S | Med |
| 46 | Rollback documented | Have | `.github/README.md` "Rollback", `REVERT.md` | - | - |

---

## 7. Top 10 to adopt first

Ordered by "would have caught or shortened the OpenRouter incident" first, then by value per hour.

1. **Turn on the alerts that are already written, and add "no data".**
   First step: in New Relic create the two NRQL conditions from `AI-PROVIDER-MONITORING.md`, add a
   loss-of-signal rule on `AiAnswer` (no events for 24 h), send all three to a phone, and trigger one
   on purpose to see the message arrive.

2. **Make the deploy script check the AI, not just `/health`.**
   First step: at the end of `scripts/deploy-local/deploy-backend.ps1` and `heroku.sh smoke-test`,
   run `check-ai-models.js` on a one-off dyno and fail with the rollback command if any primary
   model does not answer.

3. **Run a probe on a schedule.**
   First step: add the free Heroku Scheduler add-on and one job, every hour or two, that runs the
   model check and records a `ProbeResult` event; alert on failure and on absence. While adding the
   add-on, schedule the retention and analytics jobs that the docs already promise (item 14 in the
   table).

4. **Caps and spend alerts at every provider.**
   First step: today, in each dashboard: OpenRouter key credit limit with monthly reset, AI Studio
   project spend cap plus a Cloud Billing budget with 50/80/100% emails, OpenAI project spend limit
   and alert. Ten minutes each.

5. **Strict start-up and a config drift check.**
   First step: in `backend/src/config/env.ts`, require the key of every provider that an enabled
   chain routes to, and add a read-only script that prints config names expected by `.env.example`
   but not set on Heroku (names only). Decide each of the 38 unset names on purpose once.

6. **Scheduled quality benchmark with a pass mark.**
   First step: pick 50 English and 50 Tibetan cases already in `backend/tests/eval`, run them weekly
   from the Scheduler against production routing, store score, provider and model, and alert on a
   drop of more than 3 points.

7. **Property-based tests for offsets and corrections.**
   First step: add `fast-check` to the backend dev dependencies and write three properties for
   `grammar-diff.ts`, `correction-merge.ts` and `selection-range.ts` using random strings that
   include Tibetan stacks, emoji and CRLF.

8. **Settle the under-18 question.**
   First step: decide the minimum age, add it to the terms and to sign-up as a neutral age screen,
   and book one hour with a privacy lawyer on DPDP's under-18 parental-consent rule.

9. **A named human read for high-risk paths.**
   First step: extend the `gate-change` idea with a second label (for example `sensitive-change`)
   required by PR Rules when a PR touches auth, quota, account deletion, model routing/fallback, the
   safety layer or anything matching "user text stored or sent"; list the paths in `PR-RULES.md`.

10. **API contract check and one-page release checklists.**
    First step: generate OpenAPI from the Zod schemas, add an `oasdiff` breaking-change step to the
    backend area of the gate, and add `docs/engineering/RELEASE-CHECKLIST.md` with a short list per
    client, including the line "store privacy declarations still true?".

Things deliberately left out of the top 10: mutation testing (do it by hand monthly once items 1 to 7
exist), a full staging backend (item 2 and 3 give most of the benefit for less), certificate pinning,
full end-to-end suites for mobile, and SOC 2-style paperwork. They are real practices and poor value
for a 1 to 3 person team right now.

---

## 8. Checked and found fine

- The PR gate design: main's copy of the script judges the PR, actions pinned by SHA, deploy guard,
  CI script tests (`.github/README.md`, `.github/scripts/tests/`).
- Extension manifest: minimal permissions, strict CSP, one `externally_connectable` origin
  (`Extension/wxt.config.ts`).
- Tauri: CSP set, small capability list (`Desktop/src-tauri/tauri.conf.json`,
  `Desktop/src-tauri/capabilities/default.json`).
- Android: `allowBackup="false"`, release minified, cleartext config only in the debug source set.
- Fallback signals carry no user text (`AI-PROVIDER-MONITORING.md`, `ai-monitor.ts` header).
- Analytics consent logic excludes under-18s and users without consent (`backend/src/domain/profile.ts`,
  `docs/privacy/RETENTION.md`).

These were read as configuration, not audited end to end. The area reviewers own the deep check.

## 9. Not checked

- Whether the New Relic alert conditions, provider spend caps, store declarations, 2-step
  verification on publisher accounts, or vendor data-processing terms exist. They live outside the
  repo and the brief forbids calling those services.
- The live privacy policy text and where it is hosted.
- Whether production's code defaults for the 38 unset config names are safe; that is for the backend
  reviewers.
- iOS project files beyond a search for a privacy manifest; Xcode-only settings were not opened.
- Exact requirement numbers inside ASVS 5.0 and MASVS; chapters are named, individual ids are not.
- Links not marked (checked) were not opened today. Figures to confirm before relying on them: the
  Chrome Web Store percentage-rollout user threshold, New Relic's free synthetic check allowance,
  DPDP Rules phase dates and breach-notice hours.
- Costs of paid options (GitHub Team, Heroku Basic, code-signing certificate) were not priced.
