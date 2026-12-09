# YiglyChecker Backend — Project Specification

> **Status**: Production — Deployed on Heroku (us region, Eco dyno, Docker container stack)
> **Version**: 1.0.0
> **Last Updated**: 2026-03-06

> **Deployment note (2026-10)**: The CI workflow (`.github/workflows/deploy-backend.yml`) and `backend/.do/app.yaml` deploy to **DigitalOcean App Platform** (nyc3). The Cloud Run references below (sections 3, 13 and the ops commands) describe the earlier setup and may be outdated — verify before relying on them.
>
> **Grammar endpoints**: the Android app uses `POST /v1/grammar/check-v2` (adds `engine` + `summary`); `/v1/grammar/check` is the v1 contract.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Tech Stack](#2-tech-stack)
3. [Architecture](#3-architecture)
4. [Project Structure](#4-project-structure)
5. [Authentication Flow](#5-authentication-flow)
6. [API Endpoints](#6-api-endpoints)
7. [AI Provider System](#7-ai-provider-system)
8. [Token Quota System](#8-token-quota-system)
9. [Firebase Integration](#9-firebase-integration)
10. [Caching Layer (Redis)](#10-caching-layer-redis)
11. [Monitoring & Observability](#11-monitoring--observability)
12. [Admin & Management](#12-admin--management)
13. [Deployment](#13-deployment)
14. [Error Handling](#14-error-handling)
15. [Security](#15-security)
16. [What's Well Implemented](#16-whats-well-implemented)
17. [Potential Improvements](#17-potential-improvements)

---

## 1. Project Overview

YiglyChecker is a Grammarly-style mobile writing assistant with a primary focus on the **Tibetan language**, followed by English and other languages. The backend provides all AI-powered features via a clean REST API with real-time streaming capability.

### Core Features

| Feature | Type | Description |
|---------|------|-------------|
| Google Login | REST | Firebase ID token verification + custom JWT issuance |
| Grammar Check | REST | AI-powered grammar, spelling, punctuation correction (Tibetan-first) |
| Tone Adjustment | REST | Rewrite text in 7 predefined tones |
| Translation | REST | Translate text between supported languages |
| Content Generation | SSE (Streaming) | Generate content from a prompt in real-time |
| Document Management | REST | CRUD operations for user documents |
| Admin Panel | REST | Config, user management, AI budget controls |

### Design Principles

- **Tibetan-first**: All AI prompts are engineered to handle Tibetan script (Unicode range U+0F00–U+0FFF) as the primary language
- **Model-agnostic**: AI provider can be swapped via environment variable with zero code changes
- **Stateless**: JWT-based authentication with no server-side session storage
- **Clean architecture**: Layered structure (Router → Controller → Service → Repository/Provider)
- **Secure by default**: All routes are authenticated except `/auth/*`, `/health`, `/admin/*`
- **Observable**: Comprehensive logging, metrics, and distributed tracing

---

## 2. Tech Stack

| Category | Technology | Purpose |
|----------|-----------|---------|
| **Runtime** | Node.js 20 LTS (Alpine) | Production execution environment |
| **Language** | TypeScript 5.6+ | Type safety, better IDE support |
| **Framework** | Express.js 4.x | REST API, middleware, routing |
| **AI Orchestration** | LangChain.js 0.3.x | Model-agnostic abstraction, streaming |
| **AI Providers** | Gemini 2.5 Flash, GPT-4o, Claude Opus | Primary AI models |
| **Auth** | Firebase Admin SDK + JWT | Token verification, custom JWT issuance |
| **Database** | Cloud Firestore | User data, documents, quota tracking |
| **Cache** | Redis (Upstash) | Response caching, rate limiting |
| **Monitoring** | New Relic | APM, logging, distributed tracing |
| **Validation** | Zod 3.23.x | Schema validation for all requests |
| **Security** | Helmet 8.x, cors, express-rate-limit | Security headers, CORS, rate limiting |
| **API Docs** | Swagger UI (OpenAPI 3.0) | Interactive API documentation |
| **Testing** | Jest, Supertest | Unit and integration tests |
| **Deployment** | Docker, Heroku (container stack), GitHub Actions | CI/CD pipeline |
| **Logging** | Winston + New Relic enricher | Structured JSON logging |

---

## 3. Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT LAYER                                    │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐                      │
│  │   Android    │  │      Web     │  │  Future iOS  │                      │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘                      │
└─────────┼──────────────────┼──────────────────┼──────────────────────────────┘
          │                  │                  │
          │   HTTPS / SSE    │                  │
          ▼                  ▼                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         HEROKU (region us, Eco)                             │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                         EXPRESS.JS API                               │  │
│  │                                                                       │  │
│  │  ┌──────────┐  ┌─────────────┐  ┌─────────────┐  ┌──────────────┐   │  │
│  │  │ Security │  │   Routers   │  │ Controllers │  │   Services   │   │  │
│  │  │  Layer   │  │             │  │             │  │              │   │  │
│  │  │ • Helmet │  │ • /v1/auth  │  │ • Auth      │  │ • AuthService│   │  │
│  │  │ • CORS   │  │ • /v1/...   │  │ • Grammar   │  │ • GrammarSvc │   │  │
│  │  │ • Rate   │  │ • /admin    │  │ • Tone      │  │ • ToneSvc    │   │  │
│  │  │   Limit  │  │ • /health   │  │ • Content   │  │ • ContentSvc │   │  │
│  │  └──────────┘  └─────────────┘  └─────────────┘  │ • DocumentSvc│   │  │
│  │                                                  └──────────────┘   │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│                                    │                                        │
│  ┌─────────────────────────────────┼─────────────────────────────────────┐ │
│  │                                 ▼                                     │ │
│  │  ┌─────────────┐  ┌──────────────┐  ┌─────────────┐  ┌─────────────┐│ │
│  │  │    Redis    │  │ AI Providers │  │  Firestore  │  │   New Relic ││ │
│  │  │   (Upstash) │  │              │  │             │  │   (APM)     ││ │
│  │  │ • Cache     │  │ • Gemini     │  │ • Users     │  │ • Logs      ││ │
│  │  │ • Sessions  │  │ • OpenAI     │  │ • Docs      │  │ • Metrics   ││ │
│  │  │             │  │ • Anthropic  │  │ • Quota     │  │ • Traces    ││ │
│  │  └─────────────┘  └──────────────┘  └─────────────┘  └─────────────┘│ │
│  └──────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                    ┌───────────────┼───────────────┐
                    ▼               ▼               ▼
              ┌─────────┐     ┌─────────┐     ┌─────────┐
              │ Firebase │     │  Gemini │     │ OpenAI  │
              │   Auth  │     │   API   │     │   API   │
              └─────────┘     └─────────┘     └─────────┘
```

### Request Lifecycle

```
Request → Request ID → Proxy Trust → Security Headers → CORS
    → Rate Limiter → Auth Middleware → Quota Check → Zod Validation
    → Controller → Service → AI Provider (with usage tracking)
    → Response (or SSE stream)
    → Firestore: record usage, correct quota
    → Error Middleware (if any error)
```

### Middleware Chain Order

| Order | Middleware | Purpose |
|-------|------------|---------|
| 1 | `requestIdMiddleware` | Generate unique request ID for tracing |
| 2 | `trust proxy` | Identify real client IP behind the Heroku router |
| 3 | `helmet` | Security headers (CSP, HSTS, etc.) |
| 4 | `cors` | Cross-origin resource sharing |
| 5 | `express.json` | Body parsing (1MB limit) |
| 6 | `apiRateLimiter` | IP-based rate limiting (60 req/min) |
| 7 | `authMiddleware` | JWT verification |
| 8 | `blocklistMiddleware` | Check if user is suspended |
| 9 | `tokenQuotaMiddleware` | Token reservation against daily quota |
| 10 | `validateMiddleware` | Zod schema validation |
| 11 | `errorMiddleware` | Global error handler |

---

## 4. Project Structure

```
backend/
├── src/
│   ├── config/                    # Configuration modules
│   │   ├── env.ts                # Environment validation (Zod)
│   │   ├── firebase.ts           # Firebase Admin SDK init
│   │   ├── swagger.ts            # OpenAPI spec generation
│   │   ├── models.ts             # Firestore collection refs
│   │   └── schema.ts             # Config schema (Zod)
│   │
│   ├── middleware/                # Express middleware
│   │   ├── admin.middleware.ts   # X-Admin-Key verification
│   │   ├── auth.middleware.ts    # JWT verification
│   │   ├── blocklist.middleware.ts  # User suspension check
│   │   ├── error.middleware.ts   # Global error handler
│   │   ├── rateLimit.middleware.ts  # Rate limiting
│   │   ├── request-id.middleware.ts  # Request ID generation
│   │   ├── word-quota.middleware.ts  # Plan word limits (the quota that is enforced)
│   │   ├── write-caps.middleware.ts  # Body-size and daily caps for /v1/feedback, /v1/events
│   │   └── validate.middleware.ts # Zod validation wrapper
│   │
│   ├── modules/                   # Feature modules (vertical slices)
│   │   ├── admin/
│   │   │   └── admin.router.ts   # Config, users, AI budget routes
│   │   ├── auth/
│   │   │   ├── auth.router.ts
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   └── auth.schema.ts
│   │   ├── content/
│   │   │   ├── content.router.ts
│   │   │   ├── content.controller.ts
│   │   │   ├── content.service.ts
│   │   │   ├── content.schema.ts
│   │   │   └── content.prompt.ts
│   │   ├── document/
│   │   │   ├── document.router.ts
│   │   │   ├── document.controller.ts
│   │   │   └── document.schema.ts
│   │   ├── grammar/
│   │   │   ├── grammar.router.ts
│   │   │   ├── grammar.controller.ts
│   │   │   ├── grammar.service.ts
│   │   │   ├── grammar.schema.ts
│   │   │   └── grammar.prompt.ts
│   │   ├── tone/
│   │   │   ├── tone.router.ts
│   │   │   ├── tone.controller.ts
│   │   │   ├── tone.service.ts
│   │   │   ├── tone.schema.ts
│   │   │   └── tone.prompt.ts
│   │   ├── translation/
│   │   │   ├── translation.router.ts
│   │   │   ├── translation.controller.ts
│   │   │   ├── translation.service.ts
│   │   │   ├── translation.schema.ts
│   │   │   └── translation.prompt.ts
│   │   ├── user/
│   │   │   └── user.router.ts    # User profile routes
│   │   └── dev/
│   │       └── dev.router.ts     # Dev-only debugging routes
│   │
│   ├── providers/                 # External service integrations
│   │   └── ai/
│   │       ├── ai.provider.ts     # AI provider interface
│   │       ├── ai.factory.ts      # Provider instantiation
│   │       ├── ai.pricing.ts      # Token cost calculation
│   │       ├── anthropic.provider.ts
│   │       ├── gemini.provider.ts
│   │       ├── openai.provider.ts
│   │       └── usage-tracking.provider.ts  # Budget enforcement wrapper
│   │
│   ├── repositories/               # Data access layer
│   │   ├── ai-usage.repository.ts     # AI usage tracking, budget
│   │   ├── blocklist.repository.ts     # User suspension
│   │   ├── config.repository.ts        # App config CRUD
│   │   ├── document.repository.ts      # Document CRUD
│   │   ├── quota.repository.ts         # Legacy user quota
│   │   ├── token-quota.repository.ts   # Token quota tracking
│   │   └── user.repository.ts          # User profile CRUD
│   │
│   ├── types/                     # TypeScript types
│   │   ├── express.d.ts          # Express Request augmentations
│   │   └── index.ts              # Shared types
│   │
│   ├── utils/                     # Utility functions
│   │   ├── ai-error.ts           # AI error parsing, timeouts
│   │   ├── ai-executor.ts        # AI execution orchestration
│   │   ├── cache.ts              # Redis cache wrapper
│   │   ├── concurrency.ts        # Async utilities
│   │   ├── database.ts           # Firestore connection
│   │   ├── jwt.ts                # JWT signing/verification
│   │   ├── language-detector.ts  # Tibetan script detection
│   │   ├── logger.ts             # Winston logger
│   │   ├── text-sanitizer.ts     # Input sanitization
│   │   └── token-estimator.ts    # Token count estimation
│   │
│   ├── app.ts                     # Express app setup
│   └── server.ts                  # Entry point (listen)
│
├── tests/
│   ├── setup.ts                   # Jest global setup
│   └── unit/                      # Unit tests
│
├── scripts/                       # Utility scripts
│   └── migrate-to-token-quota.ts  # Migration script
│
├── .env.example                   # Environment template
├── .env                           # Local environment (not committed)
├── Dockerfile                     # Multi-stage Docker build
├── jest.config.ts                 # Jest configuration
├── newrelic.js                    # New Relic agent config
├── package.json                   # Dependencies, scripts
├── tsconfig.json                  # TypeScript config
└── PROJECT_SPEC.md                # This file
```

---

## 5. Authentication Flow

### Why: Firebase Token → Custom JWT

The mobile app authenticates with Google via Firebase. The backend:
1. Verifies the incoming Firebase ID token is genuine
2. Issues its own short-lived JWT so subsequent API calls don't hit Firebase Admin SDK on every request
3. Allows adding custom claims (roles, subscription tier) in the future

### Flow Diagram

```
Mobile App                     Backend                    Firebase
    │                              │                          │
    │── Google Sign-In ───────────────────────────────────▶  │
    │◀─ Firebase ID Token ───────────────────────────────────│
    │                              │                          │
    │── POST /v1/auth/login ──────▶│                          │
    │   { firebaseToken }          │── verifyIdToken() ──────▶│
    │                              │◀─ decoded user ──────────│
    │                              │                          │
    │                              │── upsert user in Firestore
    │                              │── check blocklist
    │                              │                          │
    │◀─ { accessToken,             │                          │
    │     refreshToken,            │                          │
    │     user }                   │                          │
    │                              │                          │
    │── POST /v1/grammar/check ────▶│                          │
    │   Authorization: Bearer JWT  │── verifyJWT() (local)    │
    │                              │── check blocklist        │
    │                              │── check token quota      │
    │                              │── call AI provider       │
    │◀─ grammar result ────────────│                          │
```

### Token Details

| Token | Expiry | Purpose |
|-------|--------|---------|
| Firebase ID Token | 1 hour | Initial auth from device |
| Access Token (JWT) | 1 hour | API access, stored in-memory |
| Refresh Token (JWT) | 30 days | Obtain new access tokens |

### JWT Payload

```typescript
interface JwtPayload {
  uid: string;          // Firebase UID
  email: string;
  name: string;
  picture: string;
  iat: number;          // Issued at
  exp: number;          // Expiration
}
```

---

## 6. API Endpoints

**Base URL**: `https://yiglychecker-api-db06ea020fe1.herokuapp.com`
**API Prefix**: `/v1`
**Documentation**: `/docs` (Swagger UI)

### Public Routes

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/health` | Health check |
| POST | `/v1/auth/login` | Exchange Firebase token for JWT |
| POST | `/v1/auth/refresh` | Refresh access token |

### Protected Routes (require JWT)

#### Auth
| Method | Route | Description |
|--------|-------|-------------|
| POST | `/v1/auth/logout` | Invalidate session |

#### Grammar
| Method | Route | Description |
|--------|-------|-------------|
| POST | `/v1/grammar/check` | Check grammar, spelling, punctuation |

#### Tone
| Method | Route | Description |
|--------|-------|-------------|
| POST | `/v1/tone/adjust` | Rewrite text in specified tone |

#### Translation
| Method | Route | Description |
|--------|-------|-------------|
| POST | `/v1/translation/translate` | Translate between languages |

#### Content (SSE)
| Method | Route | Description |
|--------|-------|-------------|
| POST | `/v1/content/generate` | Stream content generation |

#### Documents
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/v1/documents` | List user documents |
| POST | `/v1/documents` | Create document |
| GET | `/v1/documents/:id` | Get document |
| PATCH | `/v1/documents/:id` | Update document |
| DELETE | `/v1/documents/:id` | Delete document |

#### User
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/v1/user/me` | Get current user profile |
| PATCH | `/v1/user/me` | Update user profile |

### Admin Routes (require X-Admin-Key)

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/admin/config` | Get app configuration |
| PATCH | `/admin/config` | Update configuration |
| POST | `/admin/config/reset` | Reset to defaults |
| GET | `/admin/ai-usage` | Get AI usage & budget status |
| PATCH | `/admin/ai-usage/:provider/budget` | Update AI budget limit |
| GET | `/admin/users/:uid/quota` | Get user quota status |
| PATCH | `/admin/users/:uid/tier` | Update user tier |
| GET | `/admin/token-usage` | Get aggregate token stats |
| POST | `/admin/users/:uid/block` | Suspend user |
| DELETE | `/admin/users/:uid/block` | Reinstate user |

---

## 7. AI Provider System

### Provider Factory

The AI layer is abstracted behind a unified interface. Swapping providers requires only changing an environment variable.

```typescript
// src/providers/ai/ai.provider.ts
interface AiProvider {
  model: BaseChatModel;
  invoke(messages: BaseMessage[]): Promise<string>;
  stream(messages: BaseMessage[]): AsyncIterable<string>;
}
```

### Configuration

| Environment Variable | Description |
|---------------------|-------------|
| `AI_PROVIDER` | Primary AI provider: `gemini` \| `openai` \| `anthropic` |
| `AI_FALLBACK_ENABLED` | Enable fallback to backup provider on failure |
| `NODE_ENV` | `development` turns on full console logs and detailed errors (set it in `backend/.env` locally). `production` (the default when unset) writes **no logs** (only fixed startup, crash and "AI provider refused our account" sentences; see `docs/engineering/AI-PROVIDER-MONITORING.md`) and shows users only a summary plus the error type. See `docs/ai-models/ENGLISH-MODEL-ROUTING.md`, "Logging and errors" |
| `GEMINI_MODEL` | Gemini model (default: `gemini-2.5-flash-lite`) |
| `OPENROUTER_API_KEY` | OpenRouter key for the English model chain (`OpenRouter_API_KEY` also accepted). Without it English uses the default model. See `docs/ai-models/ENGLISH-MODEL-ROUTING.md` |
| `AI_ENGLISH_CHAIN_ENABLED` | `false` turns the English chain off (English goes back to Gemini). Default `true` |
| `AI_CHAIN_RETRY_DELAY_MS` | Pause between attempts inside the chain (default `200`) |
| `TIBETAN_RULES_ENABLED` | `false` turns off the Tibetan rule safety net (particle agreement and shad / tsheg repairs applied to the model's text). Default `true`. See `docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md` |
| `TIBETAN_PROMPT_HINTS_ENABLED` | `false` removes the Tibetan checklist (honorific words, ergative) from the grammar prompt for Tibetan text. Default `true` |
| `OPENAI_MODEL` | OpenAI model (default: `gpt-4o`) |
| `ANTHROPIC_MODEL` | Anthropic model (default: `claude-opus-4-6`) |

### Usage Tracking Wrapper

Every AI call is wrapped in `UsageTrackingAiProvider` which:
1. Checks budget limits before calling AI
2. Records token usage after completion
3. Calculates cost in USD
4. Persends usage to Firestore
5. Invokes user-level quota callbacks

### Token Cost Tracking

```typescript
// src/providers/ai/ai.pricing.ts
function calculateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number
): number
```

---

## 8. Quotas

**Enforced:** word limits per plan, in `middleware/word-quota.middleware.ts` (mounted on every AI
route). Each request's words are checked and charged in one Firestore transaction
(`user_word_usage/{uid}`) before the AI call and refunded if the response fails. Limits come from
the plan (`domain/plans.ts`, admin `wordLimits` config and per-user overrides).

**Not enforced:** the old token quota. Its middleware (`token-quota.middleware.ts`,
`user-quota.middleware.ts`) was never mounted and was removed (security audit 2026-11-04, BE-20).
What is left only records and reports usage:

- `tokenQuotaRepository.recordUsage` still logs token usage per call (services), and
  `GET /admin/users/:uid/quota` and `GET /admin/token-usage` report it.
- The admin `tokenLimits` config (`dailyTokens`, `maxRequestTokens`, `tokenMultiplier`) and
  per-user token overrides limit nothing. `maxRequestTokens` is only echoed in the legacy fields
  of `GET /v1/user/quota`. The tier set by `PATCH /admin/users/:uid/tier` still matters: it picks
  the plan.
- Cost caps per request live in `utils/ai-executor.ts` and the provider budget in `ai_usage`.

---

## 9. Firebase Integration

### Services Used

| Service | Purpose | SDK |
|---------|---------|-----|
| Firebase Auth | Verify Google ID tokens | `firebase-admin` |
| Cloud Firestore | User data, documents, quota | `firebase-admin` |
| Cloud Messaging | Push notifications | `firebase-admin` |

### Initialization

```typescript
// src/config/firebase.ts
// Reads from FIREBASE_SERVICE_ACCOUNT_PATH (local) or individual env vars (prod)
// Exports: firebaseApp, firestoreDb, firebaseAuth, firebaseMessaging
```

### Firestore Collections

```
users/{uid}
  - name: string
  - email: string
  - photoUrl: string
  - fcmToken: string
  - tier: 'free' | 'paid'
  - createdAt: Timestamp
  - lastSeenAt: Timestamp
  - documents/{docId}
    - title: string
    - content: string
    - preview: string
    - lastEdited: number
    - corrections: number

blocklist/{uid}
  - blocked: boolean
  - reason: string
  - blockedAt: Timestamp
  - blockedBy: string

config/{id}
  - maintenance: boolean
  - aiProvider: string
  - tierLimits: { free: number, paid: number }

aiUsage/{provider}
  - totalTokens: number
  - totalCostUsd: number
  - budgetLimitUsd: number
  - lastUpdated: Timestamp

tokenQuota/{uid}/dates/{dateKey}
  - usedTokens: number
  - reservedTokens: number
  - tier: string
```

---

## 10. Caching Layer (Redis)

### Purpose

- Response caching for identical requests
- Rate limit counter storage
- Session data (optional)

### Configuration

| Environment Variable | Description |
|---------------------|-------------|
| `REDIS_URL` | Upstash Redis connection URL |

### Cache Wrapper

```typescript
// src/utils/cache.ts
async function get<T>(key: string): Promise<T | null>
async function set(key: string, value: unknown, ttl?: number): Promise<void>
async function del(key: string): Promise<void>
```

### Usage Pattern

```typescript
// Example: Cache grammar check results
const cacheKey = `grammar:${hash(text)}:${language}`;
let result = await cache.get<GrammarResult>(cacheKey);

if (!result) {
  result = await aiProvider.invoke(prompt);
  await cache.set(cacheKey, result, 3600); // 1 hour TTL
}
```

---

## 11. Monitoring & Observability

### New Relic Integration

| Feature | Status |
|---------|--------|
| APM (Application Performance Monitoring) | Enabled |
| Distributed Tracing | Enabled |
| Log Forwarding | Enabled (10,000 samples) |
| Error Collection | Enabled (ignores 4xx, 429) |
| Custom Attributes | Enabled (excludes auth headers) |

### Logging Strategy

```typescript
// src/utils/logger.ts
// Winston logger with:
// - Request ID injection
// - New Relic enrichment
// - JSON structured output
// - Log levels: error, warn, info, debug

logger.info('AI call completed', {
  request_id: req.id,
  uid: req.user?.uid,
  provider: 'gemini',
  input_tokens: 42,
  output_tokens: 128,
  duration_ms: 523
});
```

### Health Check

```typescript
GET /health
Response:
{
  "status": "ok",
  "timestamp": "2026-03-06T10:00:00.000Z",
  "version": "1.0.0",
  "environment": "production",
  "aiProvider": "gemini",
  "aiModel": "gemini-2.5-flash-lite"
}
```

---

## 12. Admin & Management

### Admin Authentication

Admin routes are protected via `X-Admin-Key` header:

```typescript
// src/middleware/admin.middleware.ts
// Validates X-Admin-Key against ADMIN_SECRET env variable
```

### Configuration Management

| Endpoint | Description |
|----------|-------------|
| GET `/admin/config` | Get current app configuration |
| PATCH `/admin/config` | Update configuration (maintenance mode, AI provider, tier limits) |
| POST `/admin/config/reset` | Reset to defaults |

### User Management

| Endpoint | Description |
|----------|-------------|
| GET `/admin/users/:uid/quota` | Get user's quota status |
| PATCH `/admin/users/:uid/tier` | Update user tier (free/paid) |
| POST `/admin/users/:uid/block` | Suspend user account |
| DELETE `/admin/users/:uid/block` | Reinstate suspended user |

### AI Budget Control

| Endpoint | Description |
|----------|-------------|
| GET `/admin/ai-usage` | Get all providers' usage and budget status |
| PATCH `/admin/ai-usage/:provider/budget` | Update budget limit for a provider |

---

## 13. Deployment

### Docker (Multi-stage Build)

```dockerfile
# Stage 1: Build
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./src ./src
RUN npm run build

# Stage 2: Production
FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
COPY newrelic.js ./
EXPOSE 3000
CMD ["node", "dist/server.js"]
```

### GitHub Actions CI/CD

```yaml
# .github/workflows/deploy-backend.yml
on:
  push:
    branches: [main]
    paths: ["backend/**", ".github/workflows/deploy-backend.yml", ".github/scripts/heroku.sh"]
  workflow_dispatch:          # manual: Actions → Deploy Backend → Run workflow

concurrency:
  group: deploy-backend
  cancel-in-progress: true    # a newer deploy cancels one still running

jobs:
  test:
    - npm ci, typecheck, unit tests
  deploy:            # needs: test
    - Preflight: API key, app, stack and required config vars
    - Build image (linux/amd64, Docker v2 manifest, no provenance)
    - Push to registry.heroku.com/<app>/web
    - Boot test: run the image on the runner with the app's Heroku config vars
    - Release via Heroku Platform API (PATCH /apps/<app>/formation)
    - Ensure web = 1 × Eco (cost guardrail)
    - Smoke test GET /health and check the dyno stays up
```

The Heroku API steps live in `.github/scripts/heroku.sh` and can be run locally.
Required GitHub settings: secret `HEROKU_API_KEY`, repository variable `HEROKU_APP_NAME`.

### Heroku Configuration

| Setting | Value |
|---------|-------|
| Stack | `container` (Docker) |
| Region | us (Common Runtime) |
| Dyno | 1 × Eco (sleeps after 30 min idle) |
| Memory | 512MB |
| Port | `$PORT` (injected by Heroku) |
| Router timeout | 30 s to first byte (AI calls capped at 25 s) |
| Add-ons | None — Redis is Upstash, DB is Firestore |

### Environment Variables (Production)

Secrets live in GitHub Secrets and are copied to Heroku config vars by the manual
`.github/workflows/sync-heroku-config.yml` workflow (run it after changing a secret):
- `JWT_SECRET`
- `ADMIN_SECRET`
- `GEMINI_API_KEY`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `OPENROUTER_API_KEY` (English model chain; when the GitHub secret is not set the workflow leaves any value already on Heroku untouched)
- `NEW_RELIC_LICENSE_KEY`
- `NEW_RELIC_ACCOUNT_ID`
- `REDIS_URL`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY`

The workflow also sets `NODE_ENV=production`, `AI_PROVIDER=gemini` and `NEW_RELIC_APP_NAME=yiglychecker-api`.

---

## 14. Error Handling

### Standard Error Response

```json
{
  "success": false,
  "error": {
    "code": "TOKEN_QUOTA_EXCEEDED",
    "message": "Daily token limit reached for free tier (45000/100000 tokens used).",
    "statusCode": 429
  }
}
```

### Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `INVALID_TOKEN` | 401 | JWT is missing, expired, or invalid |
| `FIREBASE_TOKEN_INVALID` | 401 | Firebase ID token rejected |
| `USER_BLOCKED` | 403 | User account is suspended |
| `VALIDATION_ERROR` | 422 | Request body failed Zod validation |
| `TEXT_TOO_LONG` | 422 | Input exceeds character limit |
| `UNSUPPORTED_LANGUAGE` | 422 | Language code not supported |
| `TOKEN_QUOTA_EXCEEDED` | 429 | Daily token quota exceeded |
| `AI_QUOTA_EXCEEDED` | 429 | AI provider quota/rate limit hit |
| `AI_AUTH_ERROR` | 500 | AI provider API key invalid |
| `AI_UNAVAILABLE` | 503 | AI provider service down |
| `AI_TIMEOUT` | 504 | AI request exceeded timeout |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests from client |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

### Dynamic Timeouts

| Input Length | Timeout |
|--------------|---------|
| ≤ 100 chars | 8s |
| ≤ 500 chars | 12s |
| ≤ 1500 chars | 18s |
| > 1500 chars | 25s (hard cap) |
| SSE (content) | 90s fixed |

---

## 15. Security

| Concern | Implementation |
|---------|----------------|
| Authentication | JWT middleware on all protected routes |
| Authorization | Role-based access control (admin routes) |
| Rate Limiting | IP-based (60/min), SSE (5/min), per-user (20/min) |
| Input Validation | Zod schemas on all request bodies |
| Injection Prevention | Text sanitization before AI prompts |
| Secret Management | Environment variables only, never in code |
| Headers | Helmet for security headers (CSP, HSTS, etc.) |
| CORS | Configurable origins, restricted methods |
| Logging | No sensitive content logged (no user text, no tokens) |
| Blocklist | Admin can suspend malicious users |
| Token Quota | Per-user limits prevent abuse |

---

## 16. What's Well Implemented

### Architecture & Design

- **Clean Layered Architecture**: Clear separation between routes, controllers, services, repositories, and providers
- **Dependency Injection**: Services receive dependencies through constructors
- **Single Responsibility**: Each module has a focused purpose
- **Interface-Based Design**: AI provider abstraction allows easy swapping

### Security & Resilience

- **Comprehensive Middleware Chain**: Security headers, CORS, rate limiting, auth, quota checks
- **Token Quota System**: Proactive quota enforcement with reservation/correction pattern
- **Blocklist Functionality**: Admin can suspend users
- **Fail-Open Design**: Quota system fails open if tracking has issues
- **Input Sanitization**: Text is sanitized before being sent to AI

### Observability

- **Structured Logging**: Winston with request ID injection
- **APM Integration**: New Relic for metrics, traces, and logs
- **Health Checks**: Health endpoint with version and config info
- **Usage Tracking**: Token usage and cost tracking per provider

### Developer Experience

- **Type Safety**: Full TypeScript with strict mode
- **API Documentation**: Swagger UI with interactive testing
- **Environment Validation**: Zod validates all env vars at startup
- **Dev Routes**: Debug endpoints in development mode

### Deployment

- **CI/CD Pipeline**: GitHub Actions for automated deployment
- **Docker Multi-stage Build**: Optimized production images
- **Heroku Container Stack**: Image built in CI, released via the Platform API
- **Cost-Capped Hosting**: Single Eco dyno, enforced on every deploy

---

## 17. Potential Improvements

### High Priority

| Area | Improvement | Benefit |
|------|-------------|---------|
| Testing | Increase test coverage above 80% | Catch bugs before production |
| Health Checks | Add dependency health checks (Redis, Firebase) | Better failure detection |
| Circuit Breaker | Add circuit breaker for AI provider failures | Faster failover |
| Webhooks | Add webhooks for long-running tasks | Better UX for slow operations |

### Medium Priority

| Area | Improvement | Benefit |
|------|-------------|---------|
| Caching | Implement aggressive caching for AI responses | Reduce costs and latency |
| Queues | Add BullMQ + Redis for background jobs | Handle burst traffic better |
| Metrics | Add business KPIs (DAU, feature usage) | Better product insights |
| i18n | Centralize translation strings | Easier localization |

### Low Priority

| Area | Improvement | Benefit |
|------|-------------|---------|
| GraphQL | Consider GraphQL for complex queries | More flexible API |
| WebSocket | Add WebSocket for real-time collaboration | Live editing features |
| CDC | Add Change Data Capture for Firestore | Real-time data sync |
| Multi-region | Deploy to multiple regions | Lower latency globally |

### Technical Debt

| Item | Description |
|------|-------------|
| Legacy quota | `USER_RATE_LIMIT_MAX` is legacy; migrate to token quota only |
| Error codes | Standardize error codes across services |
| Prompt versioning | Version prompts for A/B testing |
| OpenAPI | Auto-generate OpenAPI from Zod schemas |

---

## Appendix: Quick Reference

### Useful Commands

```bash
# Development
npm run dev              # Start dev server with hot reload
npm run build            # Build for production
npm run test             # Run tests
npm run test:coverage    # Run tests with coverage

# Docker
docker build -t yiglychecker-api .
docker run -p 3000:3000 yiglychecker-api

# Deployment (Heroku CLI)
heroku ps -a <app>          # Dyno status
heroku logs --tail -a <app> # Stream logs
heroku config -a <app>      # List config vars
```

### Environment Variables Reference

```bash
# Server
PORT=3000
NODE_ENV=production

# Auth
JWT_SECRET=*** (min 32 chars)
JWT_ACCESS_EXPIRY=1h
JWT_REFRESH_EXPIRY=30d
ADMIN_SECRET=***

# AI
AI_PROVIDER=gemini
AI_FALLBACK_ENABLED=true
GEMINI_API_KEY=***
GEMINI_MODEL=gemini-2.5-flash-lite
OPENAI_API_KEY=***
OPENAI_MODEL=gpt-4o
ANTHROPIC_API_KEY=***
ANTHROPIC_MODEL=claude-opus-4-6

# Rate Limiting
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=60
SSE_RATE_LIMIT_MAX=5
USER_RATE_LIMIT_MAX=20
USER_DAILY_QUOTA=50

# Firebase
FIREBASE_PROJECT_ID=***
FIREBASE_CLIENT_EMAIL=***
FIREBASE_PRIVATE_KEY=***

# Monitoring
NEW_RELIC_LICENSE_KEY=***
NEW_RELIC_APP_NAME=yiglychecker-api
NEW_RELIC_ACCOUNT_ID=***

# Cache
REDIS_URL=redis://***
```

---

*Document maintained by the YiglyChecker development team.*
