# Independent verification — backend + LLM findings (2026-11-04)

Verifier pass on branch `security/audit-2026-11-04`. Every cited code path was re-read in the worktree
(not trusted from the excerpt). The 9 `backend/tests/unit/security/*.test.ts` files were read as evidence;
each proves the finding it names and none asserts anything weaker than its finding claims (one sub-claim
exception noted at BE-4). Method validated on ~18 findings against source with zero discrepancies.

## Verdicts

| ID | Verdict | Severity (orig → verified) | Decisive evidence (path:line or test name) | Merged with |
|----|---------|----------------------------|---------------------------------------------|-------------|
| BE-1 | CONFIRMED | High → **Medium** | `utils/jwt.ts:5-25` (signAccessToken adds no `type`, verifyAccessToken checks only iss/aud); `middleware/auth.middleware.ts:16`; `utils/optional-uid.ts:9`; test `be01-refresh-token-as-access` | — |
| BE-2 | CONFIRMED | High → High | schemas have no `.max()` (`translation.schema.ts:9-10`); `word-quota.middleware.ts:45-46` counts only `text`; `language-names.ts` pass-through; test `be02-llm01-language-fields` | LLM-1 |
| BE-3 | CONFIRMED | High → **Medium** | `word-quota.middleware.ts:113` `res.on('finish')` only, no `'close'`, no AbortSignal; test `be03-be06` ('close' → `add` not called) | — |
| BE-4 | CONFIRMED | Medium → Medium | `app.ts:111` `/v1` limiter vs `app.ts:138` `/admin` mount (no limiter); `admin.middleware.ts` `!==`; test `be04-be12-be16` (30 wrong keys all 401) | — |
| BE-5 | CONFIRMED | Medium → Medium | `auth.service.ts:76-80` refresh checks only user-exists; `auth.router.ts` logout = authMiddleware+no-op; `user.router.ts` has no blocklist; test `be05-be13` | — |
| BE-6 | CONFIRMED | Medium → Medium | `word-quota.middleware.ts:74,113` getCounts then charge-on-finish (non-atomic); test `be03-be06` (5 concurrent at limit−1 all pass) | — |
| BE-7 | CONFIRMED | Medium → Medium | `feedback.schema.ts:16-41` (10k+20k+20k+200×1040); `feedback.router.ts` only 20/min IP; `events.router.ts` 60/min | — |
| BE-8 | CONFIRMED | Medium → Medium | `ai-executor.ts:101-102` isChainStopper = only AI_BUDGET_EXCEEDED, no call cap (only 25 s deadline); test `be08-llm03` (English 5 calls, Tibetan 4) | LLM-3 |
| BE-9 | CONFIRMED | Medium → Medium | `newrelic.js:36` `allow_all_headers:true`; exclude list omits x-admin-key; test `be09-newrelic-headers` | — |
| BE-10 | CONFIRMED | Medium → **Low** | `user.router.ts:99` `documentRepository.getAll(uid)` loads full docs incl. richContent; no per-user doc cap | — |
| BE-11 | CONFIRMED | Medium → Medium | `grammar.service.ts:180,193` `parsed.fixed_text ?? sanitizedText` (cast only); `tone.service.ts:142`; `translation.service.ts:174`; test `be11-llm02` | LLM-2 |
| BE-12 | CONFIRMED | Low → Low | `request-id.middleware.ts:30` header used as-is, no length/charset cap; test `be04-be12-be16` (10k id echoed) | — |
| BE-13 | CONFIRMED (anon part PLAUSIBLE) | Medium → Medium | `auth.service.ts:21` `verifyIdToken(dto.firebaseToken)` no `checkRevoked`; `:40` emailVerified stored only; test `be05-be13` | — |
| BE-14 | CONFIRMED | Low → Low | `config/env.ts:119-120` placeholder JWT_SECRET → `console.warn` only, no exit; `:68` ADMIN_SECRET `.optional()` | — |
| BE-15 | CONFIRMED | Low → Low | `app.ts:67-72` `origin:'*'` default, `allowedHeaders` include Authorization + X-Admin-Key | — |
| BE-16 | CONFIRMED | Low → Low | `app.ts:81-99` `/docs` + `/docs.json` ungated; `/health:125-134` leaks env/provider/model; test `be04-be12-be16` | BE-17/LLM-7 (SSE sibling) |
| BE-17 | CONFIRMED | Low → Low | `content.controller.ts:60-63` `err.message` forwarded verbatim in SSE `error` event | LLM-7 |
| BE-18 | CONFIRMED (reachability) / PLAUSIBLE (advisories) | Low → Low | `app.ts:76-77` `express.json({limit:'1mb'})` (inflate default on) + global `urlencoded` (no form route reads it); advisory CVEs not re-checked (no network) | — |
| BE-19 | CONFIRMED | Low → Low | `document.repository.ts` `.doc(docId)` with unvalidated param; all paths rooted at `users/{jwt uid}` → no IDOR, encoded `/` → 500 | — |
| BE-20 | CONFIRMED | Low → Low | grep: `token-quota.middleware`/`user-quota.middleware` imported by no router; `req.tokenReservation` read in 6 controllers, always undefined | — |
| BE-21 | CONFIRMED | Low → Low | `admin.router.ts:85-103` `PATCH /config` casts `req.body` with no `validate()`/zod | — |
| BE-22 | CONFIRMED | Low → Low | `cache.ts:150-161` key = `service:md5(params)`, no uid; presence/timing oracle; value holds no user data | LLM-4 |
| BE-23 | CONFIRMED | Low → Low | `blocklist.middleware.ts:28-31` catch → `next()` (fail-open); repo cache clear on refresh error | — |
| BE-24 | CONFIRMED | Info → Info | `auth.service.ts:43` writes `fcmToken` on every login; schema has no max; field never read | — |
| BE-25 | CONFIRMED | Info → **Low** | `try.router.ts:46-74` in-memory `perIpLimiter` + `globalCount`; reset on dyno restart | — |
| BE-26 | CONFIRMED | Info → Info | `Dockerfile` mutable base tag; Heroku deploys via buildpack, not this file | — |
| LLM-1 | CONFIRMED | High → High | see BE-2 | BE-2 |
| LLM-2 | CONFIRMED | Medium → Medium | see BE-11 | BE-11 |
| LLM-3 | CONFIRMED | Medium → Medium | see BE-8 | BE-8 |
| LLM-4 | CONFIRMED | Low → Low | `cache.ts:277-279` caches `fn()` result unvalidated for 6 h; keyed by exact text → no cross-input reach | BE-22 |
| LLM-5 | PLAUSIBLE | Low → Low | routing to 5 providers confirmed (`models.ts`, `model-routing.ts`); in-app strings + external privacy policy not verifiable from backend | — |
| LLM-6 | CONFIRMED | Low → Low | `languagetool.provider.ts` `mapMatches` no upper-bound check + fetch no timeout; off by default; test `llm06-languagetool-offsets` | — |
| LLM-7 | CONFIRMED | Info → Info | see BE-17 | BE-17 |
| LLM-8 | CONFIRMED | Info → Info | `grammar.service.ts` `detectedLang = dto.language` when ≠ auto → `languageForRouting`; cache fragments per language string | — |
| LLM-9 | CONFIRMED | Info → Info | `tone.service.ts:64-65` `fresh` key written with 6 h TTL though never re-read | — |

