# Data surface — Firestore, Redis, BigQuery, local storage, retention, deletion, sign-up abuse

Audit date 2026-11-04. Worktree `.claude/worktrees/quirky-payne-a0d20d` at `origin/main` 053b686. Read-only; nothing contacted. All paths below are relative to the worktree root. `docs/engineering/PR-RULES.md` does not exist in this worktree (it lives on `chore/pr-gate`), so every "PR-RULES mapping" line proposes a rule instead of citing a row.

Headline: ownership of Firestore data is sound (every user-scoped read/write is keyed by the uid from the verified JWT, documents live under `users/{uid}/documents`), so AC7/AC13 are **not** exploitable through the API. The real problems are on the retention/consent/compliance side (no account deletion, feedback text collected on thumbs-up without notice, user text in a third-party Redis), a static admin key that is both unlimited and (very likely) captured by New Relic, and sign-up abuse that is only stopped by the global $10 AI budget — which turns a cost attack into an outage.

---

### DATA-1 No account-deletion endpoint and no cascade; every client sends users to e-mail — High (confidence: high)
Where: `backend/src/modules/user/user.router.ts` (routes: only `GET /quota|/stats|/me|/profile`, `PUT /profile`; no `DELETE`); `Web/landing/src/components/profile/ProfilePage.tsx:469-473`; `iOS/App/SettingsView.swift:69,86-97`; `iOS/App/ProfileView.swift:487-491`; `Android/.../presentation/screens/profile/ProfileScreen.kt:603,644`; `docs/design/PROFILE.md:79`; `docs/architecture/DATA-MODEL.md:103-105` (principle 8 "soft delete + account deletion job" — not built).
Actor → boundary: T2 (data subject) → B5 (abuse case AC10; also Play/App Store compliance)
What is wrong: There is no server path that deletes a user. Firestore has no `deletedAt`/`status` on `users` (grep `deletedAt` in `backend/src`: 0 hits), no `profileRepository.delete` caller, no `firebaseAuth.deleteUser`, no BigQuery DML. The three apps literally open a `mailto:` with subject "Account deletion request". Support would then have to hand-delete, in order: Firebase Auth user; `users/{uid}`; `users/{uid}/documents/*` (sub-collection — deleting the parent doc does **not** delete it); `user_profiles/{uid}`; `user_word_usage/{uid}`; `user_token_quotas/{uid}`; `user_quotas/{uid}`; `user_limit_overrides/{uid}`; `blocked_users/{uid}`; `feedback` where `uid == …` (text!); `audit_log` where `targetId == uid`; BigQuery `analytics.events` and `analytics.feedback` rows with `user_id`; the in-memory `accessService`/`eventUserContext`/blocklist caches; and the user's still-valid 30-day refresh JWT (stateless — `auth.service.ts:76-80` only checks that `users/{uid}` still exists, which is in fact the only thing that would stop it).
Why it matters / attack scenario: Google Play "account deletion" policy (in effect since 2024 for apps with account creation) and App Store Review Guideline 5.1.1(v) both require the user to be able to initiate deletion *in the app* (a web link is acceptable; "email us" is explicitly not enough for Apple). GDPR art. 17 right to erasure has a one-month clock. Because `feedback` carries `inputText`/`outputText`, a non-deleted account keeps a user's private text indefinitely (see DATA-2).
Proof:
```ts
// user.router.ts — the whole route table
router.get('/quota', …); router.get('/stats', …); router.get('/me', …);
router.get('/profile', …); router.put('/profile', …);           // no DELETE
// ProfilePage.tsx:471
<a className="pf-btn strong" href={mail("Account deletion request")}>{t("profile.delete")}</a>
// SettingsView.swift:90  "// The backend has no delete-account endpoint yet"
```
Jest (mocked Firestore): `user.delete.api.test.ts` — "DELETE /v1/user/me removes users/{uid}, its documents sub-collection, user_profiles, usage docs and feedback by uid, and calls firebaseAuth.deleteUser" — assert each mocked `doc(...).delete()` was called and `auth.deleteUser(uid)` once; today the route returns 404, so the test fails for the right reason.
How to fix:
```ts
// user.router.ts
router.delete('/me', authMiddleware, validate(z.object({ firebaseToken: z.string().min(1) }).strict()), async (req, res, next) => {
  const uid = req.user!.uid;
  const fresh = await firebaseAuth.verifyIdToken(req.body.firebaseToken);   // re-auth: token < 5 min old
  if (fresh.uid !== uid || (Date.now()/1000 - fresh.auth_time) > 300) return next(new AppError('REAUTH_REQUIRED', …, 401));
  await accountService.erase(uid);           // new service, see below
  res.status(200).json({ success: true });
});
// services/account.service.ts (new)
export const accountService = {
  async erase(uid) {
    await blocklistRepository.blockUser(uid, 'deleted');          // tombstone: kills live JWTs at once
    await firestoreDb.recursiveDelete(firestoreDb.collection('users').doc(uid)); // doc + documents/*
    await Promise.all([profileRepository.delete(uid), limitOverrideRepository.delete(uid),
      del('user_word_usage', uid), del('user_token_quotas', uid), del('user_quotas', uid)]);
    await feedbackRepository.deleteByUid(uid);                      // batched query delete
    await analytics.eraseUser(uid);     // BigQuery: DELETE FROM analytics.events WHERE user_id=@uid; same for feedback
    await firebaseAuth.deleteUser(uid);
    await auditRepository.record({ actor: uid, action: 'user.erase', targetType: 'user', targetId: uid });
    accessService.invalidate(uid); _clearEventUserContextCache();
    await blocklistRepository.unblockUser(uid);  // or keep a hashed tombstone 30 d to block re-use of leaked refresh tokens
  },
};
```
Then wire a "Delete account" confirm in all three apps (re-sign-in → `DELETE /v1/user/me` → local sign-out + clear `cached_documents`, `HistoryStore`, `yigly.draft`) and keep the e-mail as fallback only. Add "Download my data" as `GET /v1/user/export` (JSON of the same collections) at the same time.
Test to add: the jest test above, plus `feedback.repository.deleteByUid` unit test (batched, > 500 docs loops) and an emulator test if DATA-8 is adopted.
Standard: GDPR art. 17; Google Play User Data policy (account deletion requirement); App Store Review Guideline 5.1.1(v); ASVS 4.0 V8.3.2 (users can remove their data).
Variants: blocked users (`blocked_users/{uid}`) keep all data forever with no path out; `refresh` (`auth.service.ts:64-90`) does not consult the blocklist, so a blocked user keeps minting access tokens for 30 days (blocked only at the per-route middleware, which is fine as long as every route has it — `user.router.ts` routes do **not** use `blocklistMiddleware`, so a blocked user can still read/update their profile and quota).
PR-RULES mapping: no rule covers this — propose: "A PR that adds a collection, table or client-side store must name the deletion path for it in `DATA-MODEL.md` and in `accountService.erase`."

---

