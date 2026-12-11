# Feedback & event tracking — one design for web, Android and iOS

Every platform follows this document. When it changes, change all three.
Backend: `POST /v1/events`, `POST /v1/feedback` (see `backend/src/modules/events`, `backend/src/modules/feedback`).
Event names: `backend/src/analytics/event-names.ts` — the only allowed names; the server rejects others.

Where the data goes:

| What | Stored in | Has user text? |
|---|---|---|
| Events (clicks, screens, AI requests) | BigQuery `yigly-checker.analytics.events` | **Never** |
| Feedback (thumbs, issues, comment, input + output text, model) | Firestore `feedback` (admin review) and BigQuery `analytics.feedback` (analysis) — one row each | The checked text only on a report (an issue or a comment) from a signed-in user who is 18+ with analytics consent on; never on a bare 👍 or 👎. Text is kept 180 days. Rules: `docs/privacy/RETENTION.md` |
| Events and crashes, **Android only** (same events, copied) | Firebase Analytics, Amplitude (events); Firebase Crashlytics (crashes) — third-party processors | **Never** (no user text; only the anonymous install id, and the opaque backend user id once signed in — never email or name). **Events go to Firebase and Amplitude only while the user's analytics consent is on** (off by default), and so does the user id to Crashlytics; no advertising id, and Amplitude keeps no IP, city, location or carrier |

---

## Part 1 — Feedback

### 1.1 Thumbs on every AI result

Show a small outlined 👍 / 👎 pair (icons, not emoji — black and white, same tokens as [PROFILE.md](PROFILE.md)) under:

| Feature | Where | `feature` |
|---|---|---|
| Grammar check | under the result summary ("N suggestions") once a check finishes | `grammar` |
| Rewrite / tone | under each version card | `tone` |
| Humanize | under the output | `humanize` |
| Translate | under the translation | `translation` |
| Write (content) | under the generated text | `content` |
| Android assistant sheet, iOS keyboard ✨ panel | under each result | the feature's name; `screen` = `assistant_sheet` / `keyboard_panel` |
| Website free tools (`/v1/try/*`) | under the result, signed out allowed | the feature's name |

Behaviour:

- **👍** — send at once (`rating: "up"`), fill the icon, show "Thanks!" for 2 s. Tapping again does nothing.
- **👎** — fill the icon and open the **"What went wrong?"** sheet (bottom sheet on phones, small popover/dialog on web):
  - Issue chips (multi-select), the subset for the feature — see 1.3.
  - Comment box, optional, 2000 chars max: placeholder "Tell us more (optional)".
  - Notice (small, `ink-3`): "Your text and the result will be sent to the Yigly team so we can improve. Don't include private information."
  - Buttons: **Send** (primary), **Cancel** (secondary).
  - **Cancel / dismiss still sends** the 👎 alone (`rating: "down"`, no issues) — one record either way, never two.
- Once sent for a result, the pair stays filled and disabled for that result.

### 1.2 Per-suggestion feedback (grammar)

In the suggestion popover/card (where Accept / Dismiss are), add a quiet text button **"Wrong suggestion?"**.
It opens the same sheet with `wrong_correction` pre-selected and sends:
`feature: "grammar"`, `rating: "down"`, `suggestion: { original, replacement, type }`, plus the sentence (or whole text up to 10 000 chars) as `inputText`.

### 1.3 Issue chips per feature

| Issue (`issues[]`) | Label | grammar | tone | humanize | translation | content | keyboard/general |
|---|---|---|---|---|---|---|---|
| `wrong_correction` | Wrong correction | ✓ | | | | | |
| `missed_error` | Missed a mistake | ✓ | | | | | |
| `wrong_translation` | Wrong translation | | | | ✓ | | |
| `changed_meaning` | Changed my meaning | ✓ | ✓ | ✓ | ✓ | | |
| `unnatural` | Sounds unnatural | | ✓ | ✓ | ✓ | ✓ | |
| `bad_tibetan` | Tibetan spelling / grammar is wrong | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `wrong_language` | Wrong language | | ✓ | ✓ | ✓ | ✓ | |
| `too_slow` | Too slow | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `offensive` | Offensive or harmful | | ✓ | ✓ | ✓ | ✓ | |
| `app_bug` | Something didn't work | | | | | | ✓ |
| `other` | Other | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

