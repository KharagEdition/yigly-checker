# Data retention and deletion

What the backend keeps about a user, for how long, and how it goes away. The code is the
source of truth; this page names where each rule lives. Change both together.

## Retention

| Data | Where | Kept for | How it goes | Code |
| --- | --- | --- | --- | --- |
| Account (`users/{uid}`), documents (`users/{uid}/documents`) | Firestore | Until the user deletes them or the account | `DELETE /v1/documents/:id`, `DELETE /v1/user` | `document.repository.ts`, `modules/user/account.service.ts` |
| My tones, grammar notes and My assistants (names and instructions the user wrote; Premium) | Firestore `users/{uid}/settings/ai` | Until the user deletes them in Profile or deletes the account. Never logged; sent to the AI provider only inside the user's own My tones / My assistants requests | `PUT /v1/user/ai-preferences` (replace or empty a list), `DELETE /v1/user/ai-preferences` (all of it, any plan), `DELETE /v1/user` (recursive delete of `users/{uid}`) | `repositories/ai-preferences.repository.ts`, `account.service.ts` |
| Personal dictionary (words the user added; may include people's names) | Firestore `users/{uid}/settings/dictionary` (with its `shards/{n}` and a log of the last changes), and a copy on each of the user's signed-in devices | Until the user removes the word or deletes the account; a removed word stays in the change log (so the user's other devices remove it too) until 1,000 later changed words push it out, or the account is deleted. Never logged | `POST /v1/user/dictionary` (remove), `DELETE /v1/user` (recursive delete of `users/{uid}`) | `repositories/dictionary.repository.ts`, `account.service.ts` |
| Profile, quotas, usage, limit override | Firestore, one doc per uid | Until the account is deleted | `DELETE /v1/user` | `account.service.ts` (`PER_USER_COLLECTIONS`) |
| Feedback verdict (rating, issues, model, languages) | Firestore `feedback`, BigQuery `analytics.feedback` | Firestore: until the account is deleted. BigQuery: 400 days | Account deletion; BigQuery partition expiry | `feedback.router.ts`, `bigquery.sink.ts` |
| Feedback text (input, output, expected text, suggestions, document title; and the comment) | Same | **180 days**. The checked text only on a report (an issue or a comment) from a signed-in user who is 18+ with analytics consent on; the comment (the user's own message to us) always | Daily job nulls the text fields | `domain/feedback.ts` (`FEEDBACK_TEXT_RETENTION_DAYS`), `retention.service.ts` |
| Analytics events (no text) | BigQuery `analytics.events` | **400 days** (about 13 months) | Partition expiry, set on the table | `bigquery.sink.ts` (`ANALYTICS_RETENTION_DAYS`) |
| Daily account snapshot (plan, role, profile answers, consent, words used; no text) | BigQuery `analytics.users_daily` | **400 days** | Partition expiry; account deletion | `analytics/snapshot/users-daily.ts` |
| Anonymous id ↔ account pairs (consenting users only) | BigQuery `analytics.identities` | **400 days** after the pair was last seen | Daily job; account deletion | `analytics/snapshot/identities.sql.ts`, `bigquery.sink.ts` (`ERASE_JOB_TABLES`) |
| Dashboard aggregates (counts; uids of consenting users in `agg_health`, `agg_usage`; bot flags with IP hashes and uids in `safety.agg_risk`) | BigQuery `analytics.agg_*`, `safety.agg_risk` | Rebuilt every hour from the tables above | Hourly rebuild; account deletion (`agg_health`, `agg_usage`) | `analytics/agg/`, `bigquery.sink.ts` (`ERASE_JOB_TABLES`) |
| Admin audit log | Firestore `audit_log` | **2 years** | Daily job deletes older entries | `retention.service.ts` (`AUDIT_LOG_RETENTION_DAYS`) |
| Deletion tombstone (uid) | Firestore `blocked_users`, `reason: account_deleted` | 31 days (longer than a refresh token) | Firestore TTL on `expireAt` (maintainer turns it on) | `account.service.ts` |
| Failed BigQuery erasure (uid) | Firestore `pending_erasures` | Until the retry succeeds (usually the next daily run) | Daily job | `account.service.ts` |
| AI result cache | Redis | 6 hours | Key TTL | `utils/cache.ts` |
| Request metadata (model per request id, no text) | Memory | 2 hours | In-process expiry | `analytics/request-meta.ts` |

## Encrypted texts (safety layer)

When the safety layer is on (`SAFETY_SINK=bigquery` with `SAFETY_TEXT_KEY` set), the text of AI
requests is kept in BigQuery `safety.texts`, encrypted in the backend; no retention period is set yet
(owner decisions D2, D4 in `docs/analytics/ANALYTICS-PLAN.md` §4.2) and account deletion erases the
user's rows. What is encrypted, the key, rotation, and how the owner decrypts rows for analytics or
training (only `research_ok` rows; delete the export after use): [TEXT-ENCRYPTION.md](TEXT-ENCRYPTION.md).

## Analytics consent

A user's events carry their user id, age group, country and the linkable ids (`anon_id`,
`session_id`, device model, OS version, request id) only when `allowsPersonalData(profile)`
is true: a profile exists, the age group is not `under_18`, and analytics consent is on. In
every other case — consent off, under 18, or no profile yet (age unknown) — those fields are
stored empty, so the event cannot be joined back to the person. The daily account snapshot
(`analytics.users_daily`) follows the same rule: without consent the row has no uid, no dates,
no group, no sign-in provider and no profile answers; the role is only `user` or `staff` and words
used only a bucket (0, 1, 100, 1 000, …), so rows of different days cannot be chained to one person.
An account deleted while the job runs is left out of the load, or deleted again right after it. Event `props` and `screen`
accept only short codes (`[A-Za-z0-9_.:/+-]{1,64}`); anything else is stored as null, so
prose cannot reach BigQuery through them.

## Account deletion

`DELETE /v1/user` with a Firebase ID token from a sign-in in the last five minutes. Order and
details are in `backend/src/modules/user/account.service.ts`. Calling it again after a partial
failure finishes the job. Kept after deletion: audit-log entries about admin actions on the
account (until they expire) and one `user.erase` entry keyed by a SHA-256 of the uid.

## Jobs

`node dist/jobs/retention.js` once a day (Heroku Scheduler). After the first deploy, run it
once with `--backfill` to give older feedback an expiry date and older documents a word count.

`node dist/jobs/analytics-snapshot.js` once a day (Heroku Scheduler, after midnight UTC): writes
today's `analytics.users_daily` partition and merges `analytics.identities`. Does nothing unless
`ANALYTICS_SINK=bigquery`.
