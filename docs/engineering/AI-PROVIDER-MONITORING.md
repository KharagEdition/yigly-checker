# Is the primary AI provider actually answering?

Fallbacks keep users answered when a provider fails, so a broken provider looks like a healthy app.
From 2026-11-05 to 2026-11-26 every OpenRouter call returned 401 and Gemini answered every English
and Tibetan request (fixed in PR #277). The production logger is silent, so nothing showed it.

## Signals (`backend/src/utils/ai-monitor.ts`)

| Signal | When | Fields |
|---|---|---|
| New Relic event `AiAnswer` | a model answered (cached results make no AI call, so no event) | `task`, `language` (`en` / `bo` / `other`), `provider`, `model`, `attempts`, `fallbackUsed`, `lastResort`, `callMs` (the answering call's time), `elapsedMs` (request start to this answer) |
| New Relic event `AiFailure` | one call to a model failed | `task`, `language`, `provider`, `model`, `errorCode`, `refused`, `httpStatus` (when there is one) |
| Heroku log line `ERROR AI provider <name> refused our account (HTTP <status>): check its API key and credit` | same as `refused`; at most once per provider per 10 minutes per dyno | none |

`refused` means 401, 402 (no credit), 403, or Gemini's "API key not valid". `lastResort` means the
first choice's provider did not answer and another one did. A single 403 can also be a host's
moderation of one request; a broken account shows as many refusals, usually 401 or 402. No signal carries user text, replies,
error messages, user ids or request ids.

Not covered: the `content` feature streams from its provider directly and records nothing. Its
primary is Gemini, so a failure there reaches users as an error instead of being hidden.

## Alert conditions (set up once in New Relic)

New Relic > Alerts > create a NRQL condition for each, and send both to an email or phone someone
reads. Traffic is low, so use a 10-minute window and "event timer" aggregation.

**1. A provider refuses us** (critical: above 0, at least once in 10 minutes):

```sql
SELECT count(*) FROM AiFailure WHERE refused IS TRUE FACET provider
```

**2. English or Tibetan is not on OpenRouter** (critical: above 20 for 30 minutes). This also catches
causes that record no refusal: a removed host, a missing `OPENROUTER_API_KEY`, a chain switched off.

```sql
SELECT percentage(count(*), WHERE provider != 'openrouter') FROM AiAnswer
WHERE (language = 'bo' AND task IN ('grammar', 'tone', 'humanize', 'translation'))
   OR (language = 'en' AND task IN ('grammar', 'tone', 'humanize'))
```

Speed by model (provider time; the stages of the whole request are on the `api_request` analytics event,
`docs/ai-models/LATENCY-AND-TRANSLATION-2026-12.md`):

```sql
SELECT percentile(callMs, 50, 90), percentile(elapsedMs, 50, 90) FROM AiAnswer FACET task, language, model SINCE 1 day ago
```

If the chains are switched off on purpose, mute condition 2. If the routing moves to another provider
(`backend/src/config/models.ts`), change the query in the same PR.

Neither condition fires when the agent itself sends nothing (no `NEW_RELIC_LICENSE_KEY`, agent
disabled). The post-deploy check below is what catches that.

## Check after every backend deploy

Run this after a local deploy and after a CI deploy.

1. In the web app, check one **new** English sentence and one **new** Tibetan sentence (a repeated
   sentence comes from the cache and calls no model).
2. Wait two minutes, then run in New Relic's query builder:

   ```sql
   SELECT count(*) FROM AiAnswer, AiFailure FACET eventType(), language, provider, model, refused SINCE 15 minutes ago
   ```

   Pass: `AiAnswer` rows with `provider = openrouter` for both `en` and `bo`, and no `refused = true`.
   No rows at all is a **fail**: New Relic is not receiving, so nothing is being watched.
3. Look for the log line:

   ```powershell
   npx --yes heroku@latest logs -a yiglychecker-api -n 1500 | Select-String "refused our account"
   ```

   Pass: no output.

### Check every chain model

The steps above only show the models that took a request, so a broken fallback stays hidden until
it is needed. Run this after a change to models, hosts, keys or AI libraries (it makes one small,
billed call per model, from a one-off dyno with the deployed build), from the repository root:

```powershell
Get-Content -Raw backend/scripts/check-ai-models.js | npx --yes heroku@latest run --no-tty -a yiglychecker-api -- node -
```

Pass: every line says `OK` and the last line says all models answered.

If a provider refuses us, check the key's config var name and the account's credit in the provider's
dashboard. Never print config var values (`heroku config`) in a chat or a ticket.