## Notes (where the verdict or severity needs explanation)

- **BE-1 High → Medium.** Type confusion is real and tested: a refresh token passes `verifyAccessToken`.
  But it is **marginal over BE-5**: refresh tokens already mint access tokens for 30 days with no
  rotation or revocation (`auth.service.ts:76-80`), so possessing a refresh token already grants full
  account access. BE-1 requires already holding that credential (not cross-user), so per the rubric it is
  defence-in-depth / auth-hardening, not an auth bypass that widens reach. Fix it (pin `algorithms:['HS256']`
  and check `type`) but the Critical/High bar (unauthenticated or cross-user) is not met.
- **BE-3 High → Medium.** Cost is incurred and the account is not charged, but it is **denial-of-wallet by a
  signed-in user**, bounded by `userRateLimiter` (20/min) and the $10 cumulative provider budget
  (`assertBudgetNotExceeded`, fail-closed). It is not "free unlimited paid usage for anyone" (that would be
  Critical). The free-try routes, which anyone can reach, DO charge nothing but are separately capped by the
  try limiters — so the uncharged-disconnect path specifically needs an account. Medium.
- **BE-10 Medium → Low.** The OOM claim depends on a 512 MB Eco dyno and on an attacker first creating
  thousands of 450 KB docs at 20/min; it is a real availability/cost concern but is bounded and the
  "process OOM" step is unproven (confidence was medium in the review). Load-everything + no doc cap is
  confirmed; rate it Low (hardening / defence in depth on a sensitive path).