UI text is English + Tibetan through each app's existing i18n. **Add the Tibetan strings as TODO placeholders marked for native review** — do not machine-translate them.

### 1.4 "Report a problem"

An entry **Report a problem** in: web — Profile page and the editor's help/avatar menu; Android — Account tab; iOS — app home / Profile.
Form: what it's about (Grammar · Rewrite · Humanize · Translate · Write · Keyboard · Something else → `feature`, `general` for the last), issue chips (keyboard/general column), comment (**required** here), a checkbox "Include the text I'm working on" (off by default → `inputText` only when ticked). Sends `rating` omitted.

### 1.5 Feedback on a grammar check — always, and the full report

The thumbs under a grammar check must show **whenever a check has finished**, whatever it found:
- after a check with suggestions;
- after a check with **no suggestions** (the model may have missed something — that is exactly the feedback we want);
- after **Accept all** or after the last suggestion is accepted or dismissed;
- after **Check now** even when nothing new was sent to the server (results restored from the device, paragraphs already checked). Then there is no request id: send the feedback without it.

Beside the thumbs, a quiet text button **"Report a problem with this check"** opens the full report (same sheet, `mode: check`), for testers and anyone who wants to say more:
- `feature: "grammar"`; issue chips of the grammar column, `missed_error` first;
- **What happened?** — comment, required;
- **What should it be?** — optional text box, pre-filled with the current document text so the user can correct it in place → `expectedText`;
- sent automatically, with a notice saying so: the whole document text (`inputText`, up to 10 000 chars), the document id and title (`documentId`, `documentTitle`), and **every suggestion of this check with what the user did with it** (`suggestions: [{ original, replacement, type, status }]`, `status` = `pending` | `accepted` | `dismissed`), plus the last request id, model and language.
- The same "What should it be?" box is offered (optional, empty) in the 👎 sheet of every feature, so a translator can type the right translation.

Apps keep a small per-document log of accepted and dismissed suggestions for the session so the report can include them; pending = still shown.

Admins see all of this on one row (`GET /admin/feedback`, BigQuery `analytics.feedback`: `expected_text`, `suggestions`, `document_id`, `document_title`) and can open the document by id to trace it back.

### 1.6 The request

```
POST /v1/feedback            Authorization: Bearer <token>   (optional — signed-out is allowed)
{
  "feature": "translation",              // grammar|tone|translation|humanize|content|keyboard|general
  "requestId": "<the X-Request-ID of that AI call>",
  "rating": "down",                      // up|down, optional for Report a problem
  "issues": ["wrong_translation"],
  "comment": "Too formal for a text message",
  "inputText": "Hello, how are you?",    // what the user sent (≤ 10 000 chars; trim longer)
  "outputText": "…",                     // what the user saw (≤ 20 000 chars)
  "suggestion": { "original": "…", "replacement": "…", "type": "spelling" },   // grammar per-suggestion only
  "expectedText": "…",                   // what it should have been (≤ 20 000 chars), optional
  "suggestions": [{ "original": "ply", "replacement": "play", "type": "spelling", "status": "accepted" }],  // full check report
  "documentId": "…", "documentTitle": "…",   // the document the text belongs to, when there is one
  "model": "…", "provider": "…",         // from the AI response's data.meta when present
  "language": "bo", "sourceLanguage": "en", "targetLanguage": "bo", "tone": "formal", "voice": "…",
  "platform": "web",                     // web|android|ios
  "anonId": "…", "appVersion": "1.4.0", "screen": "editor"
}
→ 201 { "success": true, "data": { "id": "…" } }
```

