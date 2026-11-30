# Full audit, 27 November 2026

Code audited: `main` at `3fce69ba`. Production facts were read once, read-only (setting names, releases,
log counts; no secret values): [`raw/production-facts.md`](2026-11-27/raw/production-facts.md).

**How it was done.** Eight reviewers read the code in parallel, one area each. Three fresh reviewers then
tried to disprove every High finding and many Medium ones. Nothing was built, run against production or
changed. Open pull requests were ignored, as the owner asked. Each finding below links to the raw file
that has the exact file and line, the failing scenario, the fix and the test to add.

**Result.** 115 raw findings; after merging duplicates about 95. No Critical. 17 High. None of the
second-checked findings was rejected; 9 were lowered and 6 new ones were found during checking.

**Limits.** This was code reading. Not checked: real numbers in production (AI budget totals, pending
deletions, whether events arrive in BigQuery, whether New Relic alerts exist), behaviour on real phones,
the Rewrite/Humanize/Translate/Write panels, accessibility, iOS branches that are not merged.

## 1. The pattern behind the OpenRouter incident is still there

The incident (5–26 Nov) was not one bug. Three safeguards were missing, and they still are:

1. **Failures are silent.** The production logger prints nothing unless `NODE_ENV=development`
   (75 error and warning calls do nothing). Many checks "fail open": on a database fault they let the
   request through and say nothing.
2. **Nothing runs on a schedule.** Production has no scheduler. No probe tests the AI, no job cleans
   data, no job builds the analytics tables.
3. **"Healthy" only means "the server answers".** `/health`, the boot test and both deploy paths pass
   without one AI call.

Most High findings below are this pattern in a different place.

## 2. Do today (owner)

| # | Action | Why |
|---|---|---|
| 1 | Open `GET /admin/ai-usage`; compare `budgetConsumedUsd` with `budgetLimitUsd` for every provider; raise limits that are close | The cap is a lifetime total, default 10 USD. When reached, every check on that provider is refused, with no fallback and no alert (H1) |
| 2 | Create the two New Relic alerts in `docs/engineering/AI-PROVIDER-MONITORING.md`, plus a "no data" alert | The signals exist; nothing watches them |
| 3 | Set spend alerts at OpenRouter and Google AI | A second line of defence for cost |
| 4 | Revoke the OpenAI key and remove `OPENAI_API_KEY`, `OPENAI_MODEL` from Heroku | Used by nothing; it was the key sent to OpenRouter by mistake during the incident (SILENT-15) |
| 5 | Decide: add Heroku Scheduler (free add-on) | Needed by H2; the jobs must first be run with `--dry-run` |

## 3. High findings (all second-checked unless marked)