- **BE-13.** The no-`checkRevoked` and unverified-email facts are confirmed in code and tested. The
  **anonymous-provider** half depends on whether Anonymous auth is enabled in the Firebase console, which
  cannot be read from the repo (threat model §6) — that sub-claim is PLAUSIBLE, the rest CONFIRMED.
- **BE-4.** The missing-rate-limit + plain-compare are confirmed; the test proves only the rate-limit gap.
  The **non-constant-time compare** is not tested and is impractical over Heroku jitter (the review's own
  rejected-candidates agree); it rides along because the one-line fix is free. Severity rests on the missing
  limiter + the placeholder `ADMIN_SECRET` being accepted (`env.ts:68`, `.optional()`), not on timing.
- **BE-18.** Reachability facts (inflate on, `urlencoded` registered but no route reads a form body) are
  confirmed. The specific dependency CVE claims were not re-validated (no network / no `npm audit` run here);
  treat the advisory list as PLAUSIBLE pending the PR-gate `npm audit`.
- **BE-25 Info → Low.** In-memory limiters are confirmed. They materially weaken the only guard on the
  anonymous `/v1/try/*` LLM routes (the "5/day/IP" and "1000/day global" become per-dyno-lifetime), so this
  is more than informational — Low.
- **LLM-5 PLAUSIBLE.** Multi-provider routing (Gemini + OpenRouter→Novita/DeepInfra/SiliconFlow/Tencent) is
  confirmed in `models.ts`/`model-routing.ts`. Whether the user-facing strings and the external GitHub-Pages
  privacy policy are inaccurate cannot be verified from the backend worktree; it is a disclosure/compliance
  gap, not a code defect.
- **Overlaps merged (verified once):** BE-2≈LLM-1, BE-11≈LLM-2, BE-8≈LLM-3, BE-22≈LLM-4, BE-17≈LLM-7. All
  five pairs describe the same code path; each verified a single time. BE-16 and BE-17/LLM-7 are distinct
  findings but the same SSE-vs-REST error-leak theme — not merged.
- **No finding was rejected.** Every candidate's cited code path exists and is reachable from attacker input
  as described. The reviews' own "Rejected candidates" sections (JWT `alg:none`, access-token-on-refresh,
  `/dev/token` in prod, documents IDOR, client-set plan/role, XFF spoof, Firestore injection, Redis key
  leakage) were spot-checked and are correctly rejected (`auth.service.ts:72` checks `type==='refresh'`;
  `env.ts` NODE_ENV strict enum default `production`; `document.repository.ts` roots every path at the JWT uid).

## Answers

### (a) Every LLM-calling route, its guard chain, and whether any calls an LLM with no server-side quota/cap

