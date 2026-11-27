# Money and limits audit — 2026-11-27 (main 3fce69ba)

Area: COST. What we pay AI providers, what users may use, rate limits, plans, BigQuery.
Read-only review. Nothing was run against production. Paths are relative to the repo root.

How to read the money numbers: they are rough. They use the prices in
`backend/src/providers/ai/ai.pricing.ts` and the per-check costs written in
`backend/src/config/models.ts` (Tibetan: about $0.16 to $0.23 per 1,000 checks; English primary model
about 8 times cheaper than Gemini). Real prompt sizes were not measured.

Production facts used (from `production-facts.md`): `REDIS_URL` and `CACHE_KEY_SECRET` are not set, one
Eco dyno, `AI_PROVIDER=gemini`, `OPENROUTER_API_KEY` set, all rate-limit variables at their defaults,
`ANALYTICS_SINK=bigquery`, `SAFETY_SINK` not set.

---

## Findings

### MONEY-1 — The AI budget is a lifetime total per provider that never resets; when it is reached every AI call to that provider stops, the fallback provider is not tried, and no alert fires
- Severity: High
- Status: CONFIRMED for the mechanism. PLAUSIBLE for "it will hit production": the current values of
  `ai_usage/{gemini,openrouter}.budgetConsumedUsd` and `budgetLimitUsd` in Firestore were not read.
- Where:
  - `backend/src/repositories/ai-usage.repository.ts:59-92` (check), `:99-120` (only ever increments), `:140-148` (the only way to change the limit)
  - `backend/src/repositories/config.repository.ts:384-387` (default limit is a hard-coded `10.00`)
  - `backend/src/providers/ai/usage-tracking.provider.ts:181` and `:218` (checked before every call)
  - `backend/src/utils/ai-executor.ts:136-138`, `:270` (budget error stops the whole chain), `:416-418`, `:471` (budget error is not reported as a failure)
  - `backend/src/middleware/server-events.middleware.ts:82` (a 429 is recorded as `rate_limited`)
- What happens:
  1. Each provider has one Firestore document `ai_usage/<provider>`. Every answered call adds its cost to
     `budgetConsumedUsd`. Nothing ever subtracts or resets it: no monthly reset, no admin reset route.
  2. A new provider document gets `budgetLimitUsd = 10` (US dollars, for all time).
  3. When `budgetConsumedUsd >= budgetLimitUsd`, every call to that provider throws `AI_BUDGET_EXCEEDED` (429).
  4. In the model chain this error is a "chain stopper": the request fails at once. So when the
     `openrouter` total reaches its limit, English and Tibetan grammar, tone and humanize fail for
     everyone, although Gemini (the last resort in the same chain) is healthy and has its own budget.
  5. The failure is invisible to the new provider monitoring: `recordAiFailure` is skipped for this error
     on purpose, so no New Relic `AiFailure` event and no Heroku log line. In analytics the response is a
     429, so it is stored as `rate_limited`, not `ai_failed`, and at most once a minute per user.
  6. A second effect: the budget check reads Firestore (5-minute memory cache per provider). If that read
     fails, the error is thrown from inside `invoke`, so every AI call fails while Firestore is unreadable
     and the cache is cold.
- Impact: a full AI outage for one provider's tasks that looks like "users are rate limited". Same class as
  the 5 to 26 November incident. At normal use $10 is 43,000 to 330,000 checks, so it is not close today,
  but from 5 to 26 November every request was charged to the Gemini total, and MONEY-2 lets one account
  spend several dollars a day. The budget also under-counts: a model missing from the price table costs
  $0 (`ai.pricing.ts:46-47`), and calls that time out or are rejected are not counted at all.
- Fix:
  1. `ai-usage.repository.ts`: keep spend per UTC month (`months.{YYYY-MM}`) and compare the current month
     with a monthly limit. Keep the lifetime total for reporting only.
  2. `ai-executor.ts`: treat `AI_BUDGET_EXCEEDED` as a failure of that provider only. Skip the remaining
     steps of the same provider and still try the last-resort step on the other provider.
  3. `ai-executor.ts`: call `recordAiFailure` for it (error code `AI_BUDGET_EXCEEDED`), and in
     `server-events.middleware.ts` classify any `AI_*` code as `ai_failed` before the generic 429 rule.
  4. If the budget read fails, use the last known answer (or allow) instead of failing the call.
  5. Now, by hand: read `GET /admin/ai-usage` and raise the limits well above the consumed totals.
