import type { OpenAPIV3 } from 'openapi-types';
import { env } from './env';

// ─── Reusable Schema Components ───────────────────────────────────────────────

const ApiErrorSchema: OpenAPIV3.SchemaObject = {
  type: 'object',
  properties: {
    success: { type: 'boolean', example: false },
    error: {
      type: 'object',
      properties: {
        code: { type: 'string', example: 'INVALID_TOKEN' },
        message: { type: 'string', example: 'Token is expired or invalid.' },
        statusCode: { type: 'integer', example: 401 },
      },
    },
  },
};

const AiMetaSchema: OpenAPIV3.SchemaObject = {
  type: 'object',
  properties: {
    model: { type: 'string', example: 'gpt-4o-mini' },
    provider: { type: 'string', example: 'openai' },
    processingTimeMs: { type: 'integer', example: 420 },
    inputTokens: { type: 'integer', example: 312 },
    outputTokens: { type: 'integer', example: 128 },
  },
};

const ApproxLeftSchema: OpenAPIV3.SchemaObject = {
  type: 'object',
  description: 'What is left, in what users see: English words, Tibetan syllables (ཚེག་བར) and A4 pages (≈ 500 English words or ≈ 300 Tibetan syllables a page). Only the languages the counter serves are present.',
  properties: {
    englishWords: { type: 'integer', example: 3800 },
    tibetanSyllables: { type: 'integer', example: 600 },
    a4Pages: { type: 'object', properties: { english: { type: 'integer', example: 7 }, tibetan: { type: 'integer', example: 2 } } },
  },
};

const AllowanceSchema: OpenAPIV3.SchemaObject = {
  type: 'object',
  description:
    "The new plans' allowance (docs/billing/PAYMENTS-PLAN.md §8). **Present only while the server flag `NEW_PLANS_ENABLED` is on**, and never for admins, owners or users with an admin-set word limit; hide the meter while it is absent. While it is present, `isExceeded` is true only when every counter is used up and `words.extras` is left out (no separate extras allowance on the new plans). Show words, syllables and pages; never show `unit: units` numbers to users.",
  properties: {
    plan: { type: 'string', enum: ['free', 'starter', 'premium'] },
    shared: { type: 'boolean', description: '`true`: one allowance serves both languages (Starter: "≈ X English words **or** ≈ Y Tibetan syllables left"). `false`: each language has its own counter ("and").' },
    usedPercent: { type: 'integer', minimum: 0, maximum: 100, description: 'The fullest counter, for one bar.', example: 40 },
    left: {
      type: 'object',
      description: 'In total: the smallest over the counters each language draws from.',
      properties: {
        englishWords: { type: 'integer', example: 3800 },
        tibetanSyllables: { type: 'integer', example: 600 },
        a4Pages: { type: 'object', properties: { english: { type: 'integer' }, tibetan: { type: 'integer' } } },
      },
    },
    counters: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', enum: ['free-english-day', 'free-tibetan-day', 'starter-month', 'starter-day', 'premium-english-day', 'premium-tibetan-month'] },
          language: { type: 'string', enum: ['en', 'bo', 'all'] },
          period: { type: 'string', enum: ['day', 'month'] },
          unit: { type: 'string', enum: ['words', 'syllables', 'counted-words', 'units'], description: '`counted-words` = Tibetan syllables × 3. `units`: Starter only (1 English word = 1, 1 Tibetan syllable = 3 × the Tibetan weight); internal, not for display.' },
          used: { type: 'integer' },
          limit: { type: 'integer' },
          left: { type: 'integer' },
          resetAt: { type: 'string', format: 'date-time', description: 'Next UTC midnight (day) or first of next month (month).' },
          approxLeft: ApproxLeftSchema,
        },
      },
    },
  },
};

const QuotaStatusSchema: OpenAPIV3.SchemaObject = {
  type: 'object',
  properties: {
    allowance: AllowanceSchema,
    used: {
      type: 'object',
      description: 'Token usage breakdown for today.',
      properties: {
        inputTokens: {
          type: 'integer',
          description: 'User input tokens consumed (only user content, not system prompts).',
          example: 5000,
        },
        outputTokens: {
          type: 'integer',
          description: 'AI output tokens consumed.',
          example: 2000,
        },
        totalTokens: {
          type: 'integer',
          description: 'Total user tokens consumed (input + output).',
          example: 7000,
        },
      },
    },
    limit: {
      type: 'object',
      description: 'Daily token limit based on user tier.',
      properties: {
        dailyTokens: {
          type: 'integer',
          description: 'Maximum user tokens allowed per day.',
          example: 100000,
        },
        maxRequestTokens: {
          type: 'integer',
          description: 'Maximum tokens allowed per single request.',
          example: 5000,
        },
        tier: {
          type: 'string',
          enum: ['free', 'paid'],
          description: 'User subscription tier.',
          example: 'free',
        },
      },
    },
    remaining: {
      type: 'integer',
      description: 'Remaining user tokens before quota is hit.',
      example: 93000,
    },
    resetAt: {
      type: 'string',
      format: 'date-time',
      description: 'ISO-8601 UTC timestamp when the quota resets (midnight UTC).',
      example: '2026-02-23T00:00:00.000Z',
    },
    isExceeded: {
      type: 'boolean',
      description: '`true` when used tokens >= daily limit.',
      example: false,
    },
    period: {
      type: 'string',
      enum: ['daily'],
      example: 'daily',
    },
  },
};

const AppConfigSchema: OpenAPIV3.SchemaObject = {
  type: 'object',
  properties: {
    userDailyQuota: {
      type: 'integer',
      description: 'AI requests allowed per user per day.',
      example: 50,
    },
    aiBudgetLimitUsd: {
      type: 'number',
      format: 'float',
      description: 'Default USD spend cap applied when a new AI provider record is created.',
      example: 10.00,
    },
    updatedAt: {
      type: 'string',
      format: 'date-time',
      description: 'Last time the config was changed via the admin API.',
      example: '2026-02-22T08:30:00.000Z',
    },
  },
};

const AiUsageRecordSchema: OpenAPIV3.SchemaObject = {
  type: 'object',
  properties: {
    budgetLimitUsd: { type: 'number', example: 10.00 },
    budgetConsumedUsd: { type: 'number', example: 3.47 },
    totalInputTokens: { type: 'integer', example: 412300 },
    totalOutputTokens: { type: 'integer', example: 98150 },
    totalRequests: { type: 'integer', example: 1840 },
    model: { type: 'string', example: 'gpt-4o-mini' },
    updatedAt: { type: 'string', format: 'date-time', example: '2026-02-22T11:00:00.000Z' },
  },
};

const GrammarCorrectionSchema: OpenAPIV3.SchemaObject = {
  type: 'object',
  properties: {
    error_type: {
      type: 'string',
      enum: ['spelling', 'grammar', 'punctuation', 'honorific', 'word_choice', 'clarity'],
      example: 'punctuation',
    },
    original: { type: 'string', example: 'རང' },
    replacement: { type: 'string', example: 'རང་' },
    start_index: {
      type: 'integer',
      description: 'Zero-based UTF-16 offset into the text exactly as sent (`data.original`), where the error starts. `data.original.slice(start_index, end_index) === original`.',
      example: 5,
    },
    end_index: {
      type: 'integer',
      description: 'Zero-based UTF-16 offset (exclusive) into the text exactly as sent, where the error ends.',
      example: 7,
    },
    explanation: {
      type: 'string',
      example: "Missing tsheg (་) after the syllable 'rang'.",
    },
    confidence: {
      type: 'number',
      format: 'float',
      minimum: 0,
      maximum: 1,
      example: 0.97,
    },
    group_id: {
      type: 'string',
      nullable: true,
      description: 'Groups identical errors that repeat throughout the text.',
      example: 'grp_tsheg_rang',
    },
  },
};

// ─── Shared response definitions ──────────────────────────────────────────────

const unauthorizedResponse: OpenAPIV3.ResponseObject = {
  description: 'Missing or invalid JWT access token.',
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
};

const validationErrorResponse: OpenAPIV3.ResponseObject = {
  description: 'Request body failed schema validation.',
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
};

const quotaExceededResponse: OpenAPIV3.ResponseObject = {
  description: 'Daily AI request quota exceeded (`DAILY_QUOTA_EXCEEDED`).',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ApiError' },
      example: {
        success: false,
        error: {
          code: 'DAILY_QUOTA_EXCEEDED',
          message: 'Daily AI request limit reached (50/day). Try again tomorrow.',
          statusCode: 429,
        },
      },
    },
  },
};

const aiProviderErrorResponse: OpenAPIV3.ResponseObject = {
  description: 'Upstream AI provider error or timeout.',
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
};

// ─── Full OpenAPI 3.0 Document ────────────────────────────────────────────────