### DATA-2 Feedback collects the user's full text on a bare thumbs-up with no notice, keeps it forever, and ignores analytics consent / under-18 — Medium (confidence: high)
Where: `Web/landing/src/components/feedback/FeedbackThumbs.tsx:51-56` + `Web/landing/src/lib/feedback.ts:105-121`; `Android/.../assistant/FeedbackSession.kt:108-119` + `.../data/feedback/Feedback.kt:156-165` (`includeText` defaults `true`); `iOS/Keyboard/AssistantModel.swift:405-415,435-459` (`inputText: source.text` on every `FeedbackSubject`); server `backend/src/modules/feedback/feedback.router.ts:57,67-68,100-135`; copy `docs/design/FEEDBACK-AND-TRACKING.md:34-38` (notice only inside the 👎 sheet); `docs/design/PROFILE.md:75` ("Never your text").
Actor → boundary: T2/T1 (data subject) → B1 → B5 (AC10)
What is wrong: (a) 👍 sends `inputText` + `outputText` immediately (`sendFeedback({ ...targetFields(target), rating: "up" })`, `targetFields` includes both texts) — the user sees "Thanks!", never the notice that their text is now stored. Same on Android (`thumbsUp` → `request(target, UP)` with `includeText = true`) and iOS. (b) The server stores the text in Firestore `feedback` with `uid`, and in BigQuery `analytics.feedback` with `anon_id`, `request_id`, `document_id` and `document_title`, **regardless** of `consent.analytics` (`feedback.router.ts:102-119` only nulls `user_id`) and regardless of `ageGroup === 'under_18'` (whose default consent is `false`, `domain/profile.ts:69-76`). (c) Firestore `feedback` keeps `uid` + text forever (test `feedback.test.ts:186` even asserts "keeps it in Firestore"). (d) The profile switch says "Help improve the app … Never your text", which is true for *events* but a user reading it will not expect that a 👍 ships their paragraph.
Why it matters / attack scenario: The A1 asset ("one leak is a trust-ending event") is copied into two more stores by a one-tap gesture that is designed to be low-friction. A consent-off row in BigQuery is trivially re-identified: `anon_id` is the same UUID the client sends with every signed-in event (`FEEDBACK-AND-TRACKING.md:128` "kept across sign-in and sign-out"), and `request_id` joins to the `api_request` event that was written with `user_id` when consent was on. Under-18 text is retained without any consent.
Proof:
```ts
// feedback.ts:105-112 — what a 👍 sends
export function targetFields(t: FeedbackTarget): Body {
  return { feature: t.feature, requestId: t.requestId, model: t.model, provider: t.provider,
           inputText: t.inputText, outputText: t.outputText, … };
// feedback.router.ts:100-119 — consent only drops user_id
const userId = ctx?.consent ? uid : null;
await analytics.writeFeedback({ … user_id: userId, anon_id: doc.anonId, request_id: doc.requestId,
                                input_text: doc.inputText, output_text: doc.outputText, … });
```
Jest (mocked Firestore + sink): `feedback.consent.test.ts` — "with consent.analytics=false (or ageGroup under_18) the BigQuery row has input_text/output_text/anon_id/request_id null and the Firestore doc has no text when rating is 'up'"; today it fails because the row contains the text.
How to fix:
1. Server: for `rating: 'up'` with no `issues`/`comment`, drop `inputText`/`outputText`/`expectedText`/`suggestions` (store `inputChars`/`outputChars` instead). When `ctx.consent === false` or the profile is under-18, store text in Firestore only if `issues.length || comment` (an explicit report) and write **no** text, `anon_id` or `request_id` to BigQuery. Add `textRetainUntil = createdAt + 180 d` and a scheduled job (or Firestore TTL policy on that field) that strips the text fields while keeping the verdict.
2. Clients: 👍 sends `rating` + metadata only; the 👎 sheet keeps the notice; add an "Include my text" checkbox (default on for 👎 as today, with the notice) and make the profile copy say "Feedback you send may include the text you were checking".
3. `feedback.schema.ts`: `.strict()` already; add `.refine(f => f.rating === 'down' || f.issues?.length || f.comment || !f.inputText, 'text is accepted only with a report')`.
Test to add: the jest test above; a web unit test that `FeedbackThumbs` 👍 posts a body without `inputText`.
Standard: GDPR art. 5(1)(c) data minimisation, art. 5(1)(e) storage limitation, art. 8 (children), art. 13 (information at collection); ASVS V8.3.1/V8.3.4.
Variants: `documentTitle` (≤200 chars) and `documentId` are also free text; `expectedText` (≤20 000 chars) is a second copy of the whole document; `suggestions[]` (200 × 500+500 chars) is a third. `/v1/try/*` thumbs from the website (`FreeTryWidget.tsx:87`) send `inputText: r.input` with no account at all. `requestId` ownership check (`feedback.router.ts:51-52`) lets anyone attach the metadata of any anonymous try request (uid null) — harmless.
PR-RULES mapping: no rule covers this — propose: "Any client call that sends the text being checked to an endpoint other than the AI feature endpoints requires a visible notice at the point of the tap and a server-side consent check."

---