- Test that would catch it: unit test "openrouter budget exceeded, Gemini budget fine → chain answers from
  Gemini and records an AiFailure". Unit test "spend from last month does not count this month". Alert:
  New Relic `AiFailure where errorCode = 'AI_BUDGET_EXCEEDED'` > 0, and a weekly check that consumed is
  under 70% of the limit.

### MONEY-2 — A request can cost us a model call and be charged 0 words (or 1 word): there is no minimum charge
- Severity: Medium
- Status: CONFIRMED (both helper functions were evaluated on the example text)
- Where:
  - `backend/src/utils/word-count.ts:13-17`, `:29-45` (what counts as a word)
  - `backend/src/utils/gibberish-detector.ts:52-67` (what is refused before the model)
  - `backend/src/middleware/word-quota.middleware.ts:79-93`, `:196-210`
  - `backend/src/repositories/word-usage.repository.ts:110` (`if (words > 0)`: nothing is written for 0)
- What happens:
  - Text made only of Tibetan punctuation and marks (tsheg, shad, yig mgo, mixed so it is not one repeated
    character) counts as 0 syllables, so 0 words. The gibberish check counts every character in the
    Tibetan block as a letter, so the text passes and goes to the Tibetan model chain. The user is charged
    nothing, and the limit is never reached. Only the 20 requests a minute per user limit applies:
    28,800 model requests a day from one free account.
  - The same for any 1-word text: a free user (5,000 words a day) can make 5,000 one-word English checks or
    about 1,666 one-syllable Tibetan checks a day. Each one sends the whole system prompt.
- Impact: money. With the repo's own figure of about $0.20 per 1,000 Tibetan checks, the 0-word request
  allows about $5 a day per account (more when a model rejects the odd text and the chain makes 2 or 3
  calls). A one-syllable free account can cost about $10 a month, against a few cents for honest use.
  It is also the fastest way to reach the lifetime budget in MONEY-1 and stop the service for everyone.
- Fix: in `wordsForRequest` (word-quota.middleware.ts) charge `Math.max(words, MIN_WORDS_PER_REQUEST)`
  for every task, with a minimum that covers the prompt (for example 20). In the services, refuse text
  with 0 billable words with 400 before the model (grammar, tone, humanize, translation). The minimum is
  the right fix because the prompt is the fixed cost of every call.
- Test that would catch it: unit test `wordsForRequest('grammar', {text: '།་།་༄༅།་'})` charges the
  minimum; integration test that such a text gets 400 and no provider call.

### MONEY-3 — A reply the server rejects costs 2 to 3 paid model calls and the user gets all words back
- Severity: Medium
- Status: CONFIRMED (BE-8 from 2026-11-04 was reduced to a cap of 3 calls and 2 rejected replies; the free part is still open)
- Where: `backend/src/utils/ai-executor.ts:112-113`, `:207-213`, `:246-251`;
  `backend/src/middleware/word-quota.middleware.ts:250` (refund on status >= 400);
  `backend/src/utils/ai-output.ts:41-52`
- What happens: when a model's answer is not the JSON we asked for, or fails the length check (shorter
  than a third or longer than twice the input), the next model is called. After 2 rejected replies the
  request ends with 502 and `wordQuota` refunds everything. A user whose text makes the models answer
  badly (for example an instruction inside the text) pays nothing and can repeat it 20 times a minute.
  Rejected replies are full answers, so the providers bill them.
- Impact: money, same size as MONEY-2 (up to 28,800 requests a day per account, 2 billed calls each).
  Honest users are also affected the other way: a legitimate heavy correction can be rejected and they
  get an error after we paid twice.
- Fix: in `word-quota.middleware.ts`, do not refund when the failure is `AI_INVALID_RESPONSE` after a
  rejected reply (the model did the work), or refund only once per user per minute. Simplest: have the
  executor set `res.locals` (or an error field) "billed calls made", and keep the charge when it is > 0.
- Test that would catch it: integration test with a provider stub that returns non-JSON twice: the user's
  word count after the 502 is not lower than before the request by more than 0, and equals the charge.