| # | Finding | Ids | What goes wrong | Fix (short) |
|---|---|---|---|---|
| H1 | AI budget cap never resets | MONEY-1, SILENT-1 | A lifetime spend total per provider, default 10 USD. At the limit every call gets `AI_BUDGET_EXCEEDED`; the chain stops without trying the next provider; no log, no alert; analytics stores it as "rate limited" | Make it a monthly budget; let the chain fall through to the next provider; record an `AiFailure` and alert at 80 % and 100 % |
| H2 | Scheduled jobs never run | SEC-2, REL-1, SILENT-2, TRACK-3 | No scheduler in production. Account deletion that fails in BigQuery is queued and never retried; feedback text is never stripped at 180 days; analytics tables are never built | Add Heroku Scheduler; run retention daily, snapshot daily, aggregate hourly; alert when a job has not run; count `pending_erasures` now |
| H3 | Analytics events are lost silently | SILENT-3, TRACK-1 | `/v1/events` answers 202, then a failed BigQuery write drops up to 500 rows with no retry and no trace | Retry with back-off, count drops, send a New Relic event on drop, alert on "no rows for 1 hour" |
| H4 | Whole languages are refused | MONEY-13 | The gibberish check counts only a–z and Tibetan as letters. Chinese, Hindi, Russian text is always refused (the translator offers 95 languages). Text containing `12345`, `abcd` or `xyz` is refused too | Use Unicode letter classes; drop the fixed strings; skip the check for translation; add tests per script |
| H5 | No deploy and no probe checks the AI | REL-6, SILENT-5, SILENT-6 | CI and the local deploy pass on `/health` alone. A dead first model behind a working second one is invisible | Run `check-ai-models.js` in both deploy paths; schedule a probe every 15 min: one English and one Tibetan sentence, assert provider and model, no fallback |
| H6 | Website tests are never run | REL-2 | 39 test files in `Web/landing`; the local gate, CI and the web deploy run only lint and build | Add `npm test` for web to `pr-gate.sh` and `pr-gate.yml`; include web in the "tests changed with code" rule |
| H7 | Shared-code changes skip apps that use them | REL-3, APP-21 | Desktop is not tested when `shared/basic-check` or the Tibetan engine changes; `shared/languages` and `shared/selection-fixtures` trigger the wrong apps. Only the extension runs all shared review fixtures | Fix the `cmd_areas` table and deploy paths; make web and Desktop run every shared fixture |
| H8 | The local gate is weaker than CI, and CI is off | REL-4 (not second-checked) | The local gate skips the static security scan, the independent AI review and the PR-rules checks. Missing tools only warn. With Actions blocked this is the only gate | Fail on missing tools; add the scan and a review step to the local gate; restore Actions billing |
| H9 | Extension: green tick on text the AI never read | APP-1 | Accepting the last instant fix while an AI check runs drops the AI answer and shows "all good". During the 5 s wait the check is simply never sent | Do not drop the running answer; re-schedule a check after an instant accept; test both cases |
| H10 | Long text is partly checked but marked checked | APP-2 | Over the plan limit (Free: 500 characters) only the part near the cursor is checked; the user sees the tick. High in the extension, Medium in Desktop | Mark only the checked range as checked; say "checked part of the text" |
| H11 | Website loses offline edits | APP-3 | "Saved on this device — will sync when online", then the next page load takes the server copy; no retry of the failed save | Keep a "dirty" flag per document, retry, and prefer the local copy when it is newer |
| H12 | Most accounts have no user id in analytics | TRACK-2 | An id is attached only after a profile exists, and no client creates one at sign-up; `user_signed_up` never has an id. New: a profile created by a language toggle has no age group but analytics turns on, breaking "age unknown means no id" | Decide the consent step at sign-up; create the profile there; treat unknown age as no id |
| H13 | "AI failures" number is wrong | TRACK-4 | Counts 400/401/403 refusals on AI paths as AI failures | Count only provider failures; separate refusals |
| H14 | Accept rate is wrong | TRACK-9 | Divides accepts by checks, not by suggestions shown; rules-vs-AI accept rates are always empty because no client sends `source` or `rule_id` | Fix the SQL; send `source` and `rule_id` from every client |
| H15 | Web funnel counts one person as two | TRACK-6 | The web tracker changes the anonymous id at sign-in; the funnel assumes it is kept; no UTM or referrer (High as a defect, Medium today because the jobs do not run) | Keep the id and send an identify link at sign-in |
| H16 | Staff dashboard cannot sign in | from SEC review | The backend's `/v1/admin/analytics/me` reply does not match what the dashboard parses; three user routes are missing; `ANALYTICS_DASHBOARD_ORIGINS` unset (no user impact) | One contract test shared by both sides; add the routes; set the origin |
| H17 | Checks nobody sees are still paid for | MOB-1, MONEY-5, MONEY-7, APP-12 | Words stay charged and the model keeps running when a client cancels; an identical resend is charged again; the answer cache is off in production; Desktop, extension and Android resend the whole field on each pause. Checkers disagreed: High overall, Medium per client because auto-check is off by default except on the website | Turn the cache on (needs Redis and `CACHE_KEY_SECRET`); do not charge twice for the same text within a short window; clients keep a running check instead of cancelling |

## 4. Medium findings

Backend, security and cost:

