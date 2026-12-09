# AI checks run on the device: what is sent and stored

Status: built 2026-12-09, **off** until the web flag is turned on (see below). Backend route
`POST /v1/device-ai/results` (`backend/src/modules/device-ai/`).

## Why

The owner wants to cut AI cost by running the English grammar check on the user's device where the
browser has a model (Chrome's built-in Gemini Nano through the Prompt API), and still keep the requests
and answers for analytics, and for training when the user consented. The device check costs us nothing,
so without this route its text and answers would never reach the store the server's AI checks use.

Quality caveat, measured 2026-11-18 ([ENGLISH-OPEN-SOURCE-ENGINES.md §6](../ai-models/ENGLISH-OPEN-SOURCE-ENGINES.md)):
Gemini Nano with the strict "minimal edits" prompt reached F0.5 about 71 against 83 for the server model,
and takes 1.4–2.6 s. That is why the client feature is behind a flag, and why every answer is stored next
to the device rules: so the gap can be measured on real text before the flag goes to everyone.

## What the client sends

Signed in only. After each on-device check, at once when online; while offline the items wait in a
queue in the browser (this account only, cleared on sign-out) and go when the browser is back online.
Items older than 7 days are dropped (by the client and the server).

```json
{ "platform": "web", "appVersion": "1.4.0",
  "items": [{ "text": "i wnat to go", "language": "en", "model": "gemini-nano",
              "engine": "chrome-prompt-api", "promptVersion": "min-1", "fieldId": "editor",
              "trigger": "pause", "fixedText": "I want to go",
              "corrections": [{ "start": 2, "end": 6, "original": "wnat", "replacement": "want", "errorType": "spelling" }],
              "latencyMs": 2400, "checkedAt": "2026-12-09T10:00:00.000Z" }] }
```

Limits: 20 items, 200 corrections each, 5,000 characters per text and the plan's characters-per-request
limit, 768 KB body, 30 batches a minute, 3,000 batches and 10,000 texts a day per account. No words are
charged for the device check or for this call.

## What is stored

Only in the safety layer (`SAFETY_SINK=bigquery` and `SAFETY_TEXT_KEY` set; otherwise `stored: false` and
nothing is kept):

- `safety.texts`, feature `device_ai`: `input_enc` = the text, `output_enc` = the model's answer, model,
  prompt version, latency and trigger. AES-256-GCM, as every other text row. A draft checked several
  times while typing is one row (`safety.hold`). The device rules' results of the same paragraph join
  this row's `rules_enc`, as they join a server AI row, so rules, device AI and (later) server AI can be
  compared.
- `safety.requests`: one row per call, provider `device`, the model, no words charged, no text.
- `research_ok` is true only for an adult with research consent at that moment (`safety/user-snapshot`),
  so **training uses only consenting users' rows**; everyone else's rows are analytics and safety only,
  and under-18 rows are never research. Account deletion erases them like other text rows.

The text is never logged; errors log the reason only.

**Treat these rows as client data.** The "model answer" comes from the user's browser, not from a model
we ran, so a modified client can send anything. Rows carry `feature = 'device_ai'` (and the calls row
`provider = 'device'`): keep them apart from server AI rows, and filter them before any training use.
`model`/`engine` are a closed list (`gemini-nano`; `chrome-prompt-api`, `chrome-proofreader-api`) and
`output_enc` says `source: 'client'`. Before training, dedupe and drop outliers (e.g. one account's flood).