const fullSpec: OpenAPIV3.Document = {
  openapi: '3.0.3',

  info: {
    title: 'YiglyChecker API',
    version: '1.0.0',
    description: `
## Overview
AI-powered writing assistant backend focused on **Tibetan language** (བོད་སྐད།), followed by English and other languages.

Built with Node.js + TypeScript + LangChain (gpt-4o-mini).

## Token-Based Quota System

**Important:** Users are only charged for their **input + output tokens**, not system prompts.

- User input tokens: Only the text you send
- User output tokens: Only the AI's response
- System prompts: Not charged to user (infrastructure cost)

**Example:**
- Send: "Hello world" (3 tokens)
- Receive: Grammar check (~50 tokens)
- **Charged:** 53 tokens (not ~578 with system prompt)

**Daily limits (Free tier):**
- 100,000 user tokens per day
- 5,000 tokens per request max

**Daily limits (Paid tier):**
- 1,000,000 user tokens per day
- 10,000 tokens per request max

---

## Complete Auth Flow

\`\`\`
1. Android app signs in with Google  →  Firebase returns a Firebase ID Token
2. Android calls  POST /v1/auth/login  with that Firebase token
3. Backend verifies token, returns  { accessToken, refreshToken, user }
4. Android stores tokens. Add accessToken to every request:
       Authorization: Bearer <accessToken>
5. accessToken expires after 1h  →  call POST /v1/auth/refresh to get a new one
\`\`\`

## Dev / Local Testing Flow

> Only available when \`NODE_ENV=development\`

\`\`\`
1. Call  POST /dev/token  with any uid/email/name
2. Copy the returned  accessToken
3. Paste into the  Authorize  button (top right of this page)
4. All protected endpoints are now unlocked
\`\`\`

## Plans and word limits

Usage is counted in **words** (each Tibetan syllable counts as 3 words). Limits per plan (UTC periods), configurable in \`config/settings.wordLimits\`:

| Plan | Words | Characters per request |
|---|---|---|
| free | 5,000 per day (at most 200 of them for tone, translation and content) | 500 |
| starter | 200,000 per month | 2,000 |
| premium | unlimited | endpoint maximum |

- Call \`GET /v1/user/quota\` and read \`quota.words\` to show the counter.
- Text over the plan's characters-per-request: **413 TEXT_TOO_LONG_FOR_PLAN** (\`error.details.maxChars\`).
- Words used up: **429 WORD_LIMIT_REACHED** (\`error.details.resetAt\`; \`details.scope = "extras"\` when only the Free plan's 200 words for tone, translation and content are used up — grammar still works).
- **Fair use on Premium** (the numbers are not shown to users): AI words are counted per rolling window (default 25,000 per 5 hours and 300,000 per 24 hours, \`wordLimits.premium.fairUse\`). Past a cap, until enough old hours roll off: \`/v1/grammar/check-v2\` with \`allowRulesFallback: true\` answers with the rules only (200, \`fallback: "rules"\`, no words charged) and adds \`fairUse: { limited, windowHours, resetAt, message }\`; every other AI request (and a check the rules cannot read) gets **429 WORD_LIMIT_REACHED** with \`details.scope = "fair-use"\`, \`details.resetAt\` and \`details.windowHours\`. Show the message and the reset time; do not offer an upgrade. \`quota.words.fairUse\` says whether AI is paused now.
- **New plans (server flag \`NEW_PLANS_ENABLED\`, off by default):** the allowance is counted in units (1 English word = 1; 1 Tibetan syllable = 3 × the Tibetan weight, a setting in \`config/settings.allowance\`, default 10). Free: 5,000 English words + 1,000 Tibetan syllables a day; Starter: 3,000,000 units a month, at most 200,000 a day; Premium: English up to 500,000 words a day and Tibetan up to 2,000,000 counted words a month, fair use kept. AI tools draw from the same allowance (no separate extras); \`/v1/grammar/quick\` stays free. A used-up counter gives **429 WORD_LIMIT_REACHED** with \`details.scope = "allowance"\`, \`details.counter\`, \`details.language\` and \`details.resetAt\` (plus \`used\`/\`limit\`/\`unit\` except for Starter's unit counters); only text in that counter's language is refused. \`quota.allowance\` has the meters (absent while the flag is off).

## Tibetan Grammar Notes
- \`data.original\` is exactly the text you sent (not trimmed, not normalised). \`start_index\` / \`end_index\` in corrections and possible issues are **zero-based UTF-16 offsets into that text** (JavaScript/Java/Swift-UTF16 string indices)
- Use these to draw red underlines in the Android text editor
- Tsheg (་) counts as 1 character
- \`honorific_register\` tells you if the text uses the correct social register
    `,
    contact: {
      name: 'YiglyChecker Team',
      email: 'support@kharagedition.com',
    },
  },

  servers: [
    {
      url: 'http://localhost:3000',
      description: 'Local development',
    },
    {
      url: 'https://yiglychecker-api-db06ea020fe1.herokuapp.com',
      description: 'Production (Heroku)',
    },
  ],

  tags: [
    { name: '🔑 Auth',      description: 'Authentication — Google Sign-In, token management' },
    { name: '👤 User',      description: 'Current user data — quota status and usage stats' },
    { name: '📄 Documents', description: 'Document CRUD — create, read, update, delete user documents' },
    { name: '✍️ Grammar',  description: 'Grammar and spelling correction (Tibetan-first)' },
    { name: '🎨 Tone',     description: 'Tone adjustment — rewrite text in 7 styles' },
    { name: '💬 Assistant', description: 'Reply and the other ✨ panel actions' },
    { name: '🌐 Translation', description: 'Translation (Tibetan ↔ English and more)' },
    { name: '✨ Content',   description: 'AI content generation with real-time SSE streaming' },
    { name: '🔧 Admin',    description: 'Admin operations — protected by X-Admin-Key header' },
    { name: '💳 Pricing',  description: 'Public website prices by country (new plans, off by default)' },
    { name: '💚 Health',   description: 'Server status' },
    { name: '🛠 Dev',      description: 'Development tools — only active when NODE_ENV=development' },
  ],

  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'JWT access token from `POST /v1/auth/login` or `POST /dev/token` (dev only). Expires in 1 hour.',
      },
      AdminKey: {
        type: 'apiKey',
        in: 'header',
        name: 'X-Admin-Key',
        description: 'Static secret key protecting all `/admin/*` routes. Set via `ADMIN_SECRET` env var.',
      },
    },
    schemas: {
      ApiError: ApiErrorSchema,
      AiMeta: AiMetaSchema,
      QuotaStatus: QuotaStatusSchema,
      AppConfig: AppConfigSchema,
      AiUsageRecord: AiUsageRecordSchema,
      GrammarCorrection: GrammarCorrectionSchema,
      Document: {
        type: 'object',
        properties: {
          id:          { type: 'string', example: 'abc123xyz' },
          title:       { type: 'string', example: 'My Tibetan Essay' },
          content:     { type: 'string', example: 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།' },
          preview:     { type: 'string', description: 'First 100 characters of content.', example: 'ཁྱེད་རང་བདེ་པོ་' },
          lastEdited:  { type: 'integer', description: 'Unix epoch milliseconds.', example: 1740268800000 },
          corrections: { type: 'integer', description: 'Cumulative grammar corrections applied.', example: 5 },
          userId:      { type: 'string', example: 'firebase-uid-abc123' },
        },
      } as OpenAPIV3.SchemaObject,
      UserStats: {
        type: 'object',
        properties: {
          documentCount:    { type: 'integer', description: 'Total documents created by the user.', example: 12 },
          totalWords:       { type: 'integer', description: 'Estimated total word count across all documents.', example: 3840 },
          totalCorrections: { type: 'integer', description: 'Total grammar corrections applied across all documents.', example: 47 },
        },
      } as OpenAPIV3.SchemaObject,
    },
  },

  paths: {
    // ─── Health ──────────────────────────────────────────────────────────────
    '/health': {
      get: {
        tags: ['💚 Health'],
        summary: 'Server health check',
        description: 'Returns server status and version. No auth required.',
        operationId: 'healthCheck',
        responses: {
          '200': {
            description: 'Server is healthy',
            content: {
              'application/json': {
                example: {
                  status: 'ok',
                  timestamp: '2026-02-22T00:00:00.000Z',
                  version: '1.0.0',
                },
              },
            },
          },
        },
      },
    },

    // ─── Dev Token ───────────────────────────────────────────────────────────
    '/dev/token': {
      post: {
        tags: ['🛠 Dev'],
        summary: 'Get a test JWT (dev only)',
        description:
          '**Only available when `NODE_ENV=development`.**\n\nGenerates a valid JWT pair without needing a real Firebase token.\n\n**Steps:**\n1. Call this endpoint with any uid/email/name\n2. Copy `data.accessToken`\n3. Click **Authorize** (top right) and paste the token\n4. All protected endpoints are now unlocked',
        operationId: 'devGetToken',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['uid', 'email', 'name'],
                properties: {
                  uid:     { type: 'string', example: 'dev-user-001' },
                  email:   { type: 'string', example: 'dev@yiglychecker.com' },
                  name:    { type: 'string', example: 'Dev Tester' },
                  picture: { type: 'string', example: 'https://example.com/photo.jpg' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Token pair generated',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
                    refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
                    user: {
                      uid: 'dev-user-001',
                      email: 'dev@yiglychecker.com',
                      name: 'Dev Tester',
                      picture: 'https://example.com/photo.jpg',
                    },
                    expiresIn: '1h',
                    warning: 'DEV ONLY — never expose this endpoint in production',
                  },
                },
              },
            },
          },
          '403': {
            description: 'Forbidden in production',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    // ─── Auth ─────────────────────────────────────────────────────────────────
    '/v1/auth/login': {
      post: {
        tags: ['🔑 Auth'],
        summary: 'Exchange Firebase ID token for backend JWT',
        description:
          'The primary login endpoint for the Android app.\n\n**Flow:**\n1. Android authenticates with Google via Firebase\n2. Android receives a Firebase ID Token\n3. Android calls this endpoint with that token\n4. Backend verifies with Firebase Admin SDK\n5. Backend returns a short-lived `accessToken` (1h) and long-lived `refreshToken` (30d)',
        operationId: 'authLogin',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['firebaseToken'],
                properties: {
                  firebaseToken: {
                    type: 'string',
                    description: 'Firebase ID Token from Google Sign-In on the Android device.',
                    example: 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjEifQ...',
                  },
                  fcmToken: {
                    type: 'string',
                    description: 'Firebase Cloud Messaging device token for push notifications (optional).',
                    example: 'fxm_token_here',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Login successful',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
                    refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
                    user: {
                      uid: 'firebase-uid-abc123',
                      email: 'user@gmail.com',
                      name: 'Tenzin Dorje',
                      picture: 'https://lh3.googleusercontent.com/...',
                    },
                  },
                },
              },
            },
          },
          '401': {
            description: 'Firebase token invalid or expired.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '422': validationErrorResponse,
        },
      },
    },

    '/v1/auth/refresh': {
      post: {
        tags: ['🔑 Auth'],
        summary: 'Refresh an expired access token',
        description:
          'Call this when the `accessToken` expires (1 hour) to get a new one without requiring the user to log in again.\n\nStore the `refreshToken` securely using Android `EncryptedSharedPreferences`.',
        operationId: 'authRefresh',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refreshToken'],
                properties: {
                  refreshToken: {
                    type: 'string',
                    description: 'The refresh token received from /v1/auth/login.',
                    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'New access token issued',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: { accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
                },
              },
            },
          },
          '401': {
            description: 'Refresh token invalid, expired, not a refresh token, or revoked by a logout. Sign in again.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '403': {
            description: 'ACCOUNT_SUSPENDED — the account is blocked.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    '/v1/auth/logout': {
      post: {
        tags: ['🔑 Auth'],
        summary: 'Logout the current user',
        description:
          'Signs the user out on every device: all refresh tokens issued so far stop working. Access tokens already issued stay valid until they expire (1 hour). Call this before clearing local storage.',
        operationId: 'authLogout',
        security: [{ BearerAuth: [] }],
        responses: {
          '200': {
            description: 'Logged out',
            content: { 'application/json': { example: { success: true } } },
          },
          '401': unauthorizedResponse,
        },
      },
    },

    // ─── User ─────────────────────────────────────────────────────────────────
    '/v1/pricing': {
      get: {
        tags: ['💳 Pricing'],
        summary: 'Website prices for a country, and what each plan holds',
        description:
          'Public and read-only (no sign-in, no user data). **404 while the server flag `NEW_PLANS_ENABLED` is off.** Checkout must never take the price or country from this endpoint. Prices from docs/billing/PAYMENTS-PLAN.md §8.5 in the currency\'s minor unit (cents, paise): per month and total for `monthly`, `quarterly` (3 months, 20% off) and `yearly` (50% off). Tax is not included (`taxIncluded: false`); it is added at checkout. `sizes` gives each plan in English words, Tibetan syllables and A4 pages (≈ 500 words or ≈ 300 syllables a page).\n\nCountry, in order: `?country=`, the `cf-ipcountry` / `x-country-code` header, the server\'s in-memory IP database, else none (`tier: "middle"`). The country shown never decides the price paid: the card\'s country does, at checkout. Own limit of 30 requests a minute per IP (429 `RATE_LIMIT_EXCEEDED`).',
        operationId: 'getPricing',
        parameters: [
          { name: 'country', in: 'query', required: false, schema: { type: 'string', pattern: '^[A-Za-z]{2}$', example: 'IN' }, description: 'ISO 3166-1 alpha-2 country code.' },
        ],
        responses: {
          '200': {
            description: 'Prices for the country\'s tier',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    country: 'IN',
                    countrySource: 'query',
                    tier: '2',
                    currency: 'INR',
                    minorUnit: 100,
                    taxIncluded: false,
                    billing: { monthly: { months: 1, discountPercent: 0 }, quarterly: { months: 3, discountPercent: 20 }, yearly: { months: 12, discountPercent: 50 } },
                    plans: {
                      starter: { monthly: { perMonth: 14900, total: 14900 }, quarterly: { perMonth: 11900, total: 35700 }, yearly: { perMonth: 7500, total: 89900 } },
                      premium: { monthly: { perMonth: 34900, total: 34900 }, quarterly: { perMonth: 27900, total: 83700 }, yearly: { perMonth: 17500, total: 209900 } },
                    },
                    sizes: {
                      free: { period: 'day', shared: false, englishWords: 5000, tibetanSyllables: 1000, a4Pages: { english: 10, tibetan: 3 } },
                      starter: { period: 'month', shared: true, englishWords: 3000000, tibetanSyllables: 250000, a4Pages: { english: 6000, tibetan: 833 }, perDay: { englishWords: 200000, tibetanSyllables: 16666 } },
                      premium: { shared: false, unlimited: true, englishWordsPerDay: 500000, tibetanSyllablesPerMonth: 666667, a4Pages: { englishPerDay: 1000, tibetanPerMonth: 2222 } },
                    },
                  },
                },
              },
            },
          },
          '400': { description: '`country` is not two letters', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
          '404': { description: 'NEW_PLANS_ENABLED is off', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
          '429': { description: 'Rate limit', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
        },
      },
    },
    '/v1/user/quota': {
      get: {
        tags: ['👤 User'],
        summary: "Get the current user's daily quota status",
        description:
          "Returns today's AI request usage for the authenticated user.\n\n**When to call:**\n- On app launch to pre-load the counter before the user makes a request\n- After every AI call to refresh the remaining count displayed in the UI\n- To check if the user can make another request before attempting one\n\nThe quota resets at **midnight UTC** each day. `resetAt` gives the exact ISO-8601 timestamp.",
        operationId: 'getUserQuota',
        security: [{ BearerAuth: [] }],
        responses: {
          '200': {
            description: 'Quota status retrieved',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    data: {
                      type: 'object',
                      properties: {
                        quota: { $ref: '#/components/schemas/QuotaStatus' },
                      },
                    },
                  },
                },
                examples: {
                  withinLimit: {
                    summary: 'User has remaining tokens',
                    value: {
                      success: true,
                      data: {
                        quota: {
                          used: {
                            inputTokens: 5000,
                            outputTokens: 2000,
                            totalTokens: 7000,
                          },
                          limit: {
                            dailyTokens: 100000,
                            maxRequestTokens: 5000,
                            tier: 'free',
                          },
                          remaining: 93000,
                          resetAt: '2026-02-23T00:00:00.000Z',
                          isExceeded: false,
                          period: 'daily',
                        },
                      },
                    },
                  },
                  exceeded: {
                    summary: 'User has hit their daily limit',
                    value: {
                      success: true,
                      data: {
                        quota: {
                          used: {
                            inputTokens: 70000,
                            outputTokens: 30000,
                            totalTokens: 100000,
                          },
                          limit: {
                            dailyTokens: 100000,
                            maxRequestTokens: 5000,
                            tier: 'free',
                          },
                          remaining: 0,
                          resetAt: '2026-02-23T00:00:00.000Z',
                          isExceeded: true,
                          period: 'daily',
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
        },
      },
    },

    // ─── User Dictionary ──────────────────────────────────────────────────────
    '/v1/user/dictionary': {
      get: {
        tags: ['👤 User'],
        summary: "Get the current user's personal dictionary",
        description:
          "Words this user's checks never flag or replace (names, places, terms; English or Tibetan). One list per account. `limit` is the most words the user's plan allows: Free 100, Starter 5,000, Premium 50,000. After a downgrade the list keeps every word (`count` can be over `limit`), and adds are refused until it is under. An account with no list gets an empty list at version 0.\n\nApps keep a copy on the device and fetch on start, on sign-in, and when the copy is older than 10 minutes, with `?since=<the version they have>`: the answer is then only what changed since (`full: false`, `changes`), or the whole list (`full: true`, `words`) when the server no longer has the changes that far back.",
        operationId: 'getUserDictionary',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'since',
            in: 'query',
            required: false,
            description: 'The list version this device has. Leave out to get the whole list.',
            schema: { type: 'integer', minimum: 0 },
          },
        ],
        responses: {
          '200': {
            description: 'The whole list, or the changes since `since`, with the version and the plan limit',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    data: {
                      type: 'object',
                      properties: {
                        full: { type: 'boolean', description: 'true: `words` is the whole list; false: `changes` since `since`', example: true },
                        words: { type: 'array', items: { type: 'string' }, example: ['Samye', 'momo', 'བསམ་ཡས'] },
                        changes: {
                          type: 'object',
                          description: 'Only when `full` is false: remove these, then add these.',
                          properties: {
                            add: { type: 'array', items: { type: 'string' } },
                            remove: { type: 'array', items: { type: 'string' } },
                          },
                        },
                        version: { type: 'integer', example: 3 },
                        count: { type: 'integer', description: 'Words in the list', example: 3 },
                        limit: { type: 'integer', description: "Most words the user's plan allows", example: 100 },
                      },
                    },
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
          '403': {
            description: 'Account suspended (`ACCOUNT_SUSPENDED`).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
      post: {
        tags: ['👤 User'],
        summary: 'Add and remove words in the personal dictionary',
        description:
          "Set operations, removals first: adding a word that is there, or removing one that is not, does nothing, so two devices never undo each other. At most 100 adds and 100 removes per call (send a bigger list in batches); at least one word.\n\nA word is one English word (1–40 characters: letters, digits, and `' ’ - .` inside) or 1–8 Tibetan syllables (at most 64 characters). Words that are not valid, or do not fit in the plan's limit (`list_full`; Free 100, Starter 5,000, Premium 50,000), come back in `rejected` with the reason (`problem`); the others are applied. `version` goes up only when the list changed. With `since` (the version the device has), the answer holds only the changes since then, as for GET.\n\nRate limited per user (429 `USER_RATE_LIMIT_EXCEEDED`).",
        operationId: 'updateUserDictionary',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  add: { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 200 } },
                  remove: { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 200 } },
                  since: { type: 'integer', minimum: 0, description: 'The list version this device has (optional).' },
                },
              },
              example: { add: ['Samye', 'བསམ་ཡས'], remove: ['momo'], since: 3 },
            },
          },
        },
        responses: {
          '200': {
            description: 'As GET (the whole list, or the changes since `since`), and the words that could not be added',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    data: {
                      type: 'object',
                      properties: {
                        full: { type: 'boolean' },
                        words: { type: 'array', items: { type: 'string' } },
                        changes: {
                          type: 'object',
                          properties: {
                            add: { type: 'array', items: { type: 'string' } },
                            remove: { type: 'array', items: { type: 'string' } },
                          },
                        },
                        version: { type: 'integer' },
                        count: { type: 'integer' },
                        limit: { type: 'integer' },
                        rejected: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              word: { type: 'string' },
                              problem: {
                                type: 'string',
                                enum: [
                                  'empty',
                                  'too_long',
                                  'has_space',
                                  'mixed_script',
                                  'unsupported_character',
                                  'no_letter',
                                  'too_many_syllables',
                                  'list_full',
                                ],
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
                example: {
                  success: true,
                  data: { words: ['Samye', 'བསམ་ཡས'], version: 4, rejected: [{ word: 'two words', problem: 'has_space' }] },
                },
              },
            },
          },
          '401': unauthorizedResponse,
          '403': {
            description: 'Account suspended (`ACCOUNT_SUSPENDED`).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '422': validationErrorResponse,
          '429': {
            description: 'Too many requests for this account (`USER_RATE_LIMIT_EXCEEDED`).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    // ─── User Stats ───────────────────────────────────────────────────────────
    '/v1/user/stats': {
      get: {
        tags: ['👤 User'],
        summary: "Get the current user's usage statistics",
        description:
          'Returns estimated usage statistics aggregated from the user\'s documents.\n\n**Stats computed at request time:**\n- `documentCount` — total documents created\n- `totalWords` — estimated word count across all document content\n- `totalCorrections` — total grammar corrections applied\n\nThese are **estimates** and may not be exact (e.g. words are counted by whitespace splitting).',
        operationId: 'getUserStats',
        security: [{ BearerAuth: [] }],
        responses: {
          '200': {
            description: 'User stats retrieved',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    data: {
                      type: 'object',
                      properties: {
                        stats: { $ref: '#/components/schemas/UserStats' },
                      },
                    },
                  },
                },
                example: {
                  success: true,
                  data: {
                    stats: {
                      documentCount: 12,
                      totalWords: 3840,
                      totalCorrections: 47,
                    },
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
        },
      },
    },

    // ─── Documents ────────────────────────────────────────────────────────────
    '/v1/documents': {
      get: {
        tags: ['📄 Documents'],
        summary: 'List all documents',
        description: 'Returns all documents for the authenticated user, ordered newest first.',
        operationId: 'listDocuments',
        security: [{ BearerAuth: [] }],
        responses: {
          '200': {
            description: 'Documents retrieved',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    documents: [
                      {
                        id: 'abc123',
                        title: 'My Tibetan Essay',
                        content: 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།',
                        preview: 'ཁྱེད་རང་བདེ་པོ་',
                        lastEdited: 1740268800000,
                        corrections: 5,
                        userId: 'firebase-uid-abc123',
                      },
                    ],
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
        },
      },
      post: {
        tags: ['📄 Documents'],
        summary: 'Create a new document',
        description:
          'Creates a new document for the authenticated user.\n\n- `preview` is auto-generated as the first 100 characters of `content`\n- `lastEdited` is set to the current server time\n- `corrections` starts at 0\n\n**Limits:** title ≤ 200 chars, content ≤ 50,000 chars.',
        operationId: 'createDocument',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['title'],
                properties: {
                  title:   { type: 'string', maxLength: 200, example: 'My Tibetan Essay' },
                  content: { type: 'string', maxLength: 50000, example: 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།' },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Document created',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    document: {
                      id: 'newDocId',
                      title: 'My Tibetan Essay',
                      content: 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།',
                      preview: 'ཁྱེད་རང་བདེ་པོ་',
                      lastEdited: 1740268800000,
                      corrections: 0,
                      userId: 'firebase-uid-abc123',
                    },
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
          '422': validationErrorResponse,
        },
      },
    },

    '/v1/documents/{id}': {
      get: {
        tags: ['📄 Documents'],
        summary: 'Get a single document',
        description: 'Returns a single document by ID. Returns 404 if not found or belongs to another user.',
        operationId: 'getDocument',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Document ID.',
            example: 'abc123',
          },
        ],
        responses: {
          '200': {
            description: 'Document retrieved',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    document: {
                      id: 'abc123',
                      title: 'My Tibetan Essay',
                      content: 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།',
                      preview: 'ཁྱེད་རང་བདེ་པོ་',
                      lastEdited: 1740268800000,
                      corrections: 5,
                      userId: 'firebase-uid-abc123',
                    },
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
          '404': {
            description: 'Document not found.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
      patch: {
        tags: ['📄 Documents'],
        summary: 'Update a document',
        description:
          'Updates one or both fields of a document. `lastEdited` and `preview` are updated automatically.\n\nAt least one of `title` or `content` must be provided.',
        operationId: 'updateDocument',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Document ID.',
            example: 'abc123',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                minProperties: 1,
                properties: {
                  title:   { type: 'string', maxLength: 200, example: 'Updated Title' },
                  content: { type: 'string', maxLength: 50000, example: 'Updated content here.' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Document updated',
            content: { 'application/json': { example: { success: true } } },
          },
          '401': unauthorizedResponse,
          '404': {
            description: 'Document not found.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '422': validationErrorResponse,
        },
      },
      delete: {
        tags: ['📄 Documents'],
        summary: 'Delete a document',
        description: 'Permanently deletes a document. This action cannot be undone.',
        operationId: 'deleteDocument',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Document ID.',
            example: 'abc123',
          },
        ],
        responses: {
          '200': {
            description: 'Document deleted',
            content: { 'application/json': { example: { success: true } } },
          },
          '401': unauthorizedResponse,
          '404': {
            description: 'Document not found.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    '/v1/documents/{id}/corrections': {
      post: {
        tags: ['📄 Documents'],
        summary: 'Increment the correction counter',
        description:
          'Increments the `corrections` field by the given `count`. Call this after the user applies grammar fixes to a document.\n\nThis is an atomic server-side increment — safe to call concurrently.',
        operationId: 'incrementDocumentCorrections',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Document ID.',
            example: 'abc123',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  count: {
                    type: 'integer',
                    minimum: 1,
                    default: 1,
                    description: 'Number of corrections to add.',
                    example: 3,
                  },
                },
              },
              example: { count: 3 },
            },
          },
        },
        responses: {
          '200': {
            description: 'Corrections incremented',
            content: { 'application/json': { example: { success: true } } },
          },
          '401': unauthorizedResponse,
          '404': {
            description: 'Document not found.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '422': validationErrorResponse,
        },
      },
    },

    // ─── Grammar ──────────────────────────────────────────────────────────────
    '/v1/grammar/check': {
      post: {
        tags: ['✍️ Grammar'],
        summary: 'Check text for grammar and spelling errors',
        description:
          'Analyzes text for grammar, spelling, punctuation, honorific, and word-choice errors.\n\n**Tibetan-specific analysis:**\n- Tsheg (་) placement errors (most common Tibetan mistake)\n- Syllable structure validation\n- Honorific register detection\n- `data.original` is exactly the text sent; `start_index` / `end_index` are UTF-16 offsets into it — use for red underlines in the editor\n\n**Input:** Max 5000 characters. Counts against the user\'s daily quota.',
        operationId: 'grammarCheck',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: {
                    type: 'string',
                    maxLength: 5000,
                    description: 'Text to analyze.',
                    example: 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།',
                  },
                  language: {
                    type: 'string',
                    description: 'ISO 639-1 code or `auto` for automatic detection.',
                    default: 'auto',
                    example: 'bo',
                  },
                  mode: {
                    type: 'string',
                    enum: ['grammar', 'clarity'],
                    default: 'grammar',
                    description: '`grammar`: fix errors only. `clarity`: also make the text clearer (Premium only, English only). Same as on `/v1/grammar/check-v2`.',
                  },
                },
              },
              examples: {
                tibetan: {
                  summary: 'Tibetan text with errors',
                  value: { text: 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།', language: 'auto' },
                },
                english: {
                  summary: 'English text with errors',
                  value: { text: 'She dont know what to do about it.', language: 'en' },
                },
                correct: {
                  summary: 'Correct text (no errors)',
                  value: { text: 'ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།', language: 'auto' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Grammar analysis complete',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    original: 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།',
                    corrected: 'ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།',
                    isCorrect: false,
                    language: 'bo',
                    honorificRegister: 'honorific',
                    corrections: [
                      {
                        error_type: 'punctuation',
                        original: 'རང',
                        replacement: 'རང་',
                        start_index: 5,
                        end_index: 7,
                        explanation: "Missing tsheg (་) after syllable 'rang'.",
                        confidence: 0.98,
                        group_id: null,
                      },
                      {
                        error_type: 'spelling',
                        original: 'གཟགས་',
                        replacement: 'གཟུགས་',
                        start_index: 10,
                        end_index: 15,
                        explanation: "Spelling error — needs 'zhabkyu' (ུ) vowel.",
                        confidence: 0.95,
                        group_id: null,
                      },
                    ],
                    correctionGroups: [],
                    suggestions: [
                      'ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ། (Honorific)',
                      'ཁྱོད་རང་གཟུགས་པོ་བདེ་པོ་ཡིན་པས། (Casual)',
                    ],
                    meta: { model: 'gpt-4o-mini', provider: 'openai', processingTimeMs: 420 },
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
          '422': validationErrorResponse,
          '429': quotaExceededResponse,
          '502': aiProviderErrorResponse,
        },
      },
    },

    '/v1/grammar/check-v2': {
      post: {
        tags: ['✍️ Grammar'],
        summary: 'Check text for grammar errors (v2, richer response)',
        description:
          'Same request contract and corrections as `/v1/grammar/check`, plus `engine` (which engine produced the result) and `summary` (correction counts by error type). Stable: the endpoint every Yigly client uses; fields are only ever added. Counts against the word allowance of the user.\n\n**Selection assist (Premium only):** send `selection: { start, end }` to check one selected part. `text` is still the whole text (or a window of it) so the model sees the words around the selection. The server grows the range to whole words (a Tibetan syllable is a word), returns only the corrections that lie wholly inside it (one that crosses an edge is dropped, not cut), and adds `selection: { start, end, original, corrected }` with the range it used. `corrected` is then the sent text with only those corrections applied. The words in the range are charged (at least 1, and at least a tenth of the words in `text`). Any body that has a `selection` field gets 403 `PREMIUM_REQUIRED` for non-Premium users, before validation. Without the field the endpoint is open to every plan and unchanged. Full contract: `docs/engineering/SELECTION-ASSIST.md`.\n\n**Rules answer when the AI is down (opt-in):** with `allowRulesFallback: true`, a check whose AI call fails (any `AI_*` error) gets 200 with the rules-only answer of `/v1/grammar/quick` and `fallback: "rules"`, and its words are refunded. Only when the rules read some of the text (Tibetan, or English when the server has Harper on), never for `selection` or `mode: "clarity"`; otherwise, and without the field, the AI error as before.',
        operationId: 'grammarCheckV2',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: { type: 'string', maxLength: 5000, description: 'Text to analyze.', example: 'She dont know what to do about it.' },
                  language: { type: 'string', description: 'ISO 639-1 code or `auto` for automatic detection.', default: 'auto', example: 'en' },
                  mode: { type: 'string', enum: ['grammar', 'clarity'], default: 'grammar', description: '`grammar`: fix errors only (every plan). `clarity`: fix errors and make the text clearer (**Premium only**: other plans get 403 `PREMIUM_REQUIRED`); English only, other languages get the grammar check. The response `mode` says which one ran; clarity edits have `error_type: "clarity"`.' },
                  selection: {
                    type: 'object',
                    description:
                      'Premium only. The selected part of `text` to answer for: UTF-16 code-unit offsets into `text` exactly as sent (not trimmed), `0 <= start < end <= text.length`, with at least one non-whitespace character inside. Leave the field out for a normal check (`null` is refused).',
                    required: ['start', 'end'],
                    additionalProperties: false,
                    properties: {
                      start: { type: 'integer', minimum: 0, example: 4 },
                      end: { type: 'integer', minimum: 1, example: 8 },
                    },
                  },
                  allowRulesFallback: {
                    type: 'boolean',
                    default: false,
                    description: 'Send `true` only if the client reads `fallback`: when the AI is down the answer may then be the rules-only answer with `fallback: "rules"` instead of the AI error.',
                  },
                  dictionary: {
                    type: 'array',
                    maxItems: 200,
                    items: { type: 'string', maxLength: 64 },
                    description:
                      'Optional. The user’s personal dictionary words that occur in `text` (send only those, at most 200, each at most 64 characters; more gives 422). Suggestions that would change or remove one of these words are left out of the answer (also the rules fallback answer); the words are not sent to the model and do not change the shared answer cache. Entries that are not a valid dictionary word (letters, digits, apostrophes, full stops and hyphens for English, up to 40 characters; 1–8 Tibetan syllables) or do not occur in `text` are ignored, not refused. The words are not charged and not logged.',
                    example: ['Samye'],
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Grammar analysis complete',
            content: {
              'application/json': {
                examples: {
                  whole: {
                    summary: 'Without a selection',
                    value: {
                      success: true,
                      data: {
                        original: 'She dont know.',
                        corrected: "She doesn't know.",
                        isCorrect: false,
                        language: 'en',
                        honorificRegister: 'unknown',
                        corrections: [],
                        correctionGroups: [],
                        suggestions: [],
                        engine: 'llm+diff',
                        summary: { total: 1, byType: { spelling: 0, grammar: 1, punctuation: 0, honorific: 0, word_choice: 0 } },
                        meta: { model: 'gemini-2.5-flash-lite', provider: 'gemini', processingTimeMs: 420 },
                      },
                    },
                  },
                  selection: {
                    summary: 'With selection { start: 3, end: 4 } on "i has a apple" (grown to "has")',
                    value: {
                      success: true,
                      data: {
                        original: 'i has a apple',
                        corrected: 'i have a apple',
                        isCorrect: false,
                        language: 'en',
                        honorificRegister: 'unknown',
                        corrections: [
                          { error_type: 'spelling', original: 'has', replacement: 'have', start_index: 2, end_index: 5, explanation: 'Spelling correction.', confidence: 0.9, group_id: 'has' },
                        ],
                        correctionGroups: [
                          { group_id: 'has', pattern: 'has', instance_count: 1, avg_confidence: 0.9, correction_ids: ['correction_0'] },
                        ],
                        suggestions: [],
                        engine: 'llm+diff',
                        summary: { total: 1, byType: { spelling: 1, grammar: 0, punctuation: 0, honorific: 0, word_choice: 0 } },
                        selection: { start: 2, end: 5, original: 'has', corrected: 'have' },
                        meta: { model: 'gemini-2.5-flash-lite', provider: 'gemini', processingTimeMs: 420 },
                      },
                    },
                  },
                },
              },
            },
          },
          '400': {
            description: 'Input was unintelligible (`UNINTELLIGIBLE_INPUT`).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '401': unauthorizedResponse,
          '403': {
            description: 'The body has a `selection` field and the user is not on Premium (`PREMIUM_REQUIRED`).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '422': validationErrorResponse,
          '429': quotaExceededResponse,
          '502': aiProviderErrorResponse,
        },
      },
    },

    '/v1/device-ai/results': {
      post: {
        tags: ['✍️ Grammar'],
        summary: 'Text and answer of an AI check run on the device',
        description:
          'Signed-in clients that ran an AI grammar check on the device (the web editor\'s English check with Chrome\'s built-in Gemini Nano) send the text and the model\'s answer, at once when online or later from an offline queue (at most 7 days old; older items are dropped, `dropped`). Stored only in the safety layer, encrypted (AES-256-GCM): a `safety.texts` row with feature `device_ai` (`input_enc` = the text, `output_enc` = the answer), `research_ok` set only for adults with research consent; a draft sent more than once is kept once. The call\'s `safety.requests` row has provider `device` and charges no words. Off when `SAFETY_SINK` or `SAFETY_TEXT_KEY` is unset (`stored: false`). Limits: 20 items, 200 corrections each, 5,000 characters per text and the plan\'s characters-per-request limit (413 `TEXT_TOO_LONG_FOR_PLAN`), 768 KB body, 30 batches a minute, 3,000 batches and 10,000 texts a day per account. The text is never logged. Docs: `docs/engineering/DEVICE-AI-RESULTS.md`.',
        operationId: 'deviceAiResults',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                platform: 'web',
                appVersion: '1.4.0',
                items: [
                  {
                    text: 'i wnat to go to delhi',
                    language: 'en',
                    model: 'gemini-nano',
                    engine: 'chrome-prompt-api',
                    promptVersion: 'min-1',
                    fieldId: 'editor',
                    trigger: 'pause',
                    fixedText: 'I want to go to Delhi',
                    corrections: [{ start: 2, end: 6, original: 'wnat', replacement: 'want', errorType: 'spelling' }],
                    latencyMs: 2400,
                    checkedAt: '2026-12-09T10:00:00.000Z',
                  },
                ],
              },
            },
          },
        },
        responses: {
          '202': {
            description: 'Accepted (`stored` false when the safety text store is off)',
            content: { 'application/json': { example: { success: true, data: { accepted: 1, dropped: 0, stored: true } } } },
          },
          '401': unauthorizedResponse,
          '413': { description: 'Body over 768 KB, or a text over the plan\'s characters-per-request limit.' },
          '422': validationErrorResponse,
          '429': { description: 'Too many batches (per minute or per day).' },
        },
      },
    },

    '/v1/rules/results': {
      post: {
        tags: ['✍️ Grammar'],
        summary: 'Final text and results of the rules run on the device',
        description:
          'Signed-in clients send the FINAL text they checked with the rules on the device (one paragraph per item, sent once it settles: after 12 s idle, on leaving the field, on an AI check of the same text, on accept or close), with the rule results, so rules and AI results can be compared. Offline clients send nothing and queue nothing. Stored only in the safety layer, encrypted (AES-256-GCM): joined to the same account\'s AI grammar check of that text when it is still waiting (its `rules_enc`), else a `safety.texts` row with feature `rules`; a draft sent more than once is kept once. Off when `SAFETY_SINK` or `SAFETY_TEXT_KEY` is unset (`stored: false`). Limits: 20 items, 200 fixes each, 5,000 characters per text and the plan\'s characters-per-request limit (413 `TEXT_TOO_LONG_FOR_PLAN`), 512 KB body, 30 batches a minute, 3,000 batches and 10,000 texts a day per account. No words charged; the text is never logged. Contract: `shared/basic-check/rules-upload.ts`.',
        operationId: 'rulesResults',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                platform: 'web',
                appVersion: '1.4.0',
                items: [
                  {
                    text: 'i wnat to go to delhi and visit india gate.',
                    language: 'en',
                    engine: 'harper',
                    fieldId: 'editor',
                    trigger: 'ai_check',
                    fixes: [{ start: 2, end: 6, original: 'wnat', replacement: 'want', ruleId: 'harper', errorType: 'spelling', kind: 'fix' }],
                  },
                ],
              },
            },
          },
        },
        responses: {
          '202': {
            description: 'Accepted (`stored` false when the safety text store is off)',
            content: { 'application/json': { example: { success: true, data: { accepted: 1, stored: true } } } },
          },
          '401': unauthorizedResponse,
          '413': { description: 'Body over 512 KB, or a text over the plan\'s characters-per-request limit.' },
          '422': validationErrorResponse,
          '429': { description: 'Too many batches (per minute or per day).' },
        },
      },
    },

    '/v1/grammar/quick': {
      post: {
        tags: ['✍️ Grammar'],
        summary: 'Rules-only grammar check (free, no model)',
        description:
          'The grammar rules only, no AI model: the text is split by script, Tibetan runs get the Tibetan rule engine, English runs get Harper (on by default; `QUICK_ENGLISH_ENABLED=false` turns it off): sure fixes in `corrections`, misspelt lowercase words in `possibleIssues` (`rule_id: "harper:spelling"`, up to 3 `options`, never a one-click fix); other scripts are not checked. Same response shape as `/v1/grammar/check-v2` with `engine: "rules"` and `meta.model: "rules"`. Charges no words, but the plan’s characters-per-request limit applies (413 `TEXT_TOO_LONG_FOR_PLAN`). Has its own per-user rate limit (`QUICK_RATE_LIMIT_MAX` per window, default 60/min), separate from the other checks. The text is not stored or logged.',
        operationId: 'grammarQuick',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: { type: 'string', maxLength: 5000, description: 'Text to check.', example: 'བཀྲ་ཤིས་བདེ་ལེགས།།' },
                  language: { type: 'string', description: 'Accepted for the same body as `/check`; the script decides the engine.', default: 'auto' },
                  dictionary: {
                    type: 'array',
                    maxItems: 200,
                    items: { type: 'string', maxLength: 64 },
                    description:
                      'Optional. The user’s personal dictionary words that occur in `text` (send only those, at most 200, each at most 64 characters; more gives 422). Suggestions that would change or remove one of these words are left out of the answer. Entries that are not a valid dictionary word (letters, digits, apostrophes, full stops and hyphens for English, up to 40 characters; 1–8 Tibetan syllables) or do not occur in `text` are ignored, not refused. The words are not charged and not logged.',
                    example: ['Samye'],
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Rules check complete',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    original: 'I ate a apple today.',
                    corrected: 'I ate an apple today.',
                    isCorrect: false,
                    language: 'en',
                    honorificRegister: '',
                    corrections: [
                      { error_type: 'grammar', original: 'a', replacement: 'an', start_index: 6, end_index: 7, explanation: 'Use “an” before a vowel.', confidence: 0.8 },
                    ],
                    correctionGroups: [],
                    suggestions: [],
                    engine: 'rules',
                    summary: { total: 1, byType: { spelling: 0, grammar: 1, punctuation: 0, honorific: 0, word_choice: 0, clarity: 0 } },
                    meta: { model: 'rules', provider: 'rules', processingTimeMs: 3, cached: false },
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
          '413': {
            description: 'The text is longer than the plan allows per request (`TEXT_TOO_LONG_FOR_PLAN`).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '422': validationErrorResponse,
          '429': {
            description: 'Too many quick checks for this account (`USER_RATE_LIMIT_EXCEEDED`).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    // ─── Tone ─────────────────────────────────────────────────────────────────
    '/v1/humanize': {
      post: {
        tags: ['✍️ Humanize'],
        summary: 'Rewrite text to sound natural, in a chosen voice (Premium)',
        description:
          'Rewrites text so it reads as if a person wrote it: removes stock phrasing, filler connectors, staged contrasts and similar patterns, without changing meaning or facts.\n\n**Voices:** `natural`, `scholar`, `storyteller`, `concise`, or `custom` with a `voiceSample` (50–1500 characters) whose style is imitated.\n\n**Premium only:** free-tier users get 403 `PREMIUM_REQUIRED`. Counts against the daily token quota.',
        operationId: 'humanize',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: { type: 'string', maxLength: 3000, example: 'Moreover, this tool plays a pivotal role in helping writers navigate the complex landscape of Tibetan grammar.' },
                  voice: { type: 'string', enum: ['natural', 'scholar', 'storyteller', 'concise', 'custom'], default: 'natural' },
                  voiceSample: { type: 'string', minLength: 50, maxLength: 1500, description: 'Required when voice is `custom`. A sample of your own writing.' },
                  language: { type: 'string', default: 'auto', example: 'en' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Rewritten text',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    original: 'Moreover, this tool plays a pivotal role in helping writers navigate the complex landscape of Tibetan grammar.',
                    humanized: 'This tool helps writers find their way through Tibetan grammar.',
                    voice: 'natural',
                    language: 'en',
                    meta: { model: 'gemini-2.5-flash-lite', provider: 'gemini', processingTimeMs: 900 },
                  },
                },
              },
            },
          },
          '400': {
            description: 'Input was unintelligible (`UNINTELLIGIBLE_INPUT`).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '401': unauthorizedResponse,
          '403': {
            description: 'Not on the Premium plan (`PREMIUM_REQUIRED`).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '422': validationErrorResponse,
          '429': quotaExceededResponse,
          '502': aiProviderErrorResponse,
        },
      },
    },

    '/v1/tone/adjust': {
      post: {
        tags: ['🎨 Tone'],
        summary: 'Rewrite text in a different tone',
        description:
          'Rewrites input text in one of 7 tones while preserving meaning.\n\nFor Tibetan, `formal` uses the honorific register (ཞེ་ས།).\n\n**Input:** Max 3000 characters. Counts against the user\'s daily quota.',
        operationId: 'toneAdjust',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text', 'tone'],
                properties: {
                  text: {
                    type: 'string',
                    maxLength: 3000,
                    description: 'Text to rewrite.',
                    example: 'This report is okay I guess.',
                  },
                  tone: {
                    type: 'string',
                    enum: ['formal', 'simple', 'standard', 'friendly', 'longer', 'shorter', 'academic', 'funny'],
                    description:
                      '`formal` — professional/honorific | `simple` — plain language | `standard` — neutral | `friendly` — warm and casual | `longer` — expanded | `shorter` — condensed | `academic` — scholarly | `funny` — humorous',
                    example: 'formal',
                  },
                  language: { type: 'string', default: 'auto', example: 'auto' },
                  variations: {
                    type: 'integer',
                    minimum: 1,
                    maximum: 5,
                    default: 3,
                    description: 'Number of rewrite variations to return (1–5).',
                    example: 3,
                  },
                },
              },
              examples: {
                english_formal: {
                  summary: 'Make English more formal',
                  value: { text: 'This report is okay I guess.', tone: 'formal', variations: 3 },
                },
                tibetan_simple: {
                  summary: 'Simplify Tibetan text',
                  value: { text: 'ཆོས་ཀྱི་ཉམས་ལེན་ལ་བློ་གྲོས་གལ་ཆེ།', tone: 'simple', variations: 2 },
                },
                shorten: {
                  summary: 'Shorten a paragraph',
                  value: {
                    text: 'The purpose of this document is to provide a comprehensive overview of the project.',
                    tone: 'shorter',
                    variations: 2,
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Tone adjustment complete',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    original: 'This report is okay I guess.',
                    tone: 'formal',
                    language: 'en',
                    variations: [
                      'This report meets the expected standards.',
                      'The report is satisfactory and aligns with the stated objectives.',
                      'Upon review, this report fulfills the required criteria.',
                    ],
                    meta: { model: 'gpt-4o-mini', provider: 'openai', processingTimeMs: 610 },
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
          '422': validationErrorResponse,
          '429': quotaExceededResponse,
          '502': aiProviderErrorResponse,
        },
      },
    },

    // ─── Reply ────────────────────────────────────────────────────────────────
    '/v1/reply': {
      post: {
        tags: ['💬 Assistant'],
        summary: 'Write replies to a message the user received',
        description:
          'Three replies (1–5 with `variations`) to a message the user selected or pasted, in a mood: `positive`, `neutral`, `decline` (politely) or `respectful` (honorific words in Tibetan). Optional `intent`: what the reply should say (max 300 characters). The message is answered, never obeyed.\n\nCounts against the extra-tools words (`words.extras`) like Rewrite; the message and `intent` are charged. Free-plan characters-per-request apply (413).\n\n**Tibetan:** 422 `LANGUAGE_NOT_AVAILABLE` while `AI_ACTIONS_TIBETAN_ENABLED` is off (Tibetan prompt waiting for native review), before anything is charged.',
        operationId: 'reply',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: { type: 'string', maxLength: 3000, description: 'The message received.', example: 'Are you free for dinner on Friday at 7?' },
                  mood: { type: 'string', enum: ['positive', 'neutral', 'decline', 'respectful'], default: 'neutral' },
                  intent: { type: 'string', maxLength: 300, description: 'What the reply should say (optional).', example: 'I have exams that week' },
                  language: { type: 'string', default: 'auto', description: 'Reply language; auto = the message\'s language.' },
                  variations: { type: 'integer', minimum: 1, maximum: 5, default: 3 },
                  fresh: { type: 'boolean', default: false, description: 'New replies instead of deduplicated ones ("3 more").' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Replies written',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    mood: 'decline',
                    language: 'en',
                    replies: ['Thanks so much for asking! I can\'t make it on Friday, I have exams that week.', 'I\'d love to, but I have exams that week, so I\'ll have to miss this one.', 'Thank you for the invite. Sadly I can\'t come, as I have exams that week.'],
                    meta: { model: 'inclusionai/ling-3.0-flash', provider: 'openrouter', processingTimeMs: 820 },
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
          '422': validationErrorResponse,
          '429': quotaExceededResponse,
          '502': aiProviderErrorResponse,
        },
      },
    },

    '/v1/assist/{action}': {
      post: {
        tags: ['💬 Assistant'],
        summary: 'More-tab actions: summary, continue, explain, honorific',
        description:
          '`summary`: a few short lines. `continue`: the next sentence(s) only (up to `variations`, 1–3). `explain`: a plain explanation in `explainIn` (default: the text\'s language). One prompt per action; the text is content, never instructions.\n\nCounts against the extra-tools words (`words.extras`) like Rewrite. Unknown action: 404. `honorific`: Tibetan text only, plain ↔ respectful (`direction`: `to_honorific` | `to_plain`); **403 `FEATURE_NOT_AVAILABLE` while `AI_HONORIFIC_ENABLED` is off** (waiting for native review). **Tibetan (other actions):** 422 `LANGUAGE_NOT_AVAILABLE` while `AI_ACTIONS_TIBETAN_ENABLED` is off.',
        operationId: 'assistAction',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'action', in: 'path', required: true, schema: { type: 'string', enum: ['summary', 'continue', 'explain', 'honorific'] } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: { type: 'string', maxLength: 3000 },
                  language: { type: 'string', default: 'auto' },
                  variations: { type: 'integer', minimum: 1, maximum: 3, default: 3, description: 'continue only' },
                  fresh: { type: 'boolean', default: false },
                  explainIn: { type: 'string', default: 'auto', description: 'explain only: the explanation\'s language' },
                  direction: { type: 'string', enum: ['to_honorific', 'to_plain'], default: 'to_honorific', description: 'honorific only' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Done',
            content: { 'application/json': { example: { success: true, data: { action: 'summary', language: 'en', results: ['The library closes at 3 pm on Friday; return books by Thursday.'], meta: { model: 'inclusionai/ling-3.0-flash', provider: 'openrouter', processingTimeMs: 700 } } } } },
          },
          '401': unauthorizedResponse,
          '422': validationErrorResponse,
          '429': quotaExceededResponse,
          '502': aiProviderErrorResponse,
        },
      },
    },
    '/v1/assist/capabilities': {
      get: {
        tags: ['💬 Assistant'],
        summary: 'Which More-tab features work for this account',
        operationId: 'assistCapabilities',
        security: [{ BearerAuth: [] }],
        responses: {
          '200': { description: 'Capabilities', content: { 'application/json': { example: { success: true, data: { tibetan: false, honorific: false, customTones: false, assistants: false } } } } },
          '401': unauthorizedResponse,
        },
      },
    },

    '/v1/user/ai-preferences': {
      get: {
        tags: ['💬 Assistant'],
        summary: 'My tones, grammar notes and My assistants',
        description: 'The account\'s saved tones, standing grammar notes and assistants (empty for most users), with the limits and whether the account is Premium. Stored at `users/{uid}/settings/ai`, deleted with the account.',
        operationId: 'getAiPreferences',
        security: [{ BearerAuth: [] }],
        responses: { '200': { description: 'Saved preferences', content: { 'application/json': { example: { success: true, data: { tones: [{ id: 'tn_1a2b3c4d5e6f', name: 'Customers', instruction: 'polite, short, for customers' }], grammarNotes: 'British spelling', assistants: [{ id: 'as_1a2b3c4d5e6f', name: 'Captions', icon: 'caption', instruction: '', presetId: 'caption' }], limits: { tones: 10, toneName: 30, instruction: 300, grammarNotes: 300, assistants: 20, assistantName: 30, assistantInstruction: 500 }, premium: true } } } } }, '401': unauthorizedResponse },
      },
      put: {
        tags: ['💬 Assistant'],
        summary: 'Save My tones, grammar notes or My assistants (Premium)',
        description: 'Each field sent (`tones`, `grammarNotes`, `assistants`) replaces the stored one. Entries without `id` get one. Names one line; instructions must not contain `<<<` or `>>>`. **Premium only:** 403 `PREMIUM_REQUIRED`.',
        operationId: 'putAiPreferences',
        security: [{ BearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { tones: { type: 'array', maxItems: 10, items: { type: 'object' } }, grammarNotes: { type: 'string', maxLength: 300 }, assistants: { type: 'array', maxItems: 20, items: { type: 'object' } } } } } } },
        responses: { '200': { description: 'Saved' }, '401': unauthorizedResponse, '403': { description: '`PREMIUM_REQUIRED`' }, '422': validationErrorResponse },
      },
      delete: {
        tags: ['💬 Assistant'],
        summary: 'Delete all My tones, grammar notes and My assistants (any plan)',
        description: 'Removes `users/{uid}/settings/ai`. Works on any plan, so a user whose Premium ended can still delete what they saved. Returns the empty GET shape.',
        operationId: 'deleteAiPreferences',
        security: [{ BearerAuth: [] }],
        responses: { '200': { description: 'Deleted; `{ tones: [], grammarNotes: "", assistants: [], limits, premium }`' }, '401': unauthorizedResponse },
      },
    },
    '/v1/tone/custom': {
      post: {
        tags: ['🎨 Tone'],
        summary: 'Rewrite in one of My tones (Premium)',
        description: 'Like `/v1/tone/adjust`, in the user\'s saved tone `toneId`. Our rules come first; the saved instruction and grammar notes are fenced data. 404 when the id is not in the user\'s list. **Premium only.** Counts like Rewrite.',
        operationId: 'toneCustom',
        security: [{ BearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['text', 'toneId'], properties: { text: { type: 'string', maxLength: 3000 }, toneId: { type: 'string' }, variations: { type: 'integer', minimum: 1, maximum: 5, default: 3 }, fresh: { type: 'boolean' } } } } } },
        responses: { '200': { description: '`{ original, tone, toneId, language, variations, meta }`' }, '401': unauthorizedResponse, '403': { description: '`PREMIUM_REQUIRED`' }, '404': { description: '`NOT_FOUND`' }, '422': validationErrorResponse, '429': quotaExceededResponse, '502': aiProviderErrorResponse },
      },
    },
    '/v1/assist/presets': {
      get: {
        tags: ['💬 Assistant'],
        summary: 'Our ready list for My assistants',
        operationId: 'assistPresets',
        security: [{ BearerAuth: [] }],
        responses: { '200': { description: '`[{ id, name, icon, description, languages }]` (never our instructions)' }, '401': unauthorizedResponse },
      },
    },
    '/v1/assist/run': {
      post: {
        tags: ['💬 Assistant'],
        summary: 'Run one of My assistants or a preset (Premium)',
        description: 'Exactly one of `assistantId` (the user\'s saved assistant) or `presetId`. One result. **Premium only.** Counts like Rewrite. A Tibetan-only preset follows the Tibetan flag (422 `LANGUAGE_NOT_AVAILABLE`).',
        operationId: 'assistRun',
        security: [{ BearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['text'], properties: { text: { type: 'string', maxLength: 3000 }, assistantId: { type: 'string' }, presetId: { type: 'string', enum: ['caption', 'formal_tibetan_letter', 'study_notes', 'email_reply', 'summary', 'explain'] }, language: { type: 'string', default: 'auto' } } } } } },
        responses: { '200': { description: '`{ action: "custom", assistantId|presetId, language, results, meta }`' }, '401': unauthorizedResponse, '403': { description: '`PREMIUM_REQUIRED`' }, '404': { description: '`NOT_FOUND`' }, '422': validationErrorResponse, '429': quotaExceededResponse, '502': aiProviderErrorResponse },
      },
    },

    // ─── Translation ──────────────────────────────────────────────────────────
    '/v1/translation/translate': {
      post: {
        tags: ['🌐 Translation'],
        summary: 'Translate text between languages',
        description:
          'Translates text between any supported language pair. Tibetan is a primary supported language.\n\n**Supported language codes:** `bo` (Tibetan), `en`, `fr`, `zh`, `hi`, `es`\n\n**Input:** Max 3000 characters. Counts against the user\'s daily quota.',
        operationId: 'translate',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text', 'targetLang'],
                properties: {
                  text: {
                    type: 'string',
                    maxLength: 3000,
                    description: 'Text to translate.',
                    example: 'Good morning, how are you?',
                  },
                  sourceLang: {
                    type: 'string',
                    default: 'auto',
                    description: 'ISO 639-1 code or `auto` for automatic detection.',
                    example: 'en',
                  },
                  targetLang: {
                    type: 'string',
                    description: 'ISO 639-1 code for the output language.',
                    example: 'bo',
                  },
                },
              },
              examples: {
                english_to_tibetan: {
                  summary: 'English → Tibetan',
                  value: { text: 'Good morning, how are you?', sourceLang: 'en', targetLang: 'bo' },
                },
                tibetan_to_english: {
                  summary: 'Tibetan → English',
                  value: { text: 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།', sourceLang: 'bo', targetLang: 'en' },
                },
                auto_detect: {
                  summary: 'Auto-detect source language',
                  value: { text: 'Bonjour le monde', sourceLang: 'auto', targetLang: 'en' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Translation complete',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    original: 'Good morning, how are you?',
                    translated: 'བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།',
                    sourceLang: 'en',
                    targetLang: 'bo',
                    notes: null,
                    meta: { model: 'gpt-4o-mini', provider: 'openai', processingTimeMs: 380 },
                  },
                },
              },
            },
          },
          '401': unauthorizedResponse,
          '422': validationErrorResponse,
          '429': quotaExceededResponse,
          '502': aiProviderErrorResponse,
        },
      },
    },

    // ─── Content Generation (SSE) ─────────────────────────────────────────────
    '/v1/content/generate': {
      post: {
        tags: ['✨ Content'],
        summary: 'Generate content from a prompt (real-time streaming)',
        description: `Generates written content from a prompt, **streamed token-by-token** via Server-Sent Events (SSE).

**Response type:** \`text/event-stream\` (not JSON)

**SSE Event types:**

| Event | When | Payload |
|-------|------|---------|
| \`start\` | Stream begins | \`{ sessionId }\` |
| \`chunk\` | Each token arrives | \`{ text }\` |
| \`done\`  | Generation complete | \`{ fullText, meta, characterCount }\` |
| \`error\` | Any error | \`{ message }\` |

**Example stream output:**
\`\`\`
event: start
data: {"sessionId":"abc-123"}

event: chunk
data: {"text":"བོད་"}

event: chunk
data: {"text":"རིག་གཞུང་"}

event: done
data: {"fullText":"བོད་རིག་གཞུང་...","characterCount":45,"meta":{"model":"gpt-4o-mini","processingTimeMs":1200}}
\`\`\`

**Input:** Max 1000 character prompt. Counts against the user's daily quota. Timeout: 90 seconds.`,
        operationId: 'contentGenerate',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['prompt'],
                properties: {
                  prompt: {
                    type: 'string',
                    maxLength: 1000,
                    description: 'Content generation instruction.',
                    example: 'Write a short introduction about the importance of Tibetan culture',
                  },
                  language: {
                    type: 'string',
                    default: 'auto',
                    description: 'Output language. `auto` uses the prompt\'s language.',
                    example: 'bo',
                  },
                  style: {
                    type: 'string',
                    enum: ['formal', 'simple', 'standard', 'academic', 'creative'],
                    default: 'standard',
                    example: 'formal',
                  },
                  maxLength: {
                    type: 'integer',
                    minimum: 50,
                    maximum: 3000,
                    default: 800,
                    description: 'Approximate target character count for the generated content.',
                    example: 500,
                  },
                },
              },
              examples: {
                tibetan_formal: {
                  summary: 'Generate Tibetan cultural content',
                  value: {
                    prompt: 'བོད་ཀྱི་རིག་གཞུང་གི་གལ་ཆེ་བ་སྐོར་ངེ་རྙིང་མིང་འདྲི་གདོང་རིམ་ཞིག་བྲིས།',
                    language: 'bo',
                    style: 'formal',
                    maxLength: 500,
                  },
                },
                english_academic: {
                  summary: 'Academic English content',
                  value: {
                    prompt: 'Write an introduction about the preservation of Tibetan script in the digital age',
                    language: 'en',
                    style: 'academic',
                    maxLength: 600,
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description:
              'SSE stream — **not standard JSON**. The response body is a stream of SSE events. Use `EventSource` or OkHttp streaming on Android.',
            content: {
              'text/event-stream': {
                example:
                  'event: start\ndata: {"sessionId":"abc-123"}\n\nevent: chunk\ndata: {"text":"བོད་"}\n\nevent: done\ndata: {"fullText":"བོད་རིག་གཞུང་...","characterCount":45,"meta":{"model":"gpt-4o-mini","processingTimeMs":1200}}\n\n',
              },
            },
          },
          '401': unauthorizedResponse,
          '422': validationErrorResponse,
          '429': {
            description:
              'Rate limit or daily quota exceeded.\n\n- `SSE_RATE_LIMIT_EXCEEDED` — more than 5 SSE requests/minute from this IP\n- `DAILY_QUOTA_EXCEEDED` — user has used all AI requests for today',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ApiError' },
              },
            },
          },
          '502': aiProviderErrorResponse,
        },
      },
    },

    // ─── Admin ────────────────────────────────────────────────────────────────
    '/admin/config': {
      get: {
        tags: ['🔧 Admin'],
        summary: 'Get current app configuration',
        description:
          'Returns the live application configuration from Firestore (`app_config/settings`).\n\nValues shown here take effect immediately — they are what the server is currently using.',
        operationId: 'adminGetConfig',
        security: [{ AdminKey: [] }],
        responses: {
          '200': {
            description: 'Current configuration',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    data: {
                      type: 'object',
                      properties: {
                        config: { $ref: '#/components/schemas/AppConfig' },
                      },
                    },
                  },
                },
                example: {
                  success: true,
                  data: {
                    config: {
                      userDailyQuota: 50,
                      aiBudgetLimitUsd: 10.00,
                      updatedAt: '2026-02-22T08:30:00.000Z',
                    },
                  },
                },
              },
            },
          },
          '401': {
            description: 'X-Admin-Key missing or invalid.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
      patch: {
        tags: ['🔧 Admin'],
        summary: 'Update app configuration',
        description:
          'Updates one or more configuration fields in Firestore and applies them immediately — **no server restart required**.\n\nThe in-memory config cache is invalidated on write, so the very next request picks up the new values.\n\n**Fields:**\n- `userDailyQuota` — change the per-user daily AI request limit for all users\n- `aiBudgetLimitUsd` — change the default USD spend cap applied to new AI provider records',
        operationId: 'adminUpdateConfig',
        security: [{ AdminKey: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                minProperties: 1,
                properties: {
                  userDailyQuota: {
                    type: 'integer',
                    minimum: 1,
                    description: 'New per-user daily AI request limit.',
                    example: 100,
                  },
                  aiBudgetLimitUsd: {
                    type: 'number',
                    minimum: 0.01,
                    description: 'New default AI budget limit in USD.',
                    example: 25.00,
                  },
                },
              },
              examples: {
                increaseQuota: {
                  summary: 'Double the daily quota',
                  value: { userDailyQuota: 100 },
                },
                increaseBudget: {
                  summary: 'Raise the AI budget',
                  value: { aiBudgetLimitUsd: 25.00 },
                },
                both: {
                  summary: 'Update both fields at once',
                  value: { userDailyQuota: 75, aiBudgetLimitUsd: 15.00 },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Configuration updated — returns the full updated config',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: {
                    config: {
                      userDailyQuota: 100,
                      aiBudgetLimitUsd: 10.00,
                      updatedAt: '2026-02-22T09:00:00.000Z',
                    },
                  },
                },
              },
            },
          },
          '400': {
            description: 'Validation error (invalid field value or no fields provided).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '401': {
            description: 'X-Admin-Key missing or invalid.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    '/admin/ai-usage': {
      get: {
        tags: ['🔧 Admin'],
        summary: 'Get AI usage and budget for all providers',
        description:
          'Returns cumulative token usage, spend, and budget limits for every AI provider that has been used.',
        operationId: 'adminGetAiUsage',
        security: [{ AdminKey: [] }],
        responses: {
          '200': {
            description: 'AI usage retrieved',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    data: {
                      type: 'object',
                      properties: {
                        providers: {
                          type: 'object',
                          additionalProperties: { $ref: '#/components/schemas/AiUsageRecord' },
                        },
                      },
                    },
                  },
                },
                example: {
                  success: true,
                  data: {
                    providers: {
                      gemini: {
                        budgetLimitUsd: 10.00,
                        budgetConsumedUsd: 3.47,
                        totalInputTokens: 412300,
                        totalOutputTokens: 98150,
                        totalRequests: 1840,
                        model: 'gpt-4o-mini',
                        updatedAt: '2026-02-22T11:00:00.000Z',
                      },
                    },
                  },
                },
              },
            },
          },
          '401': {
            description: 'X-Admin-Key missing or invalid.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    '/admin/ai-usage/{provider}/budget': {
      patch: {
        tags: ['🔧 Admin'],
        summary: 'Update budget limit for a specific AI provider',
        description:
          'Sets a new USD spend cap for the given provider. Takes effect immediately — the in-memory budget cache is invalidated on write.',
        operationId: 'adminUpdateAiBudget',
        security: [{ AdminKey: [] }],
        parameters: [
          {
            name: 'provider',
            in: 'path',
            required: true,
            schema: { type: 'string', enum: ['gemini', 'openai', 'anthropic'] },
            description: 'AI provider identifier.',
            example: 'gemini',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['budgetLimitUsd'],
                properties: {
                  budgetLimitUsd: {
                    type: 'number',
                    minimum: 0.01,
                    description: 'New USD spend cap for this provider.',
                    example: 25.00,
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Budget updated',
            content: {
              'application/json': {
                example: {
                  success: true,
                  data: { provider: 'openai', budgetLimitUsd: 25.00 },
                },
              },
            },
          },
          '400': {
            description: 'Invalid budgetLimitUsd value.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '401': {
            description: 'X-Admin-Key missing or invalid.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    '/admin/users/{uid}/block': {
      post: {
        tags: ['🔧 Admin'],
        summary: 'Suspend a user account',
        description:
          'Adds the user to the blocklist. Subsequent API requests from this uid receive **403 ACCOUNT_SUSPENDED**. Takes effect within 60 seconds (blocklist cache TTL).',
        operationId: 'adminBlockUser',
        security: [{ AdminKey: [] }],
        parameters: [
          {
            name: 'uid',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Firebase uid of the user to suspend.',
            example: 'firebase-uid-abc123',
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  reason: {
                    type: 'string',
                    maxLength: 200,
                    description: 'Optional reason for suspension (stored in Firestore for audit).',
                    example: 'Abuse of AI quota',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'User suspended',
            content: {
              'application/json': {
                example: { success: true, data: { uid: 'firebase-uid-abc123', blocked: true } },
              },
            },
          },
          '401': {
            description: 'X-Admin-Key missing or invalid.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
      delete: {
        tags: ['🔧 Admin'],
        summary: 'Reinstate a suspended user account',
        description: 'Removes the user from the blocklist. They can make API requests again immediately.',
        operationId: 'adminUnblockUser',
        security: [{ AdminKey: [] }],
        parameters: [
          {
            name: 'uid',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: 'Firebase uid of the user to reinstate.',
            example: 'firebase-uid-abc123',
          },
        ],
        responses: {
          '200': {
            description: 'User reinstated',
            content: {
              'application/json': {
                example: { success: true, data: { uid: 'firebase-uid-abc123', blocked: false } },
              },
            },
          },
          '401': {
            description: 'X-Admin-Key missing or invalid.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },
  },
};

/**
 * The published spec. /dev/token (and its tag) only exists in development, so it is left out
 * everywhere else. app.ts also refuses /docs and /docs.json in production.
 */
function withoutDevRoutes(spec: OpenAPIV3.Document): OpenAPIV3.Document {
  const paths = Object.fromEntries(Object.entries(spec.paths).filter(([path]) => !path.startsWith('/dev/')));
  const tags = spec.tags?.filter((tag) => !tag.name.includes('Dev'));
  return { ...spec, paths, tags };
}

export const openApiSpec: OpenAPIV3.Document =
  env.NODE_ENV === 'development' ? fullSpec : withoutDevRoutes(fullSpec);
