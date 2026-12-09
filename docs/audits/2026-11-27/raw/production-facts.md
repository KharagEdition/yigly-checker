# Production facts (read-only, collected 2026-11-27 by the control chat)

Heroku app yiglychecker-api. Secret values were never printed; only names and lengths. Do not query production yourself.

## Config vars present (name, value or length)
```
ADMIN_SECRET = <set, length 64>
AI_PROVIDER = gemini
ANALYTICS_SINK = bigquery
FIREBASE_CLIENT_EMAIL = <set, length 61>
FIREBASE_PRIVATE_KEY = <set, length 1732>
FIREBASE_PROJECT_ID = <set, length 13>
GEMINI_API_KEY = <set, length 39>
JWT_SECRET = <set, length 44>
NEW_RELIC_ACCOUNT_ID = <set, length 36>
NEW_RELIC_APP_NAME = yiglychecker-api
NEW_RELIC_LICENSE_KEY = <set, length 40>
NODE_ENV = production
OPENAI_API_KEY = <set, length 164>
OPENAI_MODEL = gpt-5-nano
OPENROUTER_API_KEY = <set, length 73>
```

## Releases
```
=== yiglychecker-api Releases - Current: v38

  v     description                   user                       created_at
 ──────────────────────────────────────────────────────────────────────────────────────────────────────
  v38   Deployed web (d07628c4d147)   tashidhondup55@gmail.com   2026/11/27 12:30:20 +0530 (~ 21m ago)
  v37   Deployed web (c688dd9d4583)   tashidhondup55@gmail.com   2026/11/26 23:59:13 +0530 (~ 12h ago)
  v36   Deployed web (7d3a89c7ef7a)   tashidhondup55@gmail.com   2026/11/26 15:18:56 +0530 (~ 21h ago)
  v35   Deployed web (92c47cdc5319)   tashidhondup55@gmail.com   2026/11/26 12:11:37 +0530 (~ 24h ago)
  v34   Deployed web (111ebac97369)   tashidhondup55@gmail.com   2026/11/23 23:29:14 +0530
  v33   Deployed web (00810d37a969)   tashidhondup55@gmail.com   2026/11/22 19:25:05 +0530

```
## Dynos and add-ons
```
=== web (Eco): node dist/server.js (1)

web.1: up 2026/11/27 12:30:40 +0530 (~ 20m ago)

No add-ons for app yiglychecker-api.
```
## Last 1500 log lines: counts by kind (no request bodies)
```
1500
    130 status=200
      1 status=201
    349 status=202
     55 status=204
      3 status=304
     18 status=401
      1 status=404
      6 status=499
    375 path="/v1/events
     47 path="/v1/user/quota
     43 path="/v1/documents/Va8Knw9XinFzQF3eKG45
     28 path="/v1/grammar/check-v2
     13 path="/v1/auth/refresh
     12 path="/v1/user/profile
     12 path="/v1/documents
     10 path="/health
      9 path="/v1/user/me
      4 path="/v1/try/grammar
      3 path="/v1/tone/adjust
      2 path="/v1/auth/login
      1 path="/v1/try/tone
      1 path="/v1/translation/translate
      1 path="/v1/grammar/quick
      1 path="/v1/grammar/check
      1 path="/api-docs
0
```

## Notes
- v38 (image d07628c4d147) was deployed 2026-11-27 12:30 IST by the owner or another session; main at collection time = 3fce69ba. Which commit v38 holds is not verified.
- No Heroku add-ons at all: no Redis add-on, no Scheduler (analytics snapshot/aggregate jobs cannot be running), Eco dyno (sleeps when idle), one web dyno.
- NEW_RELIC_ACCOUNT_ID is 36 characters long (New Relic account ids are short numbers; 36 is the length of a UUID). Check what the code does with it.
- /v1/events is ~25% of all log lines (375 of 1500).

## Names in backend/.env.example that are NOT set in production (code defaults apply)
```
AI_CHAIN_RETRY_DELAY_MS
AI_ENGLISH_CHAIN_ENABLED
AI_TIBETAN_CHAIN_ENABLED
ANALYTICS_DASHBOARD_ORIGINS
ANALYTICS_MAX_BYTES_BILLED
ANTHROPIC_API_KEY
ANTHROPIC_MODEL
BIGQUERY_CHECK_RESULTS_TABLE
BIGQUERY_DATASET
BIGQUERY_EVENTS_TABLE
BIGQUERY_FEEDBACK_TABLE
BIGQUERY_LOCATION
BIGQUERY_SAFETY_DATASET
CACHE_KEY_SECRET
CORS_ORIGINS
FIREBASE_SERVICE_ACCOUNT_PATH
GEMINI_MODEL
GEOIP_DIR
JWT_ACCESS_EXPIRY
JWT_REFRESH_EXPIRY
PORT
QUICK_ENGLISH_ENABLED
QUICK_RATE_LIMIT_MAX
RATE_LIMIT_MAX_REQUESTS
RATE_LIMIT_WINDOW_MS
REDIS_URL
RULES_VS_AI_BUDGET_MS
RULES_VS_AI_ENABLED
SAFETY_DATASET
SAFETY_HASH_KEY
SAFETY_SINK
SAFETY_TEXT_KEY
SERVER_REGION
SSE_RATE_LIMIT_MAX
TIBETAN_PROMPT_HINTS_ENABLED
TIBETAN_RULES_ENABLED
USER_DAILY_QUOTA
USER_RATE_LIMIT_MAX
```
## Set in production but not in .env.example
```
```