| Ids | Finding | Fix (short) |
|---|---|---|
| SEC-1, SILENT-14, MONEY-11 | Word limit and suspended-user check fail open on a database fault, silently (lowered from High: the provider budget check stops AI within 5 minutes of a full outage) | Fail closed for the word limit; emit a metric |
| SILENT-4 | Production logger is silent; no record of why most things failed (lowered: New Relic does keep 5xx errors) | Print errors and warnings in production without user text |
| new | Raw error messages reach New Relic, against the "never an error message" rule | Scrub messages before `noticeError` |
| SEC-3, SILENT-10, MONEY-6, REL-14 | No Redis: rate limits, free-try caps and admin-key guess limit live in memory and reset on every restart; boot prints "Cache ready" although the cache is off | Add Redis; make the boot line truthful |
| SEC-8, MONEY-9, TRACK-14 | One 60/minute per-IP limit covers every `/v1` call, so events and autosave can get paid checks refused | Separate limiter for events and quota reads; per-user key when signed in |
| MONEY-8 | One user can hold all 10 AI slots; `userAiLimiter` exists but is never used | Use it |
| MONEY-2 | Zero-word requests (only Tibetan punctuation) reach the model uncharged; `USER_DAILY_QUOTA` is read by nothing | Minimum charge; refuse empty-after-cleaning text |
| MONEY-3 | Replies the server rejects cost 2–3 paid calls and the user is refunded | Cap and count them; alert on reject rate |
| MONEY-4 | Content output is not capped to what was charged | Pass the charged length as max tokens |
| new | A request whose client left and whose AI call then fails is still charged | Settle the charge after the result |
| SEC-5 | Safety rows are keyed by the client's `X-Request-ID` (latent; safety layer is off) | Server-made id |
| SEC-6 | `/admin/feedback` and `/admin/users` return user text to anyone with the shared key, no audit entry | Move behind staff sign-in with audit |
| SEC-7 | Before turning the safety layer on: two settings name one dataset, key custody, no expiry on raw IP and text | Fix before enabling |
| SILENT-7 | If OpenRouter hangs, the Gemini last resort gets only 1.6–4.6 s | Per-step time budget |
| SILENT-8 | A failed content stream is recorded as success | Record the failure |
| SILENT-9, MONEY-10 | Gemini/OpenAI clients retry inside one "attempt" (library default) | Set `maxRetries: 0` |
| SILENT-11 | `/admin/config` switches (`ai`, `limits`, `features`, `rateLimits`) are read by nothing | Wire them or remove them |
| SILENT-13, TRACK-8 | One unknown event name rejects the whole batch (422); Android sends `account_deleted`, which is not allowed | Drop unknown events, keep the rest; add the name |
| SILENT-15 | `OPENAI_API_KEY` set, unused | See section 2 |
| TRACK-5 | A provider failing behind a working fallback writes no analytics event | Emit one |
| research | Under-18: analytics is off but there is no minimum age or parental consent (India's DPDP Act). Not legal advice | Decide a minimum age; one hour of legal advice |

Tracking:

| Ids | Finding | Fix (short) |
|---|---|---|
| SILENT-12, TRACK-7, TRACK-11 | Desktop and extension send no events; no client sends platform or version headers, so everything shows as "server"; cost screen shows 0 (token counts never recorded) | Add trackers and headers; record tokens |
| TRACK-10 | Rules-vs-AI treats raw model output as truth and ignores model, version and cache hits; could argue for switching off correct Tibetan rules | Compare against the final answer; add the dimensions |
| TRACK-12 | Android: install id never reset; under-18 users who turn analytics on reach Firebase and Amplitude; crash reporting ignores consent | Gate all three on consent and age |
| TRACK-13 | An expired token bypasses the "no id" rule (Android) | Treat as anonymous |
| TRACK-15 | The same action is measured differently per client | One event spec, contract-tested |

Apps:

| Ids | Finding | Fix (short) |
|---|---|---|
| APP-4 | Website: a paragraph starting with spaces can put a fix on an earlier matching word | Remove the old whitespace shift |
| APP-5 | Website: Ctrl+Z after Accept brings mistakes back without underlines | Re-check on undo |
| APP-6 | Desktop and extension: a trailing space during the wait cancels the auto-check; a space during a check drops the answer | Ignore trailing whitespace changes |
| APP-7 | A learned plan limit survives upgrade and sign-out | Reset on plan change and sign-out |
| APP-10 | Extension: when the AI is down a pill click shows nothing | Show the "AI unavailable" state |
| APP-11 | Website: text beyond three requests stays unchecked but says "Checked just now" | Say what was checked |
| MOB-2 | Android and iOS never send `allowRulesFallback`, so the "AI unavailable" path cannot run (open PR #285 addresses Android) | Send it |
| MOB-3 | Translate › swap changes the session text without writing the field; a later Accept can replace the document | Write the field or block Accept |
| MOB-5 | Sessions end 30 days after sign-in (refresh token never rotates); iOS then deletes local history | Rotate refresh tokens |
| MOB-7 | On-device rules fail silently; the release build has never run on a phone | Event on load failure; device test |

Release:

| Ids | Finding | Fix (short) |
|---|---|---|
| REL-5 | Nothing records which commit is live; `/health` always says `1.0.0` | Put the commit id in the image and `/health` |
| REL-7 | Local backend deploy stops at the first 200 and does not compare releases | Wait for the new release id |
| REL-9 | About 15 "owner must do X after merge" steps are spread over many docs | One checklist file (the release review has the table) |
| REL-10 | Deploy script runs `npx heroku@latest` unpinned | Pin the version |
| REL-11 | Dependabot does not cover `Analytics/`, `firebase/`, iOS packages. (Correction: the seven Dependabot PRs merged on 27 Nov did pass one combined local gate first.) | Add the directories |
| REL-12 | Desktop type check and build, Android release build, iOS app and the backend image are not built by any gate | Add them |
| REL-13, SILENT-19 | Geo database download can fail silently; the 137 MB database loads on a 512 MB dyno though its feature is off | Fail the build; load only when needed |

## 5. Low findings

SEC-4 (admin grant by unverified email), SEC-9 to SEC-14 (request id kept for under-18 feedback, dev
extension id accepted on the live site, inline scripts in the website CSP, unsigned desktop app,
unchecked geo downloads, refresh tokens not rotated), SILENT-16 to SILENT-18, MONEY-12, MONEY-14 (plans
set by hand never end; no purchase verification), TRACK-16, TRACK-17, REL-8 (lowered), REL-15 to REL-20
(no Firestore index file, deploy scripts outside the gate's rule list, timing-dependent tests, missing
third-party notices in Desktop, no `.gitleaks.toml`, `.env.*` not ignored), APP-8 (lowered), APP-13 to
APP-20 (includes "Unlimited words" on the pricing page against a 100,000 words/day stop, and 26 missing
Tibetan strings), MOB-4 (lowered: bubble sends while signed out; server refuses and keeps nothing),
MOB-6 (lowered), MOB-8 to MOB-10. New from checking: only one batch of events is flushed on shutdown;
`GET /admin/users?email=` puts an email in Heroku router logs; the `blocked_users` expiry relies on a
Firestore TTL policy that is not in the repo.

## 6. Checked and found fine

No path lets an ordinary user read another user's text, documents, IP or role. Staff API, BigQuery SQL,
CORS, text and cache encryption hold up. Client IP cannot be spoofed. Two parallel requests cannot both
pass the word limit. A client cannot set its own plan. The cache cannot return another language's
answer. Firestore rules deny all client access. All GitHub Actions are pinned. No secret was found in
commits since 6 Nov. No GPL/AGPL npm package. The Docker image runs as non-root. The Android rule engine
(QuickJS) has no stale answer, no double request, and has memory limits. Old security items WEB-1,
BE-11, DATA-6, LLM-6, LLM-9, DSK-1/5/8/11 are fixed on `main`; DSK-10 (signing, updater) is open.

## 7. Proposed fix order (one PR per row; nothing is fixed yet)

| Round | Goal | Findings |
|---|---|---|
| 0 | Owner actions in section 2 | H1, H2, SILENT-15 |
| 1 | Fail loud: monthly budget with fall-through and alert; production error logs; scheduled AI probe; deploys run the model check; commit id in `/health`; event-drop counter | H1, H3, H5, SILENT-4, REL-5 |
| 2 | Stop losing money and quality: gibberish check; Redis and cache; minimum charge; content cap; per-user AI limit; no double charge | H4, H17, MONEY-2/4/8, SEC-3 |
| 3 | App correctness: extension tick, partial check, website offline edits, whitespace bugs, mobile fallback flag | H9, H10, H11, APP-4/6, MOB-2/3 |
| 4 | Make the gate honest: website tests, area table, shared fixtures in every client, release checklist | H6, H7, H8, REL-9/12 |
| 5 | Make tracking true before anyone reads the dashboard | H12–H16, TRACK-5/7/10/15 |
| 6 | Privacy: minimum age, unknown-age rule, Android consent, deletion retry, admin text routes | H2, TRACK-12/13, SEC-6/7 |

Research on how professional teams prevent this class of bug, with a 46-row gap table and a "top 10 to
adopt first": [`raw/professional-practice.md`](2026-11-27/raw/professional-practice.md).

## 8. Raw files

| Area | File | Findings |
|---|---|---|
| Security | [`raw/security.md`](2026-11-27/raw/security.md) | 14 |
| Silent failures and production switchboard | [`raw/silent-failures.md`](2026-11-27/raw/silent-failures.md) | 19 |
| Money and limits | [`raw/money-limits.md`](2026-11-27/raw/money-limits.md) | 14 |
| Tracking and events (with event inventory) | [`raw/tracking-events.md`](2026-11-27/raw/tracking-events.md) | 17 |
| Website, extension, Desktop | [`raw/apps-web-ext-desktop.md`](2026-11-27/raw/apps-web-ext-desktop.md) | 21 |
| Android, iOS (with 10 device tests) | [`raw/apps-mobile.md`](2026-11-27/raw/apps-mobile.md) | 10 |
| Release and CI (with release checklist) | [`raw/release-ci.md`](2026-11-27/raw/release-ci.md) | 20 |
| Second checks | [`verify-backend`](2026-11-27/raw/verify-backend.md), [`verify-clients`](2026-11-27/raw/verify-clients.md), [`verify-tracking-release`](2026-11-27/raw/verify-tracking-release.md) | — |
