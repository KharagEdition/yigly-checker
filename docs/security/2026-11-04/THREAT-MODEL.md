# Yigly threat model — 2026-11-04

Scope: the whole monorepo at `origin/main` (commit `053b686`), which includes the Android keyboard
(PR #102) and the Desktop Tauri app (PR #104). Written before the review so every finding can say
which actor crosses which boundary. Audit branch: `security/audit-2026-11-04`.

## 1. What we protect (assets, most valuable first)

| # | Asset | Where it lives | Why it matters |
|---|---|---|---|
| A1 | **Text users type in any app** (accessibility service, Android IME, iOS keyboard with Full Access, Desktop UI Automation reader, web editor) | In flight to `backend/`; Redis cache (6 h); Firestore `documents`, `feedback`; LLM providers (Gemini, OpenAI, Anthropic, OpenRouter, LanguageTool) | Private messages, passwords typed in the wrong field, business text. One leak is a trust-ending event. |
| A2 | **Auth tokens**: Firebase ID token, our custom HS256 access JWT (1 h) and refresh JWT (30 d), `JWT_SECRET` | Clients (Android prefs, iOS keychain/app group, Desktop store, web localStorage), Heroku config | Token = account. `JWT_SECRET` = every account. |
| A3 | **Money**: LLM spend per request, plan tier, word quotas, `ADMIN_SECRET` | `backend/src/middleware/*quota*`, `access.service`, Firestore `users`, `user_limit_overrides`, `groups` | A bypass turns our API into a free LLM proxy; a bot drains the provider budget. |
| A4 | **Provider and infra secrets**: Gemini/OpenAI/Anthropic/OpenRouter keys, Firebase service account, Redis URL, New Relic key, Heroku API key, Netlify token, Play service account, upload keystore | GitHub secrets → Heroku config vars via `sync-heroku-config.yml`; CI runners | Leak = unlimited spend, data access, or a malicious release. |
| A5 | **Firestore data**: `users` (email, role, plan, fcmToken), `user_profiles` (age group, country), `documents`, `feedback` (contains input and output text), `audit_log`, quotas | Firestore, backend as sole writer; BigQuery `analytics.events` and `analytics.feedback` | PII and user text at rest. |
| A6 | **Availability** of the single Eco dyno | Heroku, in-memory rate limiters and counters | One dyno; counters reset on restart. |

## 2. Who attacks (actors)

| Actor | Capability | Typical goal |
|---|---|---|
| T1 Anonymous internet user / bot | Any HTTP to the public Heroku URL; can read the public website bundle and the Android APK / Desktop installer | Free LLM usage, burn our credits, scrape prompts, enumerate routes, mass sign-up |
| T2 Signed-in free user | Valid Firebase account and our JWT; can script the API | Bypass word/extras quotas, get Premium features, read others' documents/feedback |
| T3 Malicious user targeting another user | Same as T2 plus social engineering | Poison the shared cache, IDOR, hijack a Desktop sign-in on a shared machine |
| T4 Malicious content the assistant reads | Controls text in a web page, document, chat or app field that the accessibility service, keyboard or Desktop reader sends to the model | Prompt injection: change output, leak the system prompt, bloat output, make the client apply harmful edits |
| T5 Compromised dependency / supply chain | Code execution in the backend, the web build, the Android/Desktop build, or a GitHub Action | Steal A4, ship a malicious release |
| T6 Malicious or careless pull request author (human or AI) | Opens a PR; with write access can push to a branch that CI deploys | Leak secrets through CI, deploy unreviewed code |
| T7 Another app on the same device / same OS user | Reads app-private storage only if rooted/jailbroken; can bind to a loopback port; can read backups | Steal tokens, hijack the Desktop loopback sign-in |

## 3. Trust boundaries

```
 [Other apps' text] --(accessibility / IME / keyboard ext / UIA)--> [Yigly client] --HTTPS--> [backend]
 [Web browser] --Firebase Auth--> [Firebase] --ID token--> /v1/auth/login --> custom JWT pair
 [backend] --prompt (user text as data)--> [LLM providers] --JSON (untrusted)--> [backend] --> [client applies offsets / renders]
 [backend] <--> [Redis shared cache, 6 h, key = md5(params)]      [backend] <--> [Firestore, admin SDK, rules deny clients]
 [GitHub Actions on push to main] --secrets--> [Heroku / Netlify / Play]
 [Desktop app] --opens browser--> /desktop-signin --loopback 127.0.0.1:port--> [Desktop app]
```

- B1 client → API (authn, rate limit, quota, validation)
- B2 API → LLM (prompt construction, token caps, which provider sees the text)
- B3 LLM output → backend → client UI (offset bounds, HTML rendering, write-back into another app)
- B4 accessibility / keyboard / UIA layer → network (what is read, password fields, what is logged)
- B5 backend ↔ shared stores (Redis key derivation, Firestore ownership checks)
- B6 CI → production (secrets, pinning, who can trigger)
- B7 OS / other apps → client storage and loopback

## 4. Top abuse cases (what the review must answer)

| ID | Abuse case | Actor → boundary | Priority question |
|---|---|---|---|
| AC1 | Call an LLM route with no account, or with a forged/replayed token | T1 → B1 | Q1, Q2 |
| AC2 | `/dev/token` or Swagger reachable in production; admin routes with weak/absent secret | T1 → B1 | Q1 |
| AC3 | Script the free-try endpoints or a free account to burn provider budget (rate-limit gaps, in-memory counters, fail-open quota, giant inputs, no output cap) | T1/T2 → B1/B2 | Q4 |
| AC4 | Double-spend quota via parallel requests or the 5 s allow-cache | T2 → B1 | Q4 |
| AC5 | Prompt injection makes the model return another format, the system prompt, or huge output; poisoned result lands in the shared cache and is served to other users | T4 → B2/B3/B5 | Q3 |
| AC6 | Model output applied without bounds checks (offsets, replacements) on Android/iOS/Desktop/web, or rendered as HTML | T4 → B3 | Q3 |
| AC7 | IDOR on documents / feedback / profile / history | T2 → B5 | Q5 |
| AC8 | Mass account creation (no email verification, no App Check / Play Integrity) | T1 → B1 | Q5 |
| AC9 | Accessibility service / keyboard / Desktop reader sends password or secure fields | T4/T7 → B4 | Q5 |
| AC10 | User text retained longer than stated: Redis, Firestore feedback, logs, analytics, New Relic | — → B5 | Q5 |
| AC11 | Desktop loopback sign-in: another local process grabs the token, open redirect on the web page | T7/T3 → B7 | Q2 |
| AC12 | Secrets in git history, unpinned actions, workflows runnable from forks, CI printing secrets | T5/T6 → B6 | Q6 |
| AC13 | Clients set their own plan/role/quota; Firestore rules allow direct access | T2 → B5 | Q5 |
| AC14 | Token storage: Android backups, iOS app group shared with the keyboard, Desktop plain file | T7 → B7 | Q2 |

## 5. Entry-point inventory

**backend/** (Express, `src/app.ts`): `/`, `/health`, `/docs`, `/docs.json`, `/dev/token` (dev only),
`/admin/*` (X-Admin-Key), `/v1/auth/{login,refresh,logout}`, `/v1/try/{grammar,translate,tone}` (anonymous),
`/v1/events` and `/v1/feedback` (sign-in optional), `/v1/{grammar,humanize,tone,translation,content}` (auth +
word quota), `/v1/documents[/:id]`, `/v1/user/{quota,stats,me,profile}`. Config: `src/config/env.ts`.
Stores: Firestore (admin SDK), Upstash Redis (`utils/cache.ts`), BigQuery (`analytics/`). LLM: `providers/ai/*`.

**Web/landing/** (Next.js on Netlify): `/`, `/[tool]` (free try), `/writing` (editor), `/writing/profile`,
`/desktop-signin` (loopback hand-off). Firebase client config inlined at build. API client `src/lib/api-client.ts`.

**Android/** (`com.kharagedition.yiglychecker`): exported `MainActivity`, `YiglyInputMethodService` (IME),
`GrammarAccessibilityService`; debug-only `DemoFieldActivity`. Token storage `data/local/TokenManager.kt`.
`google-services.json` committed. `allowBackup="true"`.

**iOS/**: app + `Keyboard/` extension (Full Access), `YiglyCore` package (`API/APIClient.swift`,
`Auth/TokenStore.swift`, `History/HistoryStore.swift`), StoreKit `PurchaseManager.swift`.

**Desktop/** (Tauri 2): windows `pill`, `card`, `settings`; Rust commands in `src-tauri/src/*.rs`;
`text_access/{windows,macos,linux}.rs` reads other apps; `auth.rs` loopback sign-in; capabilities
`capabilities/default.json`; CSP in `tauri.conf.json`.

**Data**: no `firestore.rules` file in the repo (rules live in the Firebase console; DATA-MODEL.md says
"deny all client access"). Redis TTL 6 h. BigQuery events/feedback.

**CI**: `deploy-backend.yml` (push to main + PR tests), `deploy-web.yml`, `deploy-android.yml`,
`sync-heroku-config.yml` (manual, copies all production secrets to Heroku), `.github/scripts/{heroku,play}.sh`,
`dependabot.yml`. Branch `chore/pr-gate` adds a PR Gate (not yet on main).

## 6. Out of scope / assumptions

- Firebase console settings (Auth providers, email enumeration protection, App Check, Firestore rules) cannot
  be read from the repo; findings about them are PLAUSIBLE unless the code proves the behaviour.
- No request is sent to production. Proofs are unit tests under `backend/tests/unit/security/` or localhost.
- Secret values are never printed; scanner output is kept in the scratchpad, not in the repo.