### DATA-3 New Relic captures every request header including `X-Admin-Key`; log forwarding is on — High (confidence: medium — depends on agent behaviour, which the New Relic docs confirm)
Where: `backend/newrelic.js:36` (`allow_all_headers: true`), `:48-57` (`attributes.exclude` lists only cookie/authorization/proxyAuthorization/setCookie), `:22-27` (`application_logging.forwarding.enabled: true`), `:38-41` (error collector on, 500s recorded); `backend/src/app.ts:67` (CORS allows `X-Admin-Key`), `backend/src/middleware/admin.middleware.ts:11-15`.
Actor → boundary: T5 (anyone with New Relic read access / a New Relic breach) → B5 (admin secret) (AC2, AC10)
What is wrong: With `allow_all_headers: true` the Node agent records all request headers as `request.headers.*` transaction/error attributes unless excluded. `X-Admin-Key` is not in `attributes.exclude`, so every `/admin/*` call that produces a transaction trace or an error event ships the static admin secret to New Relic in clear. Separately, `application_logging.forwarding` is on: the winston logger is `silent` in production (`utils/logger.ts:19-25`), so nothing is forwarded today, but the moment `NODE_ENV=development` is set on any deployed dyno (or someone adds a `console.*`) the forwarded logs include `uid`, request ids, and in `error.middleware.ts:70-72` the first 500 bytes of the request **body** (user text) for unhandled errors. Nothing in CI pins `NODE_ENV=production` except `sync-heroku-config.yml:54`.
Why it matters / attack scenario: The admin key is A3/A5-level (read all feedback text, change any user's tier, block users). New Relic retains attributes 8 days (traces) to 30+ days (errors/logs) and is readable by every user of the New Relic account; a New Relic account compromise or an over-broad team invite leaks the key. The agent also records `request.uri`, so `GET /admin/users?email=…` leaks e-mails of looked-up users as well.
Proof:
```js
// newrelic.js
allow_all_headers: true,
attributes: { exclude: ['request.headers.cookie','request.headers.authorization', … ] }, // no x-admin-key
// error.middleware.ts:70-72 (non-production only, but forwarded by the agent when it does log)
headers: isProduction ? undefined : req.headers,
body:    isProduction ? undefined : (req.body ? JSON.stringify(req.body).slice(0, 500) : undefined),
```
Jest: `newrelic.config.test.ts` — require `backend/newrelic.js`, assert `config.allow_all_headers === false` (or that `attributes.exclude` contains `'request.headers.xAdminKey'` and `'request.headers.x-admin-key'`), and `application_logging.forwarding.enabled === false`.
How to fix:
```js
allow_all_headers: false,                       // default set already excludes nothing useful we need
attributes: { exclude: [ ...existing,
  'request.headers.xAdminKey', 'request.headers.x-admin-key',
  'request.headers.xRequestId',                 // optional
  'request.parameters.*', 'request.uri' ] },    // drop ?email= look-ups
application_logging: { enabled: true, forwarding: { enabled: false }, metrics: { enabled: true } },
```
Rotate `ADMIN_SECRET` after deploying (the old value is already in New Relic). Also add `'request.headers.x-admin-key'` to the `error_collector.attributes.exclude` if you keep header capture anywhere.
Test to add: the config test above; a `logger.policy.test.ts` extension asserting `errorMiddleware` never logs `req.body` when `NODE_ENV !== 'development'` (today it keys on `!== 'production'`, so `test` would log the body).
Standard: OWASP Top 10:2025 A09 (Security Logging & Monitoring Failures), ASVS V7.1.1 (no credentials in logs), V7.1.3.
Variants: `error_collector` records the message of every non-AppError 500, which for Firestore errors contains the full document path (`users/<uid>/documents/<id>`) → uids in New Relic. `distributed_tracing` headers are fine.
PR-RULES mapping: no rule covers this — propose: "Changes to `newrelic.js`, `logger.ts` or `error.middleware.ts` must state which request fields can reach a third-party log and must keep secrets and user text out."

---

### DATA-4 Admin API: one static key, no rate limit, non-constant-time compare, no actor identity, returns full user text — High (confidence: high)
Where: `backend/src/app.ts:111` (`app.use('/v1', apiRateLimiter)`) vs `:138` (`app.use('/admin', adminRouter)` — outside `/v1`, so **no** limiter at all); `backend/src/middleware/admin.middleware.ts:13` (`key !== env.ADMIN_SECRET`); `backend/src/modules/admin/admin.router.ts:66` (`ACTOR = 'admin-key'`), `:528-550` (`GET /admin/feedback`, `/feedback/:id` return `FeedbackDoc` incl. `inputText`, `outputText`, `expectedText`, `suggestions`, `documentTitle`, `uid`, `anonId`), `:258-268` (`GET /admin/users?email=`), `:173-205` (`PATCH /users/:uid/tier` without `validate()`).
Actor → boundary: T1 → B1 → B5 (AC2, AC10)
What is wrong: A single shared secret in a header is the only control for reading every feedback record (user text, uid, e-mail look-ups), changing tiers/roles/limits, blocking users and rewriting `config/settings`. There is no per-admin credential, so `audit_log.actor` is always `'admin-key'`; there is no brute-force limit on `/admin/*` (the `/v1` limiter does not cover it, and `express-rate-limit` is not mounted in `admin.router.ts`); the comparison is a plain `!==` (timing side channel, impractical over the network but free to fix); the key travels in CORS-allowed browser requests (`app.ts:67`) and is captured by New Relic (DATA-3).
Why it matters / attack scenario: an attacker can hammer `GET /admin/config` at line speed with candidate keys; a leaked key (New Relic, a shell history, a curl in a doc — `DATA-MODEL.md:51-58` shows the literal usage) gives bulk export of all stored text via `GET /admin/feedback?limit=200` paged by `status`/`feature`, with no record of who did it.
Proof:
```ts
// app.ts
app.use('/v1', apiRateLimiter);   // :111
app.use('/admin', adminRouter);   // :138 — not under /v1
// admin.middleware.ts:13
if (!env.ADMIN_SECRET || key !== env.ADMIN_SECRET) return next(new AppError('UNAUTHORIZED', …, 401));
```
Jest (supertest, `ADMIN_SECRET` set): `admin.ratelimit.test.ts` — 101 × `GET /admin/config` with a wrong key within a minute: expect the last one to be 429. Today all 101 are 401.
How to fix:
```ts
// admin.router.ts
import rateLimit from 'express-rate-limit';
router.use(rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }));
router.use(adminMiddleware);
// admin.middleware.ts — constant-time + per-admin keys
import { timingSafeEqual, createHash } from 'crypto';
const keys = new Map(Object.entries(JSON.parse(env.ADMIN_KEYS_JSON ?? '{}')));   // { "tashi": "<sha256 hex>", … }
export function adminMiddleware(req, _res, next) {
  const given = createHash('sha256').update(String(req.headers['x-admin-key'] ?? '')).digest();
  for (const [name, hex] of keys) if (timingSafeEqual(given, Buffer.from(hex, 'hex'))) { req.admin = { name }; return next(); }
  return next(new AppError('UNAUTHORIZED', 'Invalid or missing admin key.', 401));
}
// admin.router.ts: replace ACTOR with req.admin.name in every auditRepository.record
```
Medium term: use Firebase ID tokens of users whose `users.role ∈ {admin, owner}` (the role already exists — `domain/access.ts:22`) instead of a header secret; add an IP allowlist via `ADMIN_IP_ALLOWLIST` on Heroku; redact `inputText`/`outputText` from `GET /admin/feedback` list and require `GET /admin/feedback/:id` (audited) for the text.
Test to add: the rate-limit test; `admin.audit.test.ts` asserting `actor` equals the key's name; `admin.feedback.redaction.test.ts` asserting the list omits text.
Standard: OWASP Top 10:2025 A07 (Authentication Failures) and A01 (Broken Access Control); ASVS V2.2.1 (anti-automation), V4.3.1 (admin interfaces), V7.2 (audit identifies the actor).
Variants: `PATCH /admin/users/:uid/tier` and `PATCH /admin/config` have no `validate()`; `expiresAt` (`:177`) is written unparsed into `users.tierExpiresAt` (`token-quota.repository.ts:148-152`) — a non-date string makes `new Date(x) < new Date()` false forever → a permanent premium that never expires. `GET /admin/feedback?limit=-1` → `Math.min(-1,200)` → `.slice(0,-1)` (fine); `GET /admin/audit?limit=-1` → Firestore `.limit(-1)` throws → 500.
PR-RULES mapping: no rule covers this — propose: "Every route mounted outside `/v1` must mount its own rate limiter, and every admin mutation must record a named actor."

---

### DATA-5 Mass sign-up (AC8): nothing but the global $10 AI budget stops 10 000 unverified accounts from each getting a free daily quota — Medium (confidence: high)
Where: `backend/src/modules/auth/auth.service.ts:18-62` (`login` verifies the Firebase ID token and upserts; `emailVerified` is stored at `:41` and never read), `backend/src/modules/user/user.router.ts:144` (only echoed), `backend/src/modules/auth/auth.router.ts:9` (only the `/v1` 60/min/IP limiter), `docs/design/SIGN_IN.md:38` ("Unverified accounts stay on the Free plan (upgrades require a verified email)" — no backend check exists; `admin.router.ts:173-205` sets any tier without looking at `emailVerified`), `backend/src/domain/plans.ts:40` (free = 5 000 words/day, 500 chars/request, 200 extras words), `backend/src/repositories/ai-usage.repository.ts:79-91,385` (`budgetLimitUsd ?? 10.00`, 5-minute cache), `backend/src/providers/ai/usage-tracking.provider.ts:181,218`. No App Check / Play Integrity / DeviceCheck anywhere (`grep -ri "appcheck\|play integrity\|devicecheck"` → 0 hits in backend/Web/Android/iOS). No disposable-e-mail check.
Actor → boundary: T1 → B1 (AC8, AC3)
What is wrong: The Firebase Web API key is public by design (`Web/landing/src/lib/firebase.ts:10`). Email+password sign-up is enabled (`SIGN_IN.md:5`). A script can call the Firebase REST `signUp` endpoint, take the returned ID token (with `email_verified: false`), `POST /v1/auth/login { firebaseToken }` and receive a 30-day refresh JWT and a fresh free quota. Per-IP limits are 60 requests/min on `/v1` and 20/min per uid, i.e. one IP can log in ~86 000 accounts per day; the per-account word quota is enforced only per uid (`word-quota.middleware.ts:53-54`).
Why it matters / attack scenario (quantified): free plan = 5 000 words/day ≈ 6 700 input tokens, ≈ 55 requests of 500 chars; per request add the system prompt (`token-estimator.ts` `SYSTEM_PROMPT_TOKENS`) ≈ 1 000 tokens → ≈ 60 k input + ≈ 7 k output tokens per account-day. On `gemini-2.5-flash-lite` (`ai.pricing.ts:18`: $0.10/$0.40 per M) that is ≈ $0.009/account/day; on the Tibetan chain (`deepseek-v4.1-flash`, $0.14/$0.42) ≈ $0.011. **10 000 accounts ≈ $90–110/day ≈ $3 000/month**, plus 200 extras words each on tone/translate/content. The `ai_usage` budget (`$10` default per provider) will trip first — at which point **every legitimate user gets `AI_BUDGET_EXCEEDED` 429 for the rest of the budget period**: the cost attack becomes a one-request-per-5-minutes denial of service that the attacker can keep alive from a handful of accounts. The shared Redis cache does not help (attacker varies the text). Firestore cost is negligible (≈ 6 writes per account).
Proof:
```ts
// auth.service.ts:36-44 — nothing is checked beyond signature validity
const saved = await userRepository.upsert({ uid: user.uid, email: user.email, name: user.name, photoUrl: user.picture,
  emailVerified: decodedToken.email_verified === true,
  signInProvider: decodedToken.firebase?.sign_in_provider ?? 'unknown', … });
const tokens = createTokenPair(user);   // :47 — issued regardless
```
Jest (mock `firebaseAuth.verifyIdToken` → `{ uid, email, email_verified: false, firebase: { sign_in_provider: 'password' } }`): `auth.unverified.test.ts` — expect `POST /v1/auth/login` to answer 403 `EMAIL_NOT_VERIFIED` (or a token whose later `POST /v1/grammar/check` is refused with `EMAIL_NOT_VERIFIED`). Today it answers 200 with tokens (the existing `auth.email.test.ts:43-46` asserts exactly that).
How to fix (layered, cheapest first):
1. `auth.service.ts`: `if (decodedToken.firebase?.sign_in_provider === 'password' && decodedToken.email_verified !== true) throw new AppError('EMAIL_NOT_VERIFIED', 'Verify your email to continue.', 403)` — or, to keep the designed "Continue without verifying" UX, issue the tokens but have `accessService` give unverified password accounts the **try** allowance (e.g. 300 words/day) until verified: in `access.service.ts:load` read `user.emailVerified`, and in `resolveAccess` cap `words` for `!emailVerified && signInProvider==='password'`.
2. Per-IP limiter on `/v1/auth/login` (e.g. 20/hour) and a per-IP cap on *new* accounts (count `isNew` per IP per day in memory; 10/day).
3. Firebase App Check: Web reCAPTCHA Enterprise / Android Play Integrity / iOS App Attest; clients send `X-Firebase-AppCheck`; backend `admin.appCheck().verifyToken()` on `/v1/auth/login` and `/v1/try/*` (soft-fail with a lower quota first).
4. Disposable-domain denylist on `email` at first login; Firebase console: enable e-mail enumeration protection and SMS-less "blocking functions" are optional.
5. Make the budget guard degrade gracefully: raise `budgetLimitUsd` to the real monthly budget and add a per-uid daily spend cap so one cohort cannot exhaust it.
Test to add: `auth.unverified.test.ts`; `auth.login.ratelimit.test.ts` (21st login from one IP in an hour → 429).
Standard: OWASP Top 10:2025 A07; ASVS V2.2.1/V2.2.2 (anti-automation, verified identity), V11.1 (business logic limits); OWASP Automated Threats OAT-019 (account creation).
Variants: `name` from the login DTO (`auth.schema.ts:7`) is stored unescaped (≤ 80 chars) and shown to admins — fine. The same unverified accounts can post `/v1/feedback` (20/min/IP) and `/v1/events` (60 batches × 50 events/min/IP) → ≈ 4.3 M BigQuery rows/day from one IP: BigQuery streaming inserts cost ≈ $0.01/200 MB, so ≈ $0.20/day, not a cost problem but a data-quality one (DATA-10).
PR-RULES mapping: no rule covers this — propose: "A new or changed sign-in path must state which signal (verified e-mail, App Check, IP cap) stops scripted account creation."

---

### DATA-6 Shared Redis cache stores user text and model output in clear at a third party for 6 h, including custom-voice writing samples — Medium (confidence: high)
Where: `backend/src/utils/cache.ts:38-43` (TTL 21 600 s), `:150-161` (key = `service:md5(JSON of params)`), `:203` (`setEx(key, ttl, JSON.stringify(value))`), `:69-88` (Upstash, TLS); callers `backend/src/modules/grammar/grammar.service.ts:128-134` (params `{text, language}`, value includes `original`, `corrected`, every correction), `humanize.service.ts:89-95` (params `{text, voice, voiceSample, language}`, `voiceSample` up to 1 500 chars of the user's own writing), `tone.service.ts:59-69`, `translation.service.ts:84-91`. No uid in key or value (shared across users, including anonymous `/v1/try/*` callers).
Actor → boundary: T3/T5 (Upstash account, Redis URL holder, anyone who can read a Redis dump) → B5 (AC5, AC10)
What is wrong: The A1 asset is written verbatim (`original` + `corrected`/`translated`/`versions`) to a managed Redis outside the Firebase project, with no encryption beyond TLS in transit, keyed by a hash that any client can recompute. The "6 h" figure appears only in the threat model and code; the privacy policy is off-repo (`Web/landing/src/lib/site.ts:23` → GitHub Pages) so the audit cannot confirm users are told. `cacheGet` returns the hit to **any** caller: the only secret is the text itself.
Why it matters / attack scenario: (1) A `REDIS_URL` leak (it is a GitHub secret copied to Heroku by `sync-heroku-config.yml`) gives `KEYS *` + `GET` over every text checked in the last 6 h. (2) Cache-probe oracle: an attacker who suspects a specific text was checked (a leaked draft, a message) sends it to `/v1/try/grammar`; a hit returns in ~10 ms with `meta.processingTimeMs` from the original call instead of ~2 s — confirming someone checked exactly that text recently. (3) Custom-voice humanize puts a user's personal writing sample into the key material and the value.
Proof:
```ts
// cache.ts:150-161
const hash = crypto.createHash('md5').update(JSON.stringify(sortedParams)).digest('hex');
return `${service}:${hash}`;
// grammar.service.ts:128-131
const cacheParams = { text: sanitizedText, language: detectedLang };
// the cached value is the whole GrammarResult: { original: sanitizedText, corrected, corrections[...] , meta }
```
Jest (existing `cache.test.ts` mocks redis): `cache.privacy.test.ts` — after `grammarService.check(text)`, inspect the value passed to `setEx` and assert it contains no `original` field and that the key is not `md5(JSON)` of the raw text but an HMAC with a server secret; today both fail.
How to fix:
1. Don't cache `original`/input text in the value: cache `{ corrected, corrections, meta }` and re-attach `original` from the request on the way out (clients already hold it). For humanize custom voice, skip the cache entirely when `voice === 'custom'` (sample is user-specific; hit rate ≈ 0 anyway).
2. Key = `service:v2:` + `crypto.createHmac('sha256', env.CACHE_KEY_SECRET).update(JSON.stringify(sortedParams)).digest('hex')` so a Redis dump cannot be joined to a text without the secret; drop MD5.
3. Shorter TTL for signed-in users' text (e.g. 1 h) and keep 6 h only for `/v1/try/*`; or encrypt values with AES-256-GCM under a Heroku-only key (values are small).
4. Return `meta.processingTimeMs` freshly (or `cached: true`) so the oracle is explicit rather than a side channel; rate-limit `/v1/try/*` already caps probing at 5/day/IP.
5. State the cache and its retention in the privacy policy.
Test to add: the test above; `cache.test.ts` case "custom voice is never cached".
Standard: GDPR art. 28 (processor) / art. 32 (security of processing); ASVS V8.1.1 (sensitive data not cached), V8.3.6; OWASP Top 10:2025 A02 (Security Misconfiguration) / A04 (Cryptographic Failures) for MD5.
Variants: The in-process `pendingRequests` map (`cache.ts:30,271-285`) also dedupes across users — harmless. `cacheGet` logs the key on failure (`:183`) — key is a hash, fine. If Redis is down the cache is bypassed (`:126-128`), so correctness never depends on it.
PR-RULES mapping: no rule covers this — propose: "Anything written to Redis/BigQuery/third-party stores must be listed in the `## Where user text lives` table with its TTL."

---

### DATA-7 Firestore rules are not in the repo, untested, and the Android app ships the Firestore client SDK — Medium (confidence: high that it is unverifiable; low that rules are actually open)
Where: repo-wide: no `firestore.rules`, `firebase.json`, `storage.rules`, `firestore.indexes.json`, `.firebaserc`; no `@firebase/rules-unit-testing` anywhere; the only statement is prose: `docs/architecture/DATA-MODEL.md:84` ("Firestore security rules: deny all client access"). `Android/.../di/AppModule.kt:40-41` provides `FirebaseFirestore.getInstance()`; `.../data/repository/AuthRepositoryImpl.kt:18,91-92` uses it only for `clearPersistence()/terminate()`. Web and iOS do not import Firestore.
Actor → boundary: T2 → B5 (AC13)
What is wrong: The claim that clients cannot read `users/*` (e-mail, role, fcmToken), `feedback/*` (text) or `user_profiles/*` rests on a console setting nobody can review, diff or test in CI. Firebase projects created from the console default to the test-mode rule (`allow read, write: if request.time < <30 days>`) or to locked mode; nothing in this repo records which. The Android app carries a working Firestore client with the project's `google-services.json`, so if the rules are (or ever become) permissive, `db.collection("feedback").get()` from any modified APK dumps every user's text.
Why it matters / attack scenario: this is the single highest-impact "unknown": permissive rules = full A5 disclosure and write access to `users.role`/`tier`. Being unverifiable, the audit must treat it as PLAUSIBLE until a rules file + emulator test exists.
Proof: `find . -name firestore.rules -not -path '*/node_modules/*'` → nothing; `grep -rn rules_version` → nothing.
How to fix:
```
# firestore.rules (repo root) — the backend uses the admin SDK, which bypasses rules
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} { allow read, write: if false; }
  }
}
# firebase.json
{ "firestore": { "rules": "firestore.rules" } }
```
Deploy with `firebase deploy --only firestore:rules` from CI (new workflow, needs a `FIREBASE_TOKEN`/service-account secret), and add `backend/tests/rules/firestore.rules.test.ts` using `@firebase/rules-unit-testing` against the emulator: `assertFails(getDoc(doc(authedDb('u1'), 'users/u1')))`, `assertFails(getDoc(doc(unauthedDb(), 'feedback/x')))`, `assertFails(setDoc(doc(authedDb('u1'),'users/u1'), { role: 'admin' }))`. Remove the Firestore dependency from Android (`clearPersistence` is pointless when the app never reads Firestore) so the attack surface is gone regardless of rules.
Test to add: the three emulator assertions above, run in `deploy-backend.yml` PR job with `firebase emulators:exec`.
Standard: ASVS V1.4.4 / V4.1.1 (access control enforced at a trusted layer, verified); OWASP Top 10:2025 A01; Firebase security checklist.
Variants: Cloud Storage and Realtime Database rules are equally unknown (no evidence either product is used).
PR-RULES mapping: no rule covers this — propose: "Firestore/Storage rules live in the repo and are deployed only by CI; a PR may not claim a console setting as a control."

---

### DATA-8 Android keeps document text in plain `SharedPreferences` and ships it to Google cloud backup; iOS and Web keep text in unprotected local stores — Medium (confidence: high)
Where: `Android/.../data/local/AppPreferences.kt:38,103-114` (`cached_documents` = `List<Document>` JSON incl. content, in `getSharedPreferences`, not encrypted; contrast `TokenManager.kt:5-12` which uses `EncryptedSharedPreferences`); `Android/.../AndroidManifest.xml:19-21` (`allowBackup="true"`, `dataExtractionRules`/`fullBackupContent` point at files that are **empty templates**: `res/xml/backup_rules.xml`, `res/xml/data_extraction_rules.xml`); `iOS/Packages/YiglyCore/Sources/YiglyCore/History/HistoryStore.swift:33-66` (100 entries × 2 000 chars of input **and** output in App-Group `UserDefaults`, `saveHistory` default `true` at `KeyboardSettings.swift:35`, no `NSFileProtection` setting found); `Web/landing/src/components/editor/useDocuments.ts:21,46` (`yigly.draft` = whole TipTap doc in `localStorage`), `useReview.ts:60-89` (`yigly.reviewCache.v1`, up to 400 paragraph results), `HumanizePanel.tsx:53,153` (custom-voice sample in `localStorage`).
Actor → boundary: T7 → B7 (AC14, AC10)
What is wrong: With `allowBackup="true"` and no exclusion rules, Android Auto Backup (API 23+) and device-to-device transfer copy the app's `shared_prefs/` directory — including every cached document and the custom-voice sample — to the user's Google Drive backup and to a new device, outside the user's visible control and outside any deletion path (DATA-1). On iOS the keyboard's history store is a plist in the App Group container; the keyboard extension needs Full Access to call the API, and the plist is readable by the host app and included in encrypted iCloud/iTunes backups (acceptable) but has no data-protection class declared. On the web, `localStorage` is readable by any XSS on the origin and persists after sign-out unless cleared (not checked here — the sign-out path is the auth surface's job).
Why it matters / attack scenario: a user who thought "Delete account"/"Sign out" removed their writing still has it in a Google backup restored onto the next phone; `adb backup`/rooted extraction gets it from `shared_prefs/*.xml` in clear. The iOS history quietly keeps 100 of the user's most recent messages (typed in other apps via the keyboard) for ever, on by default.
Proof:
```kotlin
// AppPreferences.kt:112-114
else prefs.edit().putString(KEY_CACHED_DOCUMENTS, gson.toJson(value)).apply()
// AndroidManifest.xml:19-21
android:allowBackup="true" android:dataExtractionRules="@xml/data_extraction_rules" android:fullBackupContent="@xml/backup_rules"
// backup_rules.xml — body is a comment only; nothing excluded
```
Android unit test: `AppPreferencesBackupTest` — parse `backup_rules.xml`/`data_extraction_rules.xml` and assert an `<exclude domain="sharedpref" path="<prefs file>.xml"/>` exists for the prefs file that holds `cached_documents` (and for the Encrypted prefs file, which must never be restored to another device anyway).
How to fix: (Android) either `android:allowBackup="false"`, or keep backup and add to both XML files `<exclude domain="sharedpref" path="yigly_prefs.xml"/>` (the actual prefs name) and `<exclude domain="sharedpref" path="<encrypted prefs>.xml"/>`; move `cached_documents` to `EncryptedSharedPreferences` or drop the cache (documents are one API call away); clear it on sign-out. (iOS) set `saveHistory` default to `false` or add a retention cap (e.g. 7 days) and show the setting during keyboard onboarding; write the store file with `.completeUntilFirstUserAuthentication`. (Web) clear `yigly.draft`, `yigly.reviewCache.v1` and the voice sample on sign-out; consider `sessionStorage` for the review cache.
Test to add: the Android resource test; iOS `HistoryStoreTests` "entries older than retention are dropped on record()".
Standard: ASVS V8.2.2 / V8.3.4 (client-side storage of sensitive data), OWASP MASVS-STORAGE-1/2; Google Play Data safety (data "collected" vs "stored").
Variants: `cached_quota`, `cached_profile` (age group, country) are in the same unencrypted prefs; Desktop `settings.rs:18-36` stores `UserInfo{uid,email,name}` + `anon_id` in a plain JSON file (no text — `session.rs:26` undo history is memory-only).
PR-RULES mapping: no rule covers this — propose: "Any new client-side store of user text names its file, encryption, backup exclusion and the sign-out/delete path that clears it."

---

### DATA-9 Client-controlled `X-Request-ID` is trusted end-to-end: request-meta poisoning, BigQuery join poisoning, and an unbounded in-memory key — Low (confidence: high)
Where: `backend/src/middleware/request-id.middleware.ts:31` (`req.id = header || uuid`, no validation); `backend/src/middleware/analytics.middleware.ts:60-62` (`requestMeta.remember(req.id, …)` on every successful AI call); `backend/src/analytics/request-meta.ts:20-31` (`Map` keyed by the raw id, 20 000 entries, 2 h); `backend/src/modules/feedback/feedback.router.ts:51-52`; `backend/src/modules/events/events.router.ts:66`; `Web/landing/src/lib/api-client.ts:105,151` (the web client sets it by design).
Actor → boundary: T2 → B1 → B5 (AC10)
What is wrong: Any client picks any string (up to Node's 16 KB header limit). Effects: (a) `requestMeta.remember` does `store.delete(id); store.set(id, …)`, so user A can overwrite the stored model/provider/language of user B's request id if they learn it (ids are in response headers; the web client generates them client-side, so they are guessable only if non-random) — B's later feedback then records A's metadata (`known.uid === uid` fails → falls back to client values, so impact is attribution noise only); (b) BigQuery `events.request_id` and `feedback.request_id` can be set to collide with other users' rows, corrupting the join the analytics design relies on; (c) memory: 20 000 × 16 KB keys ≈ 320 MB on a 512 MB Eco dyno — needs 20 000 successful AI calls (20/min/uid → ~17 h with one account, minutes with the DATA-5 cohort).
Proof:
```ts
// request-id.middleware.ts:31
const requestId = (req.headers['x-request-id'] as string) || uuidv4();
// request-meta.ts:27-31
store.delete(requestId); store.set(requestId, { meta, expiresAt: … });
```
Jest: `request-id.test.ts` — send `X-Request-ID: 'a'.repeat(5000)` and `'../x y'`; expect `res.headers['x-request-id']` to be a fresh UUID.
How to fix: `const given = req.headers['x-request-id']; req.id = typeof given === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(given) ? given : uuidv4();`. Keep the client-generated id (it is needed for feedback) but namespace the in-memory key by uid (`${uid ?? 'anon'}:${id}`) so one user cannot overwrite another's entry.
Test to add: the jest test; `request-meta.test.ts` "same id from two uids does not collide".
Standard: ASVS V5.1.3 (input validation of headers); OWASP Top 10:2025 A03.
Variants: `res.setHeader('X-Request-ID', requestId)` with CR/LF would throw inside Node (500, no injection). `feedback.schema.ts:11` caps `requestId` at 64 chars on the feedback side only.
PR-RULES mapping: no rule covers this — propose: "Any header the server echoes or stores is validated with an explicit pattern and length."

---

### DATA-10 Analytics: consent-off and under-18 events are still pseudonymously linkable; the clients never stop sending; `props` can carry text — Low (confidence: high)
Where: `backend/src/analytics/user-context.ts:29-36` (consent only nulls `user_id`, `age_group`, `country`; `role`, `tier`, `group_id` kept), `backend/src/modules/events/events.router.ts:58-68` (`anon_id`, `session_id`, `device_model`, `os_version`, `locale`, `screen` always stored), `events.schema.ts:7-10` (`props`: ≤ 20 keys × ≤ 200-char strings, any content), `docs/design/FEEDBACK-AND-TRACKING.md:128,133` ("anonId … kept across sign-in and sign-out", "Consent: send events regardless"); `Web/landing/src/lib/analytics.ts` and `Android/.../data/analytics/Analytics.kt` contain no consent check (grep `consent` → 0 hits). IP is **not** stored (good: no `req.ip` in analytics code).
Actor → boundary: — (data subject) → B5 (AC10)
What is wrong: Because `anon_id` is a permanent per-install UUID that is also present on every event written **with** `user_id` while consent was on (or before an under-18 profile was saved — the first sign-up events are written before the age screen, `eventUserContext` returns `consent: true` when there is no profile yet, `user-context.ts:29`), a one-line SQL join (`SELECT DISTINCT user_id FROM events WHERE anon_id = @a AND user_id IS NOT NULL`) re-identifies every "anonymous" row. Under-18 users therefore get the same tracking as adults, minus one column. `props` has no content rule: a client (or a future developer) can put 4 KB of text per event into BigQuery with the server none the wiser — the "Never" in the storage table is enforced by convention, not code.
Proof:
```ts
// user-context.ts:47-51
export async function userFields(uid) { … return { ...fields, user_id: consent ? uid : null }; }
// events.router.ts:58 — always
anon_id: batch.anonId ?? null,
```
Jest: `events.consent.test.ts` — with a profile `{ ageGroup: 'under_18' }`, post a batch with `anonId`; assert the tracked row has `anon_id === null` and `session_id === null`. Today both are kept.
How to fix: when `consent === false`, also null `anon_id`, `session_id`, `device_model`, `os_version` (keep `platform`, `app_version`, `screen`, `event`); rotate `anon_id` on sign-out in the clients; have the clients stop sending **client** events when the profile says consent off (server events remain anonymised); and in `events.schema.ts` restrict string props to `/^[\w.:\/-]{1,64}$/` (identifiers, not prose) or to an allowlist per event derived from the taxonomy table in `FEEDBACK-AND-TRACKING.md`.
Test to add: the jest test; a schema test that `props: { note: 'some sentence with spaces' }` is rejected.
Standard: GDPR art. 4(5) pseudonymisation vs art. 4(1) identifiability, art. 8 (children), art. 25 (data protection by design); ASVS V8.3.
Variants: `api_request` events carry `text_chars` and `request_id` for every AI call with `user_id` when consent is on — fine; `error_shown` client events could carry server error messages in `props` (≤ 200 chars) — those never include text today.
PR-RULES mapping: no rule covers this — propose: "A new analytics event or prop is added to the taxonomy table first and must be an identifier, count or enum — never prose."

---

### DATA-11 No retention policy or TTL anywhere; feedback text, audit log and BigQuery grow for ever; the privacy policy is off-repo and cannot be checked against the providers that see the text — Low (confidence: high)
Where: `backend/src/repositories/feedback.repository.ts` (no delete/TTL), `audit.repository.ts` (append-only), `backend/src/analytics/bigquery.sink.ts:143-148` (partitioned by day, no `expirationMs`), `backend/src/analytics/request-meta.ts:20` (2 h in memory, no text — fine), `backend/src/config/models.ts:52-146` (providers: openai, gemini, anthropic, openrouter → `inclusionai/ling-3.0-flash`, `deepseek/deepseek-v4*-flash`, `tencent/hy3` hosted by Novita/DeepInfra/Tencent per `ai.pricing.ts:24-29`), LanguageTool (`grammar.service.ts:105-107`); privacy policy URL `Web/landing/src/lib/site.ts:23`, `iOS/App/MainTabView.swift:27` (external GitHub Pages — not in this repo).
Actor → boundary: — → B2/B5 (AC10)
What is wrong: The only retention statements in code are Redis 6 h and request-meta 2 h. Everything else is "until someone deletes it", and nobody can (DATA-1). The text leaves the Firebase project to **up to six** processors (OpenAI, Google Gemini, Anthropic, OpenRouter + its upstream hosts Novita/DeepInfra/Tencent, LanguageTool) depending on language and fallback order, each with its own retention (OpenAI API 30-day abuse logs; Gemini API paid tier no-training/limited retention; OpenRouter passes prompts to third-party hosts whose policies vary and may be outside the EU/US). Whether the published policy names them cannot be verified from the repo.
Proof: `grep -rn "expirationMs\|ttl\|retention" backend/src/analytics backend/src/repositories` → only the Redis TTL constant.
How to fix: (1) BigQuery: `timePartitioning: { type: 'DAY', field: 'ts', expirationMs: 400 * 86_400_000 }` for events; for `feedback` keep rows but null the text columns after 180 d via a scheduled query. (2) Firestore: add `textExpiresAt` to `feedback` and enable a Firestore TTL policy on it (console or `gcloud firestore fields ttls update`), with a job that strips text instead of deleting the verdict. (3) `audit_log`: 2-year TTL. (4) Move the privacy policy source into the repo (`Web/landing/src/app/privacy/page.tsx`) with the processor list generated from `config/models.ts`, and state: cache 6 h, feedback text 180 d, analytics 13 months, account data until deletion + 30 d.
Test to add: `bigquery.sink.test.ts` asserting `createTable` is called with `expirationMs`; a doc-lint that `docs/privacy/PROVIDERS.md` lists every `provider:` in `models.ts`.
Standard: GDPR art. 5(1)(e), art. 13(2)(a) (retention period must be stated), art. 13(1)(e)/(f) (recipients, transfers); ASVS V8.3.5.
Variants: `ai_usage/{provider}` holds counts only; `user_token_quotas.daily.*` and `user_word_usage.days.*` accumulate a field per day forever (document growth, not privacy).
PR-RULES mapping: no rule covers this — propose: "A PR that adds an LLM provider or model updates the processor list the privacy policy is built from."

---

### DATA-12 `fcmToken` is accepted unbounded and unvalidated on login — Low (confidence: high)
Where: `backend/src/modules/auth/auth.schema.ts:5` (`fcmToken: z.string().optional()` — no `max`), `auth.service.ts:43`, `user.repository.ts:20-24` (written into `users/{uid}` on every login). No code sends pushes (`grep messaging()|sendToDevice` → 0), so today it is dormant.
Actor → boundary: T2 → B1 → B5
What is wrong: A user can store any string up to the 1 MB JSON body limit in their own `users` doc. Firestore rejects documents > 1 MiB, so a 1 MB token makes every subsequent `/v1/auth/login` for that uid fail with a 500 (self-DoS only), and a 900 KB token makes every `userRepository.getById`/`accessService.load` read 900 KB (slower, costlier). Ownership is correct: the token is only ever written to the caller's own document, so a user cannot set someone else's token — but they can set someone else's *device's* token on their own account, which only matters once push is implemented (notifications meant for the attacker's account would be delivered to the victim's device — spam, not disclosure).
Proof: `fcmToken: z.string().optional(),` (no length/pattern).
How to fix: `fcmToken: z.string().regex(/^[A-Za-z0-9_:-]{20,400}$/).optional()`; when pushes arrive, verify the token with `admin.messaging().send({ token, data: {} }, true /* dryRun */)` before storing, and move to the planned `devices` collection.
Test to add: `auth.schema.test.ts` — 500 KB token → 422.
Standard: ASVS V5.1.3/V5.1.4 (length and format validation).
Variants: `name` ≤ 80 chars is fine; `firebaseToken` itself has no max (Firebase ID tokens are ~1 KB; a 1 MB one just fails `verifyIdToken` → 401).
PR-RULES mapping: no rule covers this — propose: "Every `z.string()` in a request schema has a `max`."

---

### DATA-13 Firestore path characters and query-string numbers from users reach the SDK unchecked (500s, no escape) — Info (confidence: high)
Where: `backend/src/modules/document/document.controller.ts:20,50,61,74` (`req.params.id` → `docsRef(uid).doc(docId)`); `backend/src/modules/admin/admin.router.ts:505,536` (`Math.min(Number(req.query.limit) || 50, 200)`); `admin.router.ts:157-165` etc. (`req.params.uid` → `.doc(uid)`).
Actor → boundary: T2 → B1 → B5 (AC7)
What is wrong / why it is only Info: Express decodes `%2F`, so `GET /v1/documents/a%2Fb` becomes `.doc('a/b')` → `users/<uid>/documents/a/b` has an odd segment count → the SDK throws → generic 500. `a%2Fb%2Fc` is a *valid* nested path `users/<uid>/documents/a/b/c` → still under the caller's own `users/{uid}` prefix, so **no cross-user access is possible**; `..` and `.` are rejected by the SDK; `__name__` is not special in `doc()`. `Number('-5')||50` → `-5` → `feedback.list` slices fine, `audit.list` → `.limit(-5)` throws → 500. Nothing is reachable beyond the caller's own prefix; the cost is noise in the error collector (DATA-3 variant).
How to fix: `const docId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).parse(req.params.id)` via a small `validateParams` middleware; `limit: z.coerce.number().int().min(1).max(200).default(50)` for admin queries.
Test to add: `document.api.test.ts` — `GET /v1/documents/a%2Fb` → 400, and the mocked `doc()` is never called with a slash.
Standard: ASVS V5.1.3.
PR-RULES mapping: no rule covers this — propose (same as DATA-12).

---

## Answers to checklist items 1-10

**1. IDOR / ownership — no issue found.** `documents`: the uid is in the *path*, not a filter — `document.repository.ts:9-11` `firestoreDb.collection('users').doc(uid).collection('documents')`, and every controller takes `uid = req.user!.uid` from the verified JWT (`document.controller.ts:8,19,30,49,61,72`); `getById/update/delete/incrementCorrections` all go through `docsRef(uid).doc(docId)`, so user A asking for B's id gets 404/`NOT_FOUND` (update on a missing doc throws → 500, still no access). `feedback`: user routes are write-only (`POST /v1/feedback`); reads are admin-only (`admin.router.ts:528-560` behind `adminMiddleware`), so there is no per-user read to IDOR. `user_profiles`, `user_word_usage`, `user_token_quotas`, `user_limit_overrides`, `blocked_users`: every user-facing access is `.doc(req.user.uid)` (`user.router.ts:45-46,98,124-129,158,173`; `word-quota.middleware.ts:53,75`; `access.service.ts:31,40`). `groups`: users cannot read or join groups — membership is set only by `userRepository.setAccess` from admin routes (`admin.router.ts:437-495`). The one cross-user read is `feedback.router.ts:51-52` (request metadata of an anonymous try request can be borrowed) — metadata only, no text.

**2. Client-set privilege — no issue found on user routes; one gap on admin routes.** Every `/v1` body that reaches a repository goes through `validate()` with `z.object()` (strips unknown keys) and the sensitive ones are `.strict()`: `profile.schema.ts:16-52` (no `role/tier/plan/groupId/uid`; `consent` is user-owned by design), `feedback.schema.ts:7-59` (`platform` enum, `uid` is never read from the body — `feedback.router.ts:47` uses the token), `events.schema.ts:24-36`, `document.schema.ts`, `auth.schema.ts` (`name`, `fcmToken` only — written to the caller's own doc, `user.repository.ts:14-25`, and `role: 'user'` is set server-side on create, `:24`; on update the spread `...fields` contains only `uid,email,name,photoUrl,emailVerified,signInProvider,fcmToken`, all server-derived except `name`/`fcmToken`). Routes **without** `validate()`: `GET`s and `DELETE /v1/documents/:id` (no body), `POST /v1/auth/logout` (no body), and in admin: `PATCH /admin/config` (uses `validateConfig`, `config.repository.ts:54-192` — custom), `PATCH /admin/ai-usage/:provider/budget`, `PATCH /admin/users/:uid/tier` (manual `tier` check, `expiresAt` unvalidated → DATA-4 variant), `POST/DELETE /admin/users/:uid/block`. `userRepository.upsert` never accepts `role`, `tier`, `groupId` from the login DTO. `fcmToken`: a user can only set their own doc's token (see DATA-12).

**3. Firestore rules — finding DATA-7.** Absent from the repo; no test or script asserts clients are denied; Android still links the Firestore SDK. Proposed `firestore.rules` deny-all + `firebase.json` + emulator test above.

**4. Firestore injection — Info only (DATA-13).** All document ids/paths built from user input stay under the caller's own `users/{uid}` prefix; `where('email','==', userInput)` (`user.repository.ts:34,39`) is a parameterised equality on an admin route; there is no `orderBy`/`FieldPath` from input (`feedback.repository.ts:33` orders by a constant; filters are applied in memory after a 1 000-doc scan — a cost smell, not security); `Number(req.query.limit)` NaN → 50, negative → 500 on the audit route. No `__name__`/`..` escape.

**5. Redis — finding DATA-6.** Key = `service:md5(JSON{text,…})` (`cache.ts:150-161`); value = full result including `original` text and model output; 6 h for all four services (`:38-43`, `humanize` falls to the default 21 600 s at `:202`); shared across all users and anonymous try callers; no uid in key or value; no eviction policy set in code (Upstash default `noeviction`/`volatile-lru` applies); not bypassed for paid users; keys are hashes (no PII in keys or in the `Cache get failed` log line). Custom-voice `voiceSample` is in the key material and the cached prompt result.

**6. Retention — finding DATA-11 and the table below.** Redis 6 h; `users/{uid}/documents` until the user deletes (and nothing deletes them when the account goes — DATA-1); `feedback` forever with `inputText/outputText/expectedText/suggestions`; BigQuery `analytics.feedback` forever (same text) and `analytics.events` forever (no text, `text_chars` only); `request-meta` 2 h / 20 000 entries, no text; New Relic — no text unless `NODE_ENV=development` on a deployed dyno or an unhandled error in non-production (DATA-3); Heroku logs — verified: `logger.ts:19-25` is `silent` unless `NODE_ENV==='development'`, and `grep console.` in `backend/src` only hits `config/env.ts` startup warnings (no user data), `lifecycleLog` prints constants only; LLM providers — six processors per `models.ts`/`ai.pricing.ts`, each with its own retention; the published privacy copy is outside the repo so the comparison cannot be made here.

**7. Deletion — finding DATA-1.** No endpoint, no cascade, no `deletedAt`, no BigQuery deletion, no Firebase Auth user deletion; blocked users keep all data and can still use `/v1/user/*` (no `blocklistMiddleware` on `user.router.ts`) and refresh tokens.

**8. Sign-up abuse — finding DATA-5.** Nothing stops it except the `$10` global AI budget (`ai-usage.repository.ts:79-91`), which converts the attack into an outage for everyone. `email_verified` is stored (`auth.service.ts:41`) but enforced nowhere (`grep emailVerified backend/src` → only the write and the `/me` echo); the design's "unverified accounts stay on Free" has no backend code. No App Check / Play Integrity / DeviceCheck; no per-IP cap on `/v1/auth/login` beyond the shared 60/min; `TRY_*` limits (`env.ts:61-62`) apply only to `/v1/try`. ≈ $0.01/account/day → 10 000 accounts ≈ $90–110/day.

**9. Analytics consent — finding DATA-10.** `userFields`/`eventUserContext` (`user-context.ts:22-52`) null `user_id`, `age_group`, `country` when `consent.analytics === false`; under-18 defaults to `false` (`profile.ts:69-76`, `profile.repository.ts:41-44`) but a user with no profile yet is treated as consenting (`user-context.ts:29`), so sign-up and first-session events are identified before the age is known; `anon_id`/`session_id`/`device_model` are kept, and the same `anon_id` is used before and after sign-in and across consent changes → linkable. IP is not stored. `props`: ≤ 20 keys, ≤ 40-char keys, ≤ 200-char string values, no content rule → a client can put text in (`events.schema.ts:7-10`). Feedback ignores consent entirely for the text (DATA-2).

**10. Admin data exposure — finding DATA-4.** `GET /admin/feedback` and `/admin/feedback/:id` return the full `FeedbackDoc` with text; the only control is a static `X-Admin-Key` compared with `!==`, no rate limit (the router is mounted outside `/v1`), audit actor is the constant `'admin-key'`, and the key is likely captured by New Relic (DATA-3). Fix: per-admin hashed keys or Firebase-role auth, rate limit, IP allowlist, redact text from the list endpoint.

## Where user text lives

| Place | What | Retention | Who can read | Deletion path |
|---|---|---|---|---|
| Firestore `users/{uid}/documents/{id}` (`document.repository.ts`) | `title`, `content` ≤ 50 k chars, `richContent` ≤ 400 k, `preview` 100 chars | Until the user deletes the document | Backend (admin SDK); clients only if console rules allow (DATA-7) | `DELETE /v1/documents/:id`; **not** removed with the account (DATA-1) |
| Firestore `feedback/{id}` (`feedback.repository.ts`) | `inputText` ≤ 10 k, `outputText` ≤ 20 k, `expectedText` ≤ 20 k, `suggestions[200]`, `comment`, `documentTitle`, `uid`, `anonId` | Forever | Anyone with `ADMIN_SECRET` (`GET /admin/feedback`) | None |
| Firestore `user_profiles/{uid}.preferences.voiceSample` (`profile.schema.ts:38`) | ≤ 1 500 chars of the user's own writing | Until overwritten | Backend; admin `GET /admin/users/:uid` | `PUT /v1/user/profile` can blank it; not removed with the account |
| BigQuery `analytics.feedback` (`bigquery.sink.ts:40-72`) | same text columns as `feedback`, `anon_id`, `request_id`, `document_id/title` | Forever (no partition expiry) | GCP project viewers | None (no DML) |
| BigQuery `analytics.events` | **no text**; `text_chars`, language, model, `user_id` (consent), `anon_id`, device fields, free-form `props` | Forever | GCP project viewers | None |
| Upstash Redis (`cache.ts`) | full input text and full model output per request (`original`, `corrected`/`translated`/versions), custom-voice sample | 6 h | Anyone with `REDIS_URL`; any client who knows the exact text (cache hit) | Expires |
| Backend memory `request-meta.ts` | **no text**; model/provider/languages per request id, uid | 2 h / 20 000 entries / restart | Process only | Expires |
| Backend memory `analytics.service.ts` queue | event rows (no text) up to 10 000 | ≤ 5 s | Process only | Flushed |
| LLM providers (OpenAI, Gemini, Anthropic, OpenRouter → Novita/DeepInfra/Tencent, LanguageTool) | prompt = user text; completion | Provider policy (OpenAI API ≈ 30 d abuse logs; others vary; OpenRouter upstream hosts unspecified) | Provider | Provider policy only |
| New Relic (`newrelic.js`) | headers incl. `X-Admin-Key`, URIs incl. `?email=`, error messages (uids in Firestore paths); request body only when a non-production `NODE_ENV` logs it | 8–30 d+ | New Relic account users | NR retention |
| Heroku logs | nothing from the app in production (`logger.ts` silent, `lifecycleLog` constants) | Heroku 1 500 lines | Heroku collaborators | — |
| Web `localStorage` (`useDocuments.ts`, `useReview.ts`, `HumanizePanel.tsx`) | current draft (TipTap JSON), review cache ≤ 400 paragraphs with results, voice sample, JWTs | Until cleared | Any script on the origin; the browser profile | Not cleared on account deletion |
| Android `SharedPreferences` (`AppPreferences.kt:38`) | `cached_documents` (full content), quota, profile | Until sign-out/overwrite; **backed up to Google** (`allowBackup=true`, empty rules) | Rooted device, `adb backup`, Google backup | Sign-out clears? (not verified); backups persist |
| iOS App-Group `UserDefaults` (`HistoryStore.swift`) | last 100 keyboard requests, input+output ≤ 2 000 chars each, on by default | Until the user turns history off / clears | App + keyboard extension; device backups | `clear()` in Settings only |
| Desktop (`settings.rs`, `session.rs`) | no text on disk (uid/email/name/anon_id in `settings.json`); undo history in memory (20) | process | — | — |

## Rejected candidates

- **Documents IDOR via `richContent` or `userId` in the body** — `document.schema.ts` strips unknown keys and the controller sets `userId: uid` itself (`document.controller.ts:39`); `update` passes the parsed DTO only (`:51-52`). Not exploitable.
- **`optionalUid` accepting a refresh token as an access token** — `verifyAccessToken` and `verifyRefreshToken` share secret/issuer/audience (`jwt.ts:21-33`) and `optionalUid`/`authMiddleware` do not check `type !== 'refresh'`, so a refresh JWT *is* accepted as a bearer token. This is real but belongs to the auth surface (tokens), not data; flagged for the auth reviewer.
- **Quota double-spend via the 5 s `quotaCache` (`token-quota.middleware.ts:96-126`)** — the legacy token middleware is no longer mounted on the AI routes (`grammar.router.ts:19,32` use `wordQuota`); the word quota writes on `finish` and tolerates one over-limit request by design. Cost surface, not data.
- **`feedback.list` filters in memory after scanning 1 000 docs** — cost/latency, not a security defect.
- **Firestore `users.email` case handling (`user.repository.ts:31-43`)** — two equality queries; no injection (parameterised), admin-only.
- **`blocklistMiddleware` fail-open** — availability trade-off documented in code; a Firestore outage already breaks everything else.
- **BigQuery credentials = Firestore service account (`bigquery.sink.ts:74-84`)** — one key for both is a least-privilege smell for the infra surface, not a data-handling defect here.
- **MD5 in cache keys as a collision risk** — collisions need chosen-prefix work on JSON-encoded text; not practical for serving a wrong cached answer. Only mentioned as hygiene in DATA-6.
- **`props` JSON stringified twice (`bigquery.sink.ts:169`)** — correctness, not security.
- **Express `trust proxy: 1` with Heroku's router** — correct for one hop; rate-limit keys see the real client IP. (Not re-verified against Heroku's current header behaviour; out of this surface.)