**Request ids.** For every AI call, generate a UUID v4 in the app and send it as the `X-Request-ID` header (the server uses it as the request's id and echoes it back). Keep it with the result and send it as `requestId`. The server then stores the model that really answered, even if the app didn't receive it. (Reading the echoed `X-Request-ID` response header also works; the website can read it — CORS exposes it.)

Errors: 422 = invalid (e.g. nothing to send), 429 = too many (20/min). Show "Couldn't send — try again" and keep the sheet open; never lose the user's comment.

---

## Part 2 — Event tracking

### 2.1 One small tracker per platform

- Web: `Web/landing/src/lib/analytics.ts`. Android: a `Analytics` singleton in `data/`. iOS: `YiglyCore` (shared by app and keyboard).
- `track(event, props?, screen?)` only queues. Flush when 20 events are queued, every 10 s, and when the app goes to the background / the tab is hidden (web: `fetch(..., { keepalive: true })` on `visibilitychange`→hidden; Android `ON_STOP`; iOS `scenePhase` → background).
- Batch body: `{ platform, anonId, sessionId, appVersion, osVersion, deviceModel, locale, events: [{ event, ts, eventId, screen, props }] }`, max 50 events per request. Send the Bearer token when signed in.
- `anonId`: random UUID created on first launch, stored for good (web: `localStorage`; Android: DataStore; iOS: app-group `UserDefaults`, so the keyboard shares it). Kept across sign-in and sign-out. The server stores it (and `sessionId`, device model, OS version) only for users who allow it — 18+, analytics consent on; see `docs/privacy/RETENTION.md`.
- `sessionId`: new UUID at launch and after 30 minutes without events.
- `eventId`: UUID per event (the server de-duplicates retries with it).
- Fire-and-forget: never block or slow the UI; on failure retry the batch once, then drop it. Cap the queue at 500.
- **Never put user text in props.** Only names, ids, counts, lengths, languages, choices.
- Consent: send events regardless; the server removes the user id, age, country and the linkable ids when the user has analytics consent off, is under 18, or has no profile yet. `props` values and `screen` must be short codes (`[A-Za-z0-9_.:/+-]{1,64}`); anything else is stored as null. Debug builds may send `appVersion` ending in `-dev` so the dashboard can filter them out.

### 2.2 What to track

The server already records every AI request (`api_request`: feature, languages, model, latency, text length), sign-up and sign-in. **Don't duplicate those.** Apps add what only they can see:

| Event | When | `props` | Web | Android | iOS |
|---|---|---|---|---|---|
| `app_opened` | launch / page load | `cold_start` (bool). Web, first load of a session only: `channel` (search / ai / social / campaign / referral / direct), `source` (referring site's host name, or the `utm_source` label), `medium`, `campaign` (cleaned `utm_*` labels), `landing` (path of the first page, no query). Never the referrer's path or query | ✓ | ✓ | ✓ |
| `screen_viewed` | each screen/page; `screen` = editor, profile, documents, paywall, sign_in, tool_grammar, … | `from` | ✓ | ✓ | ✓ |
| `cta_clicked` | marketing/landing buttons | `cta` (id), `location` | ✓ | | |
| `sign_in_method_selected` | tap Google / Email | `method` | ✓ | ✓ | ✓ |
| `signup_started` | first open of sign-up | | ✓ | ✓ | ✓ |
| `onboarding_age_selected` | age chosen at sign-up | `age_group` | ✓ | ✓ | ✓ |
| `profile_updated` | profile saved | `fields` (comma list of changed field names) | ✓ | ✓ | ✓ |
| `ui_language_changed` | app language switched | `from`, `to` (en/bo) | ✓ | ✓ | ✓ |
| `writing_language_selected` | writing language picked in the editor/keyboard | `language` | ✓ | ✓ | ✓ |
| `check_requested` | user starts a check (button or auto) | `trigger` (button/auto/keyboard), `language`, `text_chars` | ✓ | ✓ | ✓ |
| `suggestion_shown` | suggestions displayed for a check | `count`, `language` | ✓ | ✓ | ✓ |
| `suggestion_accepted` / `suggestion_rejected` | user accepts / dismisses one | `type`, `language` | ✓ | ✓ | ✓ |
| `tone_selected` | rewrite style chosen | `tone` | ✓ | ✓ | ✓ |
| `humanize_voice_selected` | voice chosen | `voice` | ✓ | ✓ | ✓ |
| `translate_pair_selected` | languages chosen | `source`, `target` | ✓ | ✓ | ✓ |
| `text_copied` | copy a result | `feature` | ✓ | ✓ | ✓ |
| `document_created` / `document_opened` / `document_exported` | documents | `format` for export | ✓ | ✓ | ✓ |
| `assistant_pill_shown` / `assistant_pill_opened` / `assistant_sheet_action` / `assistant_permission_granted` | Android floating assistant | `action`, `permission` | | ✓ | |
| `keyboard_enabled` | keyboard turned on in system settings (detected on next app open) | | | ✓ | ✓ |
| `keyboard_opened` | keyboard shown (at most once per 10 min) | `host_app` only if the OS gives a bundle id; else omit | | ✓ | ✓ |
| `keyboard_action` | ✨ panel action in the keyboard | `action` (check/rewrite/humanize/translate) | | ✓ | ✓ |
| `paywall_viewed` | plan screen shown | `trigger` (limit/menu/feature) | ✓ | ✓ | ✓ |
| `plan_selected` / `purchase_started` / `purchase_failed` | buying | `plan`, `period`, `error_code` | ✓ | ✓ | ✓ |
| `free_try_used` / `free_try_limit_hit` | website free tools | `tool` | ✓ | | |
| `feedback_prompt_shown` | the 👍/👎 pair appears for a result (once per result) | `feature` | ✓ | ✓ | ✓ |
| `feedback_opened` | the "What went wrong?" sheet or Report a problem opens | `feature`, `entry` (thumbs_down/suggestion/report) | ✓ | ✓ | ✓ |
| `feedback_dismissed` | sheet closed without Send | `feature` | ✓ | ✓ | ✓ |
| `error_shown` | an error message is shown to the user | `code`, `screen` | ✓ | ✓ | ✓ |

The server adds `feedback_submitted` itself when feedback arrives.

---

## Part 3 — Dashboard queries (BigQuery)

All in project `yigly-checker`, dataset `analytics`. Exclude test accounts with `role = 'user'` where needed.

```sql
-- Which features are used most (last 30 days)
SELECT JSON_VALUE(props.feature) AS feature, COUNT(*) AS requests, COUNT(DISTINCT user_id) AS users
FROM `yigly-checker.analytics.events`
WHERE event = 'api_request' AND ts > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
GROUP BY feature ORDER BY requests DESC;

-- Which languages people write and translate in
SELECT COALESCE(JSON_VALUE(props.language), JSON_VALUE(props.source_language)) AS from_lang,
       JSON_VALUE(props.target_language) AS to_lang, COUNT(*) AS requests
FROM `yigly-checker.analytics.events`
WHERE event = 'api_request' AND ts > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
GROUP BY from_lang, to_lang ORDER BY requests DESC;

-- Thumbs up rate by feature and model
SELECT feature, model, COUNTIF(rating = 'up') AS up, COUNTIF(rating = 'down') AS down,
       ROUND(COUNTIF(rating = 'up') / NULLIF(COUNTIF(rating IS NOT NULL), 0), 2) AS up_rate
FROM `yigly-checker.analytics.feedback`
GROUP BY feature, model ORDER BY down DESC;

-- Review: every thumbs down with the text, the result, the model and the user's words
SELECT ts, feature, model, source_language, target_language, issues, comment, input_text, output_text, expected_text
FROM `yigly-checker.analytics.feedback`
WHERE rating = 'down' ORDER BY ts DESC LIMIT 100;

-- Full check reports from the team: the document, what the model suggested, what the user did, what it should be
SELECT ts, platform, document_title, document_id, comment, expected_text, input_text,
       JSON_QUERY_ARRAY(suggestions) AS suggestions
FROM `yigly-checker.analytics.feedback`
WHERE feature = 'grammar' AND suggestions IS NOT NULL ORDER BY ts DESC LIMIT 100;

-- Feedback joined to how the request went (latency, status)
SELECT f.ts, f.feature, f.rating, f.model, JSON_VALUE(e.props.latency_ms) AS latency_ms, f.comment
FROM `yigly-checker.analytics.feedback` f
LEFT JOIN `yigly-checker.analytics.events` e
  ON e.request_id = f.request_id AND e.event = 'api_request'
ORDER BY f.ts DESC LIMIT 100;

-- Daily active users per platform
SELECT DATE(ts) AS day, platform, COUNT(DISTINCT COALESCE(user_id, anon_id)) AS users
FROM `yigly-checker.analytics.events`
WHERE source = 'client' GROUP BY day, platform ORDER BY day DESC;
```

Admin API for the review queue: `GET /admin/feedback?rating=down&feature=translation&status=new`, `PATCH /admin/feedback/:id {"status":"fixed","note":"…"}`.