### MONEY-4 — Content generation is charged by the requested length, but the model may write up to 4,096 tokens
- Severity: Medium
- Status: CONFIRMED
- Where: `backend/src/middleware/word-quota.middleware.ts:63-78` (charge = prompt words + `maxLength`/6);
  `backend/src/modules/content/content.schema.ts:14` (`maxLength` 50 to 3000);
  `backend/src/modules/content/content.prompt.ts:36-41` (length is only a sentence in the prompt);
  `backend/src/providers/ai/gemini.provider.ts:23-28` (`maxOutputTokens: 4096` for every call);
  `backend/src/modules/content/content.controller.ts:42-45` (the stream is passed on with no length cut)
- What happens: a request with `maxLength: 50` and a prompt such as "write as much as you can" is charged
  about 10 words. Nothing stops the model at 50 characters; it can stream 4,096 tokens (about 3,000 words).
- Impact: money. Content always runs on Gemini ($0.40 per million output tokens). Starter (200,000 words a
  month) allows about 20,000 such requests = up to 82 million output tokens = about $33 a month from one
  account. Premium (fair use 100,000 words a day) is held only by the 5 per minute per IP stream limit:
  7,200 a day = up to $12 a day. Free is safe (200 extra words a day = 20 requests).
- Fix: `content.service.ts`: stop the stream (abort the provider) once `fullText.length` passes about
  1.5 × `maxLength`, and pass a per-request output-token cap to the model (`maxLength / 2` tokens is
  generous for English and Tibetan). Then the charge matches the most the user can get.
- Test that would catch it: unit test with a fake provider that streams 10,000 characters for
  `maxLength: 50`: the controller ends the stream near 75 characters and aborts the provider.

### MONEY-5 — The answer cache is off in production, so every repeated check is a new paid call and is charged again; the web's own cache depends on it and never stores anything
- Severity: Medium
- Status: CONFIRMED (from the production config list: `REDIS_URL` and `CACHE_KEY_SECRET` are not set)
- Where: `backend/src/utils/cache.ts:119-130` (cache off without both variables), `:386-393`;
  `Web/landing/src/lib/ai-result-cache.ts:78` (stores an answer only when `meta.cached === true`);
  `Web/landing/src/lib/api-client.ts:190-198`
- What happens: the server cache is the only thing that stops the same text being sent to a model twice.
  Without Redis it does nothing (only two identical requests that overlap in time share one call). The
  website keeps its own copy of grammar and translation answers only when the server says the answer came
  from its cache, so on the web that copy is never written. Words are charged on every repeat.
- Impact: money and user allowance. Every reopen of a keyboard panel, undo, or repeated translation is a
  full paid call (see MONEY-7). Cache hit rate in production is 0%.
- Fix: decide it on purpose. Either add a small Redis (Upstash free tier) and set `REDIS_URL` and
  `CACHE_KEY_SECRET`, or accept "no server cache" and let the web keep its own per-user copy of any
  successful answer (remove the `meta.cached` condition in `ai-result-cache.ts`; the copy is per user and
  per browser, so the "confirmed by 3 users" rule is not needed there).
- Test that would catch it: a start-up log line "cache: off" checked by the deploy boot test, and a
  dashboard number for `api_request.cache_hit`.

### MONEY-6 — Rate limits and the free-try caps live in the dyno's memory (BE-25 is still open in production)
- Severity: Medium
- Status: CONFIRMED (old finding BE-25, code fixed with Redis support, but Redis is not configured)
- Where: `backend/src/utils/shared-counter.ts:38-56`, `:68-82`; `backend/src/modules/try/try.router.ts:40-64`;
  `backend/src/middleware/write-caps.middleware.ts:46-68`; `backend/src/middleware/rateLimit.middleware.ts`
- What happens: all counters reset when the dyno restarts: on every deploy (6 releases in the last 5 days),
  on Heroku's daily restart, and each time the Eco dyno wakes from sleep. The free try is "5 a day per IP,
  1,000 a day for the site", but both counts start again from 0 after each restart.
- Impact: the daily free-try and write caps are really "per dyno life". Money risk is small at today's
  traffic (1,000 free tries cost about 25 cents on Gemini), but the caps are not what the code says.
- Fix: same as MONEY-5 (one small Redis fixes both). Until then, state the real behaviour in
  `.env.example`.
- Test that would catch it: boot-test line "shared counters: memory" treated as a warning in production.

