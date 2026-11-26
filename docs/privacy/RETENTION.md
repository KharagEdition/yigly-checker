# Data retention and deletion

What the backend keeps about a user, for how long, and how it goes away. The code is the
source of truth; this page names where each rule lives. Change both together.

## Retention

| Data | Where | Kept for | How it goes | Code |
| --- | --- | --- | --- | --- |
| Account (`users/{uid}`), documents (`users/{uid}/documents`) | Firestore | Until the user deletes them or the account | `DELETE /v1/documents/:id`, `DELETE /v1/user` | `document.repository.ts`, `modules/user/account.service.ts` |
| Personal dictionary (words the user added; may include people's names) | Firestore `users/{uid}/settings/dictionary`, and a copy on each of the user's signed-in devices | Until the user removes the word or deletes the account. Never logged | `POST /v1/user/dictionary` (remove), `DELETE /v1/user` (recursive delete of `users/{uid}`) | `repositories/dictionary.repository.ts`, `account.service.ts` |
| Profile, quotas, usage, limit override | Firestore, one doc per uid | Until the account is deleted | `DELETE /v1/user` | `account.service.ts` (`PER_USER_COLLECTIONS`) |
| Feedback verdict (rating, issues, model, languages) | Firestore `feedback`, BigQuery `analytics.feedback` | Firestore: until the account is deleted. BigQuery: 400 days | Account deletion; BigQuery partition expiry | `feedback.router.ts`, `bigquery.sink.ts` |
| Feedback text (input, output, expected text, suggestions, document title; and the comment) | Same | **180 days**. The checked text only on a report (an issue or a comment) from a signed-in user who is 18+ with analytics consent on; the comment (the user's own message to us) always | Daily job nulls the text fields | `domain/feedback.ts` (`FEEDBACK_TEXT_RETENTION_DAYS`), `retention.service.ts` |
| Analytics events (no text) | BigQuery `analytics.events` | **400 days** (about 13 months) | Partition expiry, set on the table | `bigquery.sink.ts` (`ANALYTICS_RETENTION_DAYS`) |
| Admin audit log | Firestore `audit_log` | **2 years** | Daily job deletes older entries | `retention.service.ts` (`AUDIT_LOG_RETENTION_DAYS`) |
| Deletion tombstone (uid) | Firestore `blocked_users`, `reason: account_deleted` | 31 days (longer than a refresh token) | Firestore TTL on `expireAt` (maintainer turns it on) | `account.service.ts` |
| Failed BigQuery erasure (uid) | Firestore `pending_erasures` | Until the retry succeeds (usually the next daily run) | Daily job | `account.service.ts` |
| AI result cache | Redis | 6 hours | Key TTL | `utils/cache.ts` |
| Request metadata (model per request id, no text) | Memory | 2 hours | In-process expiry | `analytics/request-meta.ts` |

## Analytics consent

A user's events carry their user id, age group, country and the linkable ids (`anon_id`,
`session_id`, device model, OS version, request id) only when `allowsPersonalData(profile)`
is true: a profile exists, the age group is not `under_18`, and analytics consent is on. In
every other case — consent off, under 18, or no profile yet (age unknown) — those fields are
stored empty, so the event cannot be joined back to the person. Event `props` and `screen`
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