| Route | Guard chain (in order) | Server-side quota/cap |
|-------|------------------------|-----------------------|
| `POST /v1/grammar/check`, `/check-v2` | authMiddleware → blocklist → userRateLimiter(20/min) → validate → wordQuota('grammar') | Word quota (5 000 words/day Free; grammar counts toward words) |
| `POST /v1/tone/adjust` | auth → blocklist → userRateLimiter → validate → wordQuota('tone') | Extras allowance (200 words/day Free) |
| `POST /v1/humanize` | auth → blocklist → userRateLimiter → validate → requirePaidTier → wordQuota('humanize') | Paid tier + word quota |
| `POST /v1/translation/translate` | auth → blocklist → userRateLimiter → validate → wordQuota('translation') | Extras allowance |
| `POST /v1/content/generate` (SSE) | sseRateLimiter(5/min/IP) → auth → blocklist → userRateLimiter → validate → wordQuota('content') | Word quota, charged up front at `maxLength` |
| `POST /v1/try/{grammar,translate,tone}` | validate → perIpLimiter(5/day/IP) → globalCap(1000/day) | **No auth, no per-account word quota** — only in-memory IP + global daily caps |

No route is left entirely unguarded, **but no route enforces a per-request cap on provider _calls_ or input
_tokens_**, and two structural weaknesses mean the quotas are porous:

1. **Anonymous `/v1/try/*`** calls the LLM with no word quota — only `perIpLimiter` (5/day/IP) and `globalCap`
   (1000/day). Both are in-memory (`try.router.ts:46-74`), reset on every dyno restart/deploy (BE-25), and
   are defeated by the `CORS_ORIGINS='*'` browser vector (BE-15, each visitor spends their own IP budget).
2. **Authenticated routes** have `wordQuota`, but it (a) fails **open** on a Firestore read error by design
   (`word-quota.middleware.ts:107-109`), (b) is non-atomic so N parallel requests all pass (BE-6), (c) is not
   charged when the client disconnects (BE-3), and (d) ignores the unbounded `language`/`targetLang` fields
   (BE-2). The only hard backstop is the **$10 cumulative provider budget** (`assertBudgetNotExceeded`,
   fail-closed, with a 5-minute-cache overage window). The per-request **token** quota that would cap input
   size is **dead code** (BE-20), so after BE-2 a single request can ship ~475k tokens uncapped, and BE-8
   lets one request fan out to 5–8 billed calls with no ceiling.

So: strictly every LLM route has *some* cap, but the free-try LLM path relies only on resettable in-memory
counters, and **no route caps calls-per-request or tokens-per-request** — the closest thing to "an LLM call
with no server-side cap" in the codebase.

### (b) With `trust proxy=1` on Heroku, can a client spoof `X-Forwarded-For` to bypass the per-IP limiter?

**No** — not on the current single-proxy Heroku setup.

`app.ts:42` sets `app.set('trust proxy', 1)`. Express resolves `req.ip` via **proxy-addr**: it builds the
address list `[socket.remoteAddress, xff[last], xff[last-1], …, xff[0]]` (socket first, then the XFF header
read right-to-left) and walks outward from the socket, returning the **first address that is not trusted**.
With the numeric `trust proxy = 1`, exactly **one** hop from the socket is trusted, so proxy-addr returns the
**rightmost (last) entry of `X-Forwarded-For`**.

Heroku's router is the sole proxy in front of the dyno and **appends the real client IP as the last XFF
entry**. If a client sends `X-Forwarded-For: 1.2.3.4` (a spoof), Heroku rewrites it to
`X-Forwarded-For: 1.2.3.4, <real-client-ip>`. proxy-addr with trust=1 returns the rightmost value =
`<real-client-ip>`; the attacker-supplied `1.2.3.4` sits to the **left** and is ignored. So `req.ip` — and
therefore every `express-rate-limit` key — is the genuine client IP, and the spoof does nothing.
(express-rate-limit 7.5.1 additionally validates the trust-proxy setting and would warn on a permissive
`trust proxy = true`; the numeric `1` here is correct.)

**Caveat — the invariant is "exactly one trusted hop."** `app.ts:41` comments it as "ngrok in dev,
Cloud Run / load balancer in prod," and the deployment is Heroku (one router). If an **extra** proxy is ever
placed in front (e.g. Cloudflare → Heroku, or any CDN that appends another hop), the rightmost XFF entry
becomes attacker-influenced and `trust proxy = 1` would then trust a spoofable value — spoofing would
succeed. The setting must be bumped to match the real hop count if the topology changes. On today's
Heroku-only setup: **not spoofable** (matches the reviewers' rejected candidate).