### MONEY-7 — Clients send paid checks that are not needed (Android is the worst)
- Severity: Medium
- Status: CONFIRMED by reading the client code (the key lines were re-checked by hand); the frequency in
  real use is PLAUSIBLE, not measured
- Where and what happens:
  1. Android auto-check (`Android/.../assistant/CheckSession.kt:91-92`, `:191-203`): 1.5 second pause, the
     whole text is sent each time, no cache, and a request in flight is cancelled on the next keystroke
     (the server keeps the charge for a cancelled request, by design BE-3). The other clients wait 5
     seconds. A 300-word message written with 20 pauses is about 20 paid calls and about 3,000 charged
     words instead of 300. It is off by default on the device, but the account's `autoCheck` setting is
     copied in (`data/repository/ProfileRepository.kt:92`).
  2. Android and Desktop keep auto-checking after `WORD_LIMIT_REACHED` (`CheckSession.kt:241-252`,
     `Desktop/src-tauri/src/session.rs:1174-1182`). These are refused, not paid, but they use the 20 per
     minute limit and fill the logs.
  3. Desktop retries a check once after 1.5 seconds on any network error, its own 60 second timeout, any
     5xx, or a rules-fallback answer (`session.rs:27`, `:646-669`). If the first request did finish on the
     server, the same text is paid and charged twice.
  4. iOS keyboard: "Improve" sends its own `check-v2` for text the Review tab already checked
     (`iOS/Keyboard/AssistantModel.swift:354-355`), and every panel reopen checks the same text again.
  5. Extension and Desktop auto-check send the whole field (up to 5,000 characters) after every pause, even
     for a one-word change; Undo and Redo trigger a new check on Android, Desktop and the extension.
  6. Android and web: pressing "Use" on a rewrite or translation makes the AI check the AI's own text.
  The web editor is the good example: it sends only changed paragraphs, at most 3 requests per run, and
  does not re-check after an accepted fix (`Web/landing/src/components/editor/useReview.ts`).
- Impact: users run out of their daily words several times faster than the text they wrote, and we pay
  for each call. With the cache off (MONEY-5) nothing softens it.
- Fix: Android: use the 5 second pause of the other clients and keep the last answer per text (a small
  map keyed by the text hash) so focus changes, reopen, undo and redo do not call the server; stop
  auto-check on `WORD_LIMIT_REACHED` (as the web does). Desktop: do not retry after a timeout, only after
  a fast failure. iOS: reuse the Review result for Improve. Server side, the cheap general fix is a short
  per-user memory of "this exact text was answered in the last 10 minutes" that returns the same answer
  without a model call or a charge.
- Test that would catch it: a unit test per client "same text twice → one request"; server dashboard
  number: paid checks per user per day against distinct texts per user per day.

### MONEY-8 — One user can take all 10 AI slots; the per-user concurrency limiter exists but is never used
- Severity: Medium
- Status: CONFIRMED (code), impact PLAUSIBLE (needs one heavy or scripted user)
- Where: `backend/src/utils/concurrency.ts:115-120` (`aiRequestLimiter` 10 slots, 3 second wait;
  `userAiLimiter` defined, no caller anywhere in `backend/src`); used in
  `grammar.service.ts:238`, `tone.service.ts:90`, `humanize.service.ts:107`, `translation.service.ts:104`,
  `content.service.ts:43`
- What happens: the whole model chain of a request (up to 25 seconds) holds one of 10 global slots. A user
  may send 20 requests a minute; 10 slow ones at once fill every slot. Every other user then waits 3
  seconds and gets `503 AI_UNAVAILABLE` (words refunded). Content streams hold a slot for up to 90 seconds.
- Impact: quality. A single account can make the checker fail for everyone for as long as it keeps
  sending. Web clients that sent `allowRulesFallback` silently get rules-only answers.
- Fix: wrap the AI call in `userAiLimiter.execute(uid, ...)` (for example 2 or 3 at once per user) before
  the global limiter, in the four services and the content stream. Signed-out free-try calls can share
  one key per IP.
- Test that would catch it: unit test "user A holds 10 slow calls, user B's call still gets a slot".

### MONEY-9 — The per-IP limit of 60 requests a minute counts everything under /v1, including analytics batches, autosave and quota reads
- Severity: Medium
- Status: PLAUSIBLE (the limit and the client rates are confirmed in code; no 429 appears in the 1,500-line
  production sample, so it is not happening at today's traffic)
- Where: `backend/src/app.ts:161` (`apiRateLimiter` on all of `/v1`), `backend/src/middleware/rateLimit.middleware.ts:14-28`;
  `Web/landing/src/components/editor/useDocuments.ts:23` (autosave 1.2 seconds after the last edit);
  `Web/landing/src/lib/analytics.ts:26-28` (events every 10 seconds); quota read after each check run
- What happens: a person writing on the website sends an autosave `PATCH` after every 1.2 second pause
  (20 to 40 a minute), plus events, quota reads and checks. That is close to 60 a minute for one person.
  Two or three people behind one address (a school, an office, a monastery network, mobile carrier NAT)
  share the same 60. Over the limit, everything gets 429, including the paid checks and sign-in refresh.
  In the sample, `/v1/events` alone is 25% of all requests and one document received 43 saves.
- Impact: quality for exactly the group users the product is sold to (groups share an IP).
- Fix: key the general limiter by user when a valid token is present (as `userRateLimiter` does) and by IP
  only for signed-out calls; give `/v1/events` and `/v1/documents` their own buckets; raise the web
  autosave delay to 3 to 5 seconds or save only on a real change of content.
- Test that would catch it: integration test "two signed-in users on one IP, 50 requests each in a minute,
  nobody gets 429". Alert on the `rate_limited` event with `code = RATE_LIMIT_EXCEEDED`.

### MONEY-10 — Hidden retries inside the Gemini and OpenAI providers; a Tibetan translation can run the chain twice
- Severity: Low
- Status: CONFIRMED (LangChain default read in the installed package: `maxRetries` defaults to 6 in
  `@langchain/core/dist/utils/async_caller.js`, and `ChatGoogleGenerativeAI` calls through that caller)
- Where: `backend/src/providers/ai/gemini.provider.ts:23-28` and `openai.provider.ts:54-70` (no `maxRetries`;
  OpenRouter sets `maxRetries: 0` at `openrouter.provider.ts:49`); `backend/src/modules/translation/translation.service.ts:153-165`
- What happens:
  - A Gemini 429 or 5xx is retried inside the library up to 6 times with growing waits, inside what the
    chain counts as one attempt. The user waits until our own timeout (10 to 25 seconds) instead of getting
    a fast answer or error, and a quota problem at Gemini is made worse by 7 requests per call. Gemini is
    the last resort for English and Tibetan and the only model for content and other translations.
  - When a translation into Tibetan comes back without Tibetan script, the service calls the model path a
    second time. Each call can make up to 3 model calls, so one request can make 6, above the "at most 3"
    rule.
- Impact: small money (failed calls are usually free; the Wylie retry is a second paid answer), slower
  failures, and `attempts` in monitoring is lower than the truth.
- Fix: set `maxRetries: 0` in `GeminiProvider` and `OpenAiProvider` (the chain already retries). In
  `translation.service.ts` keep one shared call counter for the request, or allow the script retry only
  when the first call used 1 model call.
- Test that would catch it: unit test that the Gemini model is built with `maxRetries: 0`; unit test that
  a translation request never makes more than `MAX_CALLS_PER_REQUEST` provider calls.

### MONEY-11 — If the word limit cannot be read, the request runs unchecked, and nobody is told
- Severity: Low
- Status: CONFIRMED (code path); how often the transaction fails in production is not known
- Where: `backend/src/middleware/word-quota.middleware.ts:200-225` (catch, then `next()`), `:241-246`
  (charge after success, errors only logged); `backend/src/services/access.service.ts:63-70`;
  `backend/src/utils/logger.ts` (silent in production)
- What happens: any error from the Firestore transaction (outage, or contention when one user sends many
  requests at the same moment) lets the request through with no limit check. A user who is already over
  the limit gets a free pass for those requests. The words are added afterwards if that write works. The
  only trace is a log line that production does not print.
- Impact: small money leak, bounded by 20 requests a minute per user. In a full Firestore outage the AI
  calls fail anyway after at most 5 minutes because of the budget check (MONEY-1 point 6). The real
  problem is that it is invisible.
- Fix: keep failing open (blocking paying users during a Firestore blip is worse), but count it: a New
  Relic custom event `QuotaCheckFailed` and an alert when it is more than a few a minute. Retry the
  transaction once before giving up.
- Test that would catch it: unit test that a failing `reserve` records the event; the alert itself.

### MONEY-12 — Words charged do not follow model cost for three paid features (worst cases only)
- Severity: Low
- Status: CONFIRMED (arithmetic from the code and the price table; no real usage looked at)
- Where: `backend/src/middleware/word-quota.middleware.ts:85-97` (selection is charged a tenth of the
  text); `backend/src/modules/tone/tone.schema.ts:16` (up to 5 versions, charged as 1);
  `backend/src/domain/plans.ts:39-43` (Premium fair use 100,000 words a day)
- What happens: a selection check sends and gets back the whole text (up to 5,000 characters) but is
  charged a tenth of it, so Premium's 100,000 words a day buys about 1,100 full-size model calls a day.
  Tone with 5 versions writes 5 times the input and is charged the input once.
- Impact: worst case for one Premium account that tries: about $4 a month on the cheap English model,
  about $25 a month if Gemini is answering (as it did from 5 to 26 November). Not a problem at honest use.
  It matters for pricing Premium, and for the fair-use change planned in PR #295.
- Fix: none urgent. When the fair-use rule is rebuilt, count model calls or tokens for the fair-use cap
  instead of discounted words.
- Test that would catch it: a unit test table "worst-case model cost per plan per day" that fails when a
  plan's worst case passes a set dollar amount.

### MONEY-13 — (outside cost, found on the way) The "gibberish" check refuses whole languages and any text that contains "12345", "abcd" or "xyz"
- Severity: High (quality)
- Status: CONFIRMED (the function was evaluated on a Chinese sentence: letter share 0, refused)
- Where: `backend/src/utils/gibberish-detector.ts:12-15`, `:57-65`; called first in
  `grammar.service.ts:170`, `tone.service.ts:58`, `humanize.service.ts:74`, `translation.service.ts:51`
  (so also `/v1/try/*`)
- What happens:
  - Only a to z and Tibetan count as letters. Text in Chinese, Hindi, Russian, Arabic, Japanese and every
    other script has a letter share of 0 and gets `400 UNINTELLIGIBLE_INPUT`. The website's Translate
    offers 95 languages (`Web/landing/src/lib/languages.ts`) and the server's own language detector lists
    Chinese and Hindi as supported.
  - `normalized.includes(pattern)` looks for "qwerty", "asdfgh", "12345", "abcd", "xyz" anywhere in the
    text. A 5,000-character document that contains an order number 123456, a phone number, or the word
    "xyz" is refused whole.
  - Text that is mostly numbers and symbols (a price list, a date line) is refused too.
- Impact: translation from any non-Latin, non-Tibetan language never works; real documents are refused
  with "Could not understand the input". Words are refunded, so it costs the user nothing but the feature.
- Fix: in `gibberish-detector.ts` count letters with `\p{L}` (any script); apply the keyboard-pattern test
  only when the whole text is short (for example under 30 characters) and is mostly that pattern.
- Test that would catch it: unit tests: a Chinese sentence, a Hindi sentence and an English paragraph
  containing "order 123456" are not gibberish.

### MONEY-14 — Paid plans are set by hand and never end unless an end date is typed in
- Severity: Low
- Status: CONFIRMED (code); how plans are sold in practice is PLAUSIBLE (the pricing page opens an email)
- Where: `backend/src/modules/admin/admin.router.ts:203-225`; `backend/src/repositories/token-quota.repository.ts:137-162`;
  `backend/src/modules/admin/admin.schema.ts:67-71` (`expiresAt` optional);
  `backend/src/services/access.service.ts:35-36`; `Web/landing/src/app/component/PricingSection.tsx:68`
- What happens: there is no purchase check anywhere in the backend (iOS StoreKit code exists but is not
  started). A plan changes only through `PATCH /admin/users/:uid/tier`. Without `expiresAt` the plan stays
  for ever. A group's `tier` has no end date at all. Starter's month is the calendar month in UTC, so a
  user upgraded on the 28th gets a full 200,000 words, then another 200,000 three days later.
- Impact: lost income if a customer stops paying and nobody removes the plan. No way for a client to give
  itself a plan was found (see "Checked and found fine").
- Fix: make `expiresAt` required for `starter`, `premium` and `paid` in `setTierSchema` (allow an explicit
  `"never"` for staff and gifts), and list plans that end in the next 7 days on the staff dashboard.
- Test that would catch it: schema test "premium without expiresAt is refused".

---

## All findings by severity

| ID | Severity | Status | One line |
|---|---|---|---|
| MONEY-1 | High | Confirmed mechanism, production values not read | Lifetime AI budget never resets; reaching it stops a provider, skips the fallback, and shows as "rate limited" |
| MONEY-13 | High (quality) | Confirmed | Gibberish check refuses Chinese, Hindi and other scripts, and any text containing "12345", "abcd", "xyz" |
| MONEY-2 | Medium | Confirmed | 0-word and 1-word requests cost a model call and are charged nothing or 1 word |
| MONEY-3 | Medium | Confirmed | Rejected replies cost 2 to 3 paid calls and are fully refunded |
| MONEY-4 | Medium | Confirmed | Content output is not capped to the length that was charged |
| MONEY-5 | Medium | Confirmed | Answer cache off in production; web copy never written; every repeat is paid |
| MONEY-6 | Medium | Confirmed (BE-25 still open) | Rate limits and free-try caps reset on every restart, deploy and dyno wake-up |
| MONEY-7 | Medium | Confirmed code, frequency not measured | Clients send needless paid checks: Android 1.5 s whole-text auto-check, Desktop retry, iOS double check |
| MONEY-8 | Medium | Confirmed code | One user can fill all 10 AI slots; per-user limiter is unused |
| MONEY-9 | Medium | Plausible | 60 per minute per IP covers events, autosave and quota; shared networks will hit it |
| MONEY-10 | Low | Confirmed | Gemini and OpenAI providers retry up to 6 times inside one attempt; Tibetan translation can run the chain twice |
| MONEY-11 | Low | Confirmed | Word-limit check fails open with no visible signal |
| MONEY-12 | Low | Confirmed | Selection (1/10) and 5 tone versions make Premium's worst case $4 to $25 a month |
| MONEY-14 | Low | Confirmed | Plans are set by hand and do not end without an end date |

## Checked and found fine

- **Client IP on Heroku.** `app.set('trust proxy', 1)` (`app.ts:77`). Heroku's router adds the real client
  address as the last entry of `X-Forwarded-For`; with one trusted hop Express reads that entry. A client
  cannot change its rate-limit key by sending its own `X-Forwarded-For`. The website calls the API
  directly (no Netlify proxy in front), so web users do not share one address.
- **Two parallel requests cannot both pass the word limit.** `wordUsageRepository.reserve`
  (`word-usage.repository.ts:97-114`) reads and charges in one Firestore transaction (BE-6 fixed). The last
  request may go over the limit by one request's words; that is by design and small (500 characters on Free).
- **Refunds.** Charged up front; refunded once on status >= 400 or `markAiFailed`; kept when the client
  disconnects (BE-3 fixed); settled once (`word-quota.middleware.ts:228-255`). A refund uses the day and
  month keys of the reservation, so a request that ends after midnight UTC refunds the right day.
- **Rules fallback is free.** `grammar-v2.controller.ts:52-59` marks the request failed, so the words come
  back. `/v1/grammar/quick` charges nothing, has its own 60 per minute per user limit and the plan's
  character limit. No client calls it today (rules run on the device).
- **Cached answers.** A cached answer would be charged like any other (the charge happens before the
  service). Moot today because the cache is off. Cache key: HMAC of service + cleaned text + routing
  language + mode + prompt-and-model version (`grammar.service.ts:224-231`, `translation.service.ts:90-96`,
  `cache.ts:217-229`). It cannot return another language's or another prompt's answer. Answers hold no
  user-specific data; a custom humanize voice and "3 more" tone requests skip the cache and the in-flight
  sharing.
- **Tibetan syllable = 3 words** is applied in every path: text (`word-count.ts:44`), generated content
  (`word-quota.middleware.ts:74-76`, API-9 fixed), custom voice sample.
- **Extras cap (Free 200 words a day)** is checked and charged in the same transaction as the main count
  (`word-quota.middleware.ts:109-121`, `word-usage.repository.ts:66-74`).
- **Day and month reset** are UTC keys (`plans.ts:65-76`); `resetAt` is returned to clients. For users in
  India the daily reset is at 05:30 local time.
- **Clarity and selection** are refused for non-Premium users on the raw body before validation
  (`grammar.router.ts:21-34`, `tier.middleware.ts`), which fails closed.
- **A client cannot set its own plan.** Plan comes only from `users/{uid}.tier`, the group and overrides,
  all written by `/admin/*` (static key, constant-time compare, own rate limit). `firebase/firestore.rules`
  denies every client read and write. `PUT /v1/user/profile` does not accept tier or role. A failed access
  lookup gives Free, never more (`access.service.ts:63-70`).
- **`config/settings.wordLimits` validation.** `PATCH /admin/config` now has a strict schema
  (`admin.schema.ts:90-99`, `:145-148`; BE-21 fixed for this route). Missing fields fall back to defaults
  (`plans.ts:46-50`). Not checked: values written straight into Firestore by hand skip the schema, and
  `mergeWordLimits` does not validate them.
- **Three-call cap** per chain run (`ai-executor.ts:129-133`): English plan is ling → deepseek-v4-flash →
  Gemini; Tibetan is deepseek-1017 → deepseek-v4.1-flash → Gemini. One shared deadline of at most 25
  seconds; a timeout aborts the provider request. Exception: MONEY-10 (translation).
- **Rules vs AI** (`RULES_VS_AI_ENABLED` default on) makes no extra model call. It runs the Tibetan rules
  once more in the same process (at most 4 at once, 3 second budget) and writes one BigQuery row per
  Tibetan check. English is skipped because Harper is off (`QUICK_ENGLISH_ENABLED` unset).
- **BigQuery.** `ANALYTICS_MAX_BYTES_BILLED` is not set in production; the default is 5 GB per query
  (`env.ts:132`), about 3 cents at most per query, and every dashboard and job query goes through it
  (`warehouse/warehouse.ts:134-139`). Dashboard answers are cached 5 minutes and the staff API has its own
  rate limits. `/v1/events`: events are queued in memory and written in batches of up to 500 every 5
  seconds with `insertId` (`analytics.service.ts:143-146`, `bigquery.sink.ts:258-259`), not one insert per
  event; at most 50 events per request, 60 requests a minute per IP, daily caps per user, IP and site
  (in memory, see MONEY-6). The user lookup per batch is cached 60 seconds. Cost is negligible at this volume.
- **Routes without a per-user limiter** (`/v1/user/*`, `/v1/documents/*`, `/v1/auth/*`, `/v1/try/*`) make
  no model call except `/v1/try/*`, which has its per-IP and site-wide caps. All are under the 60 per
  minute per IP limiter. `/admin/*` has its own limiter.
- **Dead code that looks like a limit but is not one:** `USER_DAILY_QUOTA`, `quota.repository.ts`, the token
  quota middleware (BE-20), and the `limits`, `rateLimits` and `features` parts of `config/settings`
  (accepted by the admin API, read by nothing). Changing them has no effect. Rate limits come only from
  environment variables read at start-up.
- **Single-model fallback** in `executeAiCall` (`ai-executor.ts:436-442`) only runs when the first provider
  is not Gemini. In production every non-chain task starts on Gemini, so this branch never runs. If it is
  ever used, note that `onResult` at `:518` reports the first model even when the fallback answered.

## Not checked

- Production data: the real `ai_usage/*` totals and limits (MONEY-1), `config/settings.wordLimits`,
  how many users have a paid tier and whether they have end dates, real 429 and 503 rates, real paid-call
  counts per user. No production service was queried.
- Real token counts per request and the real size of each system prompt; all dollar figures are estimates.
- Whether OpenRouter and Gemini bill a request that we abort on timeout.
- The Firestore transaction's behaviour under heavy contention from one user (MONEY-11 assumes it can fail).
- Client behaviour was read in code only, not run. OkHttp's built-in connection retry on Android and the
  lifetime of the extension's service-worker cache were not verified.
- `/v1/feedback` storage cost, document storage growth, New Relic data volume and cost, Heroku memory
  (Harper, the GeoIP city database at about 137 MB on a 512 MB Eco dyno), and the analytics snapshot and
  aggregate jobs (no Scheduler add-on exists, so they are not running; that belongs to the tracking review).
- The LanguageTool hybrid path (`LANGUAGETOOL_ENABLED` is off in production).
- PR #295 (rolling fair-use windows) and other unmerged branches: only `main` was read.
