# YiglyChecker Backend — Project Specification

> **Status**: Backend Complete — Ready for Frontend Integration
> **Version**: 1.0.0
> **Last Updated**: 2026-02-21

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Tech Stack](#2-tech-stack)
3. [Architecture](#3-architecture)
4. [Project Structure](#4-project-structure)
5. [Authentication Flow](#5-authentication-flow)
6. [API Endpoints](#6-api-endpoints)
   - [Auth](#61-auth)
   - [Grammar Check](#62-grammar-check)
   - [Tone Adjustment](#63-tone-adjustment)
   - [Translation](#64-translation)
   - [Content Generation (SSE)](#65-content-generation-sse)
7. [AI Model Abstraction (LangChain)](#7-ai-model-abstraction-langchain)
8. [Firebase Integration](#8-firebase-integration)
9. [Database (Firestore)](#9-database-firestore)
10. [Real-Time Integration (SSE)](#10-real-time-integration-sse)
11. [Error Handling](#11-error-handling)
12. [Security](#12-security)
13. [Environment Configuration](#13-environment-configuration)
14. [Scalability Considerations](#14-scalability-considerations)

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

### Design Principles

- **Tibetan-first**: All AI prompts are engineered to handle Tibetan script (Unicode range U+0F00–U+0FFF) as the primary language, with English as secondary
- **Model-agnostic**: AI provider (Gemini, OpenAI, Claude, etc.) can be swapped via environment variable with zero code changes
- **Stateless**: JWT-based authentication — no server-side session storage
- **Clean architecture**: MVVM-aligned layered structure (Controller → Service → Repository/Provider)
- **Secure by default**: All routes are authenticated except `/auth/*` and `/health`

---

## 2. Tech Stack

| Category | Technology | Reason |
|----------|-----------|--------|
| Runtime | Node.js 20 LTS | Stable, async-first, large ecosystem |
| Language | TypeScript 5.x | Type safety, better IDE support |
| Framework | Express.js 4.x | Lightweight, well-understood, REST-native |
| AI Orchestration | LangChain.js (TypeScript) | Model-agnostic abstraction, prompt management, streaming |
| Auth (mobile side) | Firebase Auth | Google Sign-In handled on device |
| Auth (backend) | Firebase Admin SDK + JWT | Verify Firebase token → issue custom JWT |
| Database | Cloud Firestore | Already used by Android app, real-time, no extra infra |
| Push Notifications | Firebase Cloud Messaging (FCM) | Via Firebase Admin SDK |
| Analytics | Firebase Analytics | Mobile-side (no backend action needed) |
| Validation | Zod | Schema validation for all request bodies |
| Logging | Winston | Structured JSON logging |
| Testing | Jest + Supertest | Unit and integration tests |
| Process Manager | PM2 | Production process management |

---

## 3. Architecture

```
Android App
    │
    │  (1) Firebase ID Token (from Google Sign-In)
    ▼
┌─────────────────────────────────────────────────────┐
│                 Express.js REST API                  │
│                                                      │
│  ┌─────────────┐   ┌──────────────────────────────┐ │
│  │   Routers   │──▶│         Controllers          │ │
│  └─────────────┘   └──────────────┬───────────────┘ │
│                                   │                  │
│                    ┌──────────────▼───────────────┐  │
│                    │           Services            │  │
│                    │  - AuthService                │  │
│                    │  - GrammarService             │  │
│                    │  - ToneService                │  │
│                    │  - TranslationService         │  │
│                    │  - ContentService             │  │
│                    └──────────────┬───────────────┘  │
│                                   │                  │
│          ┌────────────────────────┼──────────────┐   │
│          ▼                        ▼              ▼   │
│  ┌───────────────┐  ┌─────────────────┐  ┌──────────┐│
│  │ LangChain AI  │  │ Firebase Admin  │  │ Firestore││
│  │   Provider    │  │      SDK        │  │   DB     ││
│  └───────────────┘  └─────────────────┘  └──────────┘│
└─────────────────────────────────────────────────────┘
          │
          ▼
  ┌───────────────────────────────────┐
  │         AI Model Provider         │
  │  (Gemini / OpenAI / Claude / etc) │
  └───────────────────────────────────┘
```

### Request Lifecycle

```
Request
  → Rate Limiter
  → Auth Middleware (verify JWT)
  → Zod Validation Middleware
  → Controller
  → Service (business logic + LangChain)
  → AI Provider (external API call)
  → Response
```

---

## 4. Project Structure

```
backend/
├── src/
│   ├── config/
│   │   ├── firebase.ts          # Firebase Admin SDK initialization
│   │   ├── langchain.ts         # LangChain model factory
│   │   └── env.ts               # Validated env variables (Zod)
│   │
│   ├── middleware/
│   │   ├── auth.middleware.ts   # JWT verification on protected routes
│   │   ├── validate.middleware.ts # Zod request body validation
│   │   ├── rateLimit.middleware.ts
│   │   └── error.middleware.ts  # Global error handler
│   │
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── auth.router.ts
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   └── auth.schema.ts   # Zod schemas for auth requests
│   │   │
│   │   ├── grammar/
│   │   │   ├── grammar.router.ts
│   │   │   ├── grammar.controller.ts
│   │   │   ├── grammar.service.ts
│   │   │   ├── grammar.schema.ts
│   │   │   └── grammar.prompt.ts # Tibetan-first prompt templates
│   │   │
│   │   ├── tone/
│   │   │   ├── tone.router.ts
│   │   │   ├── tone.controller.ts
│   │   │   ├── tone.service.ts
│   │   │   ├── tone.schema.ts
│   │   │   └── tone.prompt.ts
│   │   │
│   │   ├── translation/
│   │   │   ├── translation.router.ts
│   │   │   ├── translation.controller.ts
│   │   │   ├── translation.service.ts
│   │   │   ├── translation.schema.ts
│   │   │   └── translation.prompt.ts
│   │   │
│   │   └── content/
│   │       ├── content.router.ts
│   │       ├── content.controller.ts
│   │       ├── content.service.ts
│   │       ├── content.schema.ts
│   │       └── content.prompt.ts
│   │
│   ├── providers/
│   │   └── ai/
│   │       ├── ai.provider.ts       # Abstract AI provider interface
│   │       ├── ai.factory.ts        # Instantiates the correct LangChain model
│   │       ├── gemini.provider.ts
│   │       ├── openai.provider.ts
│   │       └── anthropic.provider.ts
│   │
│   ├── repositories/
│   │   ├── user.repository.ts       # Firestore user CRUD
│   │   └── document.repository.ts   # Firestore document CRUD
│   │
│   ├── types/
│   │   ├── express.d.ts             # Augment Express Request with user
│   │   └── index.ts                 # Shared TypeScript types
│   │
│   ├── utils/
│   │   ├── ai.error.ts              # parseAiError + calcAiTimeout + withAiTimeout
│   │   ├── jwt.ts                   # Sign/verify custom JWT
│   │   ├── language.detector.ts     # Detect Tibetan vs other script
│   │   └── logger.ts                # Winston logger instance
│   │
│   └── app.ts                       # Express app setup (no listen)
│   └── server.ts                    # Entry point (listen)
│
├── tests/
│   ├── setup.ts                     # Jest global setup (env vars, Firebase mock)
│   └── unit/
│       ├── ai.error.test.ts         # parseAiError, calcAiTimeout, withAiTimeout
│       ├── grammar.service.test.ts
│       ├── tone.service.test.ts
│       ├── translation.service.test.ts
│       ├── jwt.test.ts
│       └── language.detector.test.ts
│
├── .env.example
├── .env                             # Not committed
├── .gitignore
├── jest.config.ts
├── tsconfig.json
├── package.json
└── PROJECT_SPEC.md                  # This file
```

---

## 5. Authentication Flow

### Why: Firebase Token → Custom JWT

The mobile app authenticates with Google via Firebase. The backend needs to:
1. Verify that the incoming Firebase ID token is genuine
2. Issue its own short-lived JWT so subsequent API calls don't hit Firebase Admin SDK on every request
3. Allow adding custom claims (roles, subscription tier, etc.) in the future

### Flow Diagram

```
Mobile App                     Backend                    Firebase
    │                              │                          │
    │── Google Sign-In ───────────────────────────────────▶  │
    │◀─ Firebase ID Token ───────────────────────────────────│
    │                              │                          │
    │── POST /auth/login ─────────▶│                          │
    │   { firebaseToken }          │── verifyIdToken() ──────▶│
    │                              │◀─ decoded user ──────────│
    │                              │                          │
    │                              │── upsert user in Firestore
    │                              │                          │
    │◀─ { accessToken,             │                          │
    │     refreshToken,            │                          │
    │     user }                   │                          │
    │                              │                          │
    │── POST /grammar/check ──────▶│                          │
    │   Authorization: Bearer JWT  │── verifyJWT() (local)    │
    │                              │── call LangChain AI      │
    │◀─ grammar result ────────────│                          │
```

### Token Details

| Token | Expiry | Storage |
|-------|--------|---------|
| Access Token (JWT) | 1 hour | In-memory on Android |
| Refresh Token (JWT) | 30 days | Android EncryptedSharedPreferences |

### Token Payload

```typescript
interface JwtPayload {
  uid: string;          // Firebase UID
  email: string;
  name: string;
  picture: string;
  iat: number;
  exp: number;
}
```

---

## 6. API Endpoints

**Base URL**: `https://api.yiglychecker.kharagedition.com/v1`
**All protected routes require**: `Authorization: Bearer <accessToken>`

---

### 6.1 Auth

#### `POST /auth/login`

Exchange a Firebase ID token for backend JWT tokens.

**Auth required**: No

**Request Body**:
```json
{
  "firebaseToken": "eyJhbGci..."
}
```

**Response `200`**:
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGci...",
    "refreshToken": "eyJhbGci...",
    "user": {
      "uid": "abc123",
      "email": "user@example.com",
      "name": "Tenzin",
      "picture": "https://..."
    }
  }
}
```

---

#### `POST /auth/refresh`

Obtain a new access token using a refresh token.

**Auth required**: No

**Request Body**:
```json
{
  "refreshToken": "eyJhbGci..."
}
```

**Response `200`**:
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGci..."
  }
}
```

---

#### `POST /auth/logout`

Invalidate the session (client-side token deletion + optional server-side refresh token revocation).

**Auth required**: Yes

**Response `200`**:
```json
{
  "success": true
}
```

---

### 6.2 Grammar Check

#### `POST /grammar/check`

Analyze text for grammar, spelling, punctuation, and word-choice issues. Tibetan script is detected automatically and handled with Tibetan-specific prompting.

**Auth required**: Yes
**AI call type**: Single (non-streaming)

**Request Body**:
```json
{
  "text": "འདི་ཡིག་དེབ་ཅིག་རེད།",
  "language": "auto"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `text` | string | Yes | Input text. Max 5000 characters |
| `language` | string | No | `"auto"` (default), `"bo"` (Tibetan), `"en"`, `"fr"`, etc. |

**Response `200`**:
```json
{
  "success": true,
  "data": {
    "original": "འདི་ཡིག་དེབ་ཅིག་རེད།",
    "corrected": "འདི་ཡི་གེ་དེབ་ཅིག་རེད།",
    "issues": [
      {
        "position": 3,
        "incorrectWord": "ཡིག་དེབ",
        "suggestions": ["ཡི་གེ་དེབ"],
        "reason": "Incorrect syllable break (ཚེག) placement",
        "issueType": "GRAMMAR"
      }
    ],
    "issueCount": 1,
    "detectedLanguage": "bo",
    "meta": {
      "model": "gemini-2.5-flash-lite",
      "processingTimeMs": 420,
      "inputTokens": 35,
      "outputTokens": 80
    }
  }
}
```

**Issue Types**: `SPELLING` | `GRAMMAR` | `CAPITALIZATION` | `PUNCTUATION` | `WORD_CHOICE`

---

### 6.3 Tone Adjustment

#### `POST /tone/adjust`

Rewrite text in a specified tone. Returns multiple variations.

**Auth required**: Yes
**AI call type**: Single (non-streaming)

**Request Body**:
```json
{
  "text": "This report is okay I guess.",
  "tone": "formal",
  "language": "auto",
  "variations": 3
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `text` | string | Yes | Input text. Max 3000 characters |
| `tone` | string | Yes | See tone options below |
| `language` | string | No | `"auto"` (default) |
| `variations` | number | No | Number of variations to return. Default: `3`, Max: `5` |

**Supported Tones**:

| Tone | Description |
|------|-------------|
| `formal` | Professional, business-appropriate language |
| `simple` | Easy to understand, plain language |
| `standard` | Neutral, everyday tone |
| `longer` | Expanded version with more detail |
| `shorter` | Concise, condensed version |
| `academic` | Scholarly, citation-appropriate style |
| `funny` | Light-hearted, humorous tone |

**Response `200`**:
```json
{
  "success": true,
  "data": {
    "original": "This report is okay I guess.",
    "tone": "formal",
    "variations": [
      "This report meets the expected standards.",
      "The report is satisfactory and aligns with the stated objectives.",
      "Upon review, this report fulfills the required criteria."
    ],
    "meta": {
      "model": "gemini-2.5-flash-lite",
      "processingTimeMs": 610,
      "inputTokens": 42,
      "outputTokens": 120
    }
  }
}
```

---

### 6.4 Translation

#### `POST /translation/translate`

Translate text between supported languages. Tibetan is a primary supported language.

**Auth required**: Yes
**AI call type**: Single (non-streaming)

**Request Body**:
```json
{
  "text": "Good morning, how are you?",
  "sourceLang": "en",
  "targetLang": "bo"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `text` | string | Yes | Input text. Max 3000 characters |
| `sourceLang` | string | No | ISO 639-1 code. Defaults to `"auto"` |
| `targetLang` | string | Yes | ISO 639-1 code |

**Supported Languages** (initial set):

| Code | Language | Native Name |
|------|----------|-------------|
| `bo` | Tibetan | བོད་སྐད། |
| `en` | English | English |
| `fr` | French | Français |
| `zh` | Chinese | 中文 |
| `hi` | Hindi | हिन्दी |
| `es` | Spanish | Español |

**Response `200`**:
```json
{
  "success": true,
  "data": {
    "original": "Good morning, how are you?",
    "translated": "བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།",
    "sourceLang": "en",
    "targetLang": "bo",
    "meta": {
      "model": "gemini-2.5-flash-lite",
      "processingTimeMs": 380,
      "inputTokens": 18,
      "outputTokens": 22
    }
  }
}
```

---

### 6.5 Content Generation (SSE)

#### `POST /content/generate`

Generate written content from a prompt. Streams the response token-by-token using Server-Sent Events (SSE).

**Auth required**: Yes
**AI call type**: Streaming (SSE)

**Request Body**:
```json
{
  "prompt": "Write a short introduction about the importance of Tibetan culture",
  "language": "bo",
  "style": "formal",
  "maxLength": 500
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `prompt` | string | Yes | The generation instruction. Max 1000 characters |
| `language` | string | No | Output language. Default: `"auto"` (uses prompt language) |
| `style` | string | No | `"formal"`, `"simple"`, `"academic"`, `"creative"`. Default: `"standard"` |
| `maxLength` | number | No | Approximate max character count. Default: `800`, Max: `3000` |

**SSE Response Stream**:

The endpoint returns `Content-Type: text/event-stream`. Events are:

```
event: start
data: {"sessionId": "gen_abc123"}

event: chunk
data: {"text": "བོད་"}

event: chunk
data: {"text": "རིག་གཞུང་"}

event: chunk
data: {"text": "ནི་..."}

event: done
data: {"fullText": "བོད་རིག་གཞུང་ནི་...", "meta": {"model": "gemini-2.5-flash-lite", "totalTokens": 210}}

event: error
data: {"message": "Rate limit exceeded"}
```

**SSE Event Types**:

| Event | When | Payload |
|-------|------|---------|
| `start` | Stream begins | `{ sessionId }` |
| `chunk` | Each token/word arrives | `{ text }` |
| `done` | Generation complete | `{ fullText, meta }` |
| `error` | Any error occurs | `{ message, code }` |

**Android Integration Note**: Use `OkHttp` with a streaming response body and parse SSE events manually, or use a dedicated SSE library.

---

### 6.6 Health Check

#### `GET /health`

**Auth required**: No

**Response `200`**:
```json
{
  "status": "ok",
  "timestamp": "2026-02-20T10:00:00.000Z",
  "version": "1.0.0"
}
```

---

## 7. AI Model Abstraction (LangChain)

The entire AI layer is abstracted behind a provider interface. **Swapping models requires only changing an environment variable.**

### Provider Interface

```typescript
// src/providers/ai/ai.provider.ts
interface AiProvider {
  invoke(prompt: string, systemPrompt?: string): Promise<string>;
  stream(prompt: string, systemPrompt?: string): AsyncIterable<string>;
}
```

### Model Factory

```typescript
// src/providers/ai/ai.factory.ts
// Reads AI_PROVIDER from env and returns the appropriate LangChain model

// Supported values: "gemini" | "openai" | "anthropic"
```

### Supported Providers

| Env Value | Model Class | Default Model |
|-----------|-------------|---------------|
| `gemini` | `ChatGoogleGenerativeAI` | `gemini-2.5-flash-lite` |
| `openai` | `ChatOpenAI` | `gpt-4o` |
| `anthropic` | `ChatAnthropic` | `claude-opus-4-6` |

### Prompt Templates

Each feature module owns its prompt templates. Prompts are written with **Tibetan-first** instructions:

```typescript
// src/modules/grammar/grammar.prompt.ts
export const GRAMMAR_SYSTEM_PROMPT = `
You are an expert linguist and grammar assistant specializing in the Tibetan language (བོད་སྐད།).

PRIMARY: If the input is in Tibetan script (Unicode range U+0F00–U+0FFF), apply Tibetan grammar rules:
  - Correct ཚེག (syllable separator) placement
  - Verify འབྲུ (syllable) structure
  - Check མིང་ཚིག (vocabulary) appropriateness
  - Validate ཡིག་གཟུགས (script form)

SECONDARY: If the input is in English or other scripts, apply standard grammar rules.

Return ONLY valid JSON matching the specified schema. No extra text.
`;
```

---

## 8. Firebase Integration

| Service | Usage | SDK |
|---------|-------|-----|
| Firebase Auth | Verify Google ID tokens on `/auth/login` | `firebase-admin` |
| Cloud Firestore | User profiles, document storage | `firebase-admin` |
| Firebase Cloud Messaging (FCM) | Push notifications to mobile | `firebase-admin` |

### Initialization

```typescript
// src/config/firebase.ts
// Single Firebase Admin SDK instance initialized with service account credentials
// Exported: firebaseApp, firestoreDb, firebaseAuth, firebaseMessaging
```

### Push Notification Usage

The backend can send targeted push notifications (e.g., "Your document was processed") using the device's FCM token stored in Firestore.

---

## 9. Database (Firestore)

No SQL database is introduced. The backend reads/writes the **same Firestore instance** already used by the Android app.

### Collections

```
users/
  {uid}/
    ├── name: string
    ├── email: string
    ├── photoUrl: string
    ├── fcmToken: string           ← updated on each login
    ├── createdAt: Timestamp
    ├── lastSeenAt: Timestamp
    └── documents/
          {docId}/
            ├── title: string
            ├── content: string
            ├── preview: string   ← first 100 chars
            ├── lastEdited: number (Unix ms)
            ├── corrections: number
            └── userId: string
```

### Repository Pattern

```
src/repositories/
  ├── user.repository.ts     → getUser(), upsertUser(), updateFcmToken()
  └── document.repository.ts → getDocuments(), createDocument(), updateDocument(), deleteDocument()
```

---

## 10. Real-Time Integration (SSE)

SSE is used exclusively for the **Content Generation** endpoint. All other endpoints are standard request/response.

### How It Works in Express

```
Client connects to POST /content/generate
  → Server sets Content-Type: text/event-stream
  → Server sets Cache-Control: no-cache
  → Server sets Connection: keep-alive
  → LangChain .stream() is called
  → Each chunk is written as: "event: chunk\ndata: {...}\n\n"
  → On completion: "event: done\ndata: {...}\n\n"
  → Connection closes
```

### Timeout Handling

- Server-side: 90-second maximum stream duration
- If AI model exceeds 90s, `error` event is emitted and connection closes
- Client should implement reconnect logic with exponential backoff

> **Non-streaming timeouts** are handled separately — see §11 Error Handling.

---

## 11. Error Handling

### Standard Error Response

All errors follow this shape:

```json
{
  "success": false,
  "error": {
    "code": "INVALID_TOKEN",
    "message": "The provided token is expired or invalid.",
    "statusCode": 401
  }
}
```

### Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `INVALID_TOKEN` | 401 | JWT is missing, expired, or invalid |
| `FIREBASE_TOKEN_INVALID` | 401 | Firebase ID token rejected |
| `VALIDATION_ERROR` | 422 | Request body failed Zod schema validation |
| `TEXT_TOO_LONG` | 422 | Input exceeds character limit |
| `UNSUPPORTED_LANGUAGE` | 422 | Language code not supported |
| `AI_QUOTA_EXCEEDED` | 429 | AI provider quota / rate limit hit; includes optional `retryAfterSeconds` |
| `AI_AUTH_ERROR` | 500 | AI provider API key invalid or permission denied |
| `AI_UNAVAILABLE` | 503 | AI provider service temporarily down or overloaded |
| `AI_TIMEOUT` | 504 | AI request exceeded the dynamic timeout budget |
| `AI_PROVIDER_ERROR` | 502 | Generic upstream AI model error |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests from this client |
| `NOT_FOUND` | 404 | Resource not found |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

### Dynamic AI Timeout (`src/utils/ai.error.ts`)

Non-streaming AI calls (grammar, tone, translation) use a dynamic timeout budget calculated from input length:

| Input length | Timeout |
|---|---|
| ≤ 100 chars | 8 s |
| ≤ 500 chars | 12 s |
| ≤ 1500 chars | 18 s |
| > 1500 chars | 25 s (hard cap) |

Tone adjustment adds 2 s per extra variation (beyond 1), also capped at 25 s.
Content generation (SSE) uses a fixed 90 s stream timeout.

### Global Error Middleware

All unhandled errors are caught by `src/middleware/error.middleware.ts`, logged via Winston, and returned in the standard shape above. Stack traces are only included in development.

---

## 12. Security

| Concern | Mitigation |
|---------|-----------|
| Auth bypass | All routes protected by JWT middleware except `/auth/*` and `/health` |
| Token leakage | Short-lived access tokens (1hr), refresh token rotation |
| Injection | Zod schema validation on all inputs before they reach service layer |
| Prompt injection | Input sanitization before inserting user text into LangChain prompts |
| Rate limiting | `express-rate-limit`: 60 req/min per user for REST, 5 req/min for SSE |
| CORS | Restricted to known origins (Android app uses direct HTTPS, no browser CORS needed in prod — still configured) |
| API keys | All secrets in environment variables, never in code |
| Logging | No user text content logged — only metadata (token counts, language, timing) |

---

## 13. Environment Configuration

```bash
# .env.example

# Server
PORT=3000
NODE_ENV=development

# JWT
JWT_SECRET=your_jwt_secret_here
JWT_ACCESS_EXPIRY=1h
JWT_REFRESH_EXPIRY=30d

# Firebase
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
FIREBASE_CLIENT_EMAIL=firebase-adminsdk@your_project.iam.gserviceaccount.com

# AI Provider
AI_PROVIDER=gemini                    # gemini | openai | anthropic
GEMINI_API_KEY=your_gemini_key
OPENAI_API_KEY=your_openai_key
ANTHROPIC_API_KEY=your_anthropic_key

# AI Model (optional overrides)
GEMINI_MODEL=gemini-2.5-flash-lite
OPENAI_MODEL=gpt-4o
ANTHROPIC_MODEL=claude-opus-4-6

# Rate Limiting
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=60
SSE_RATE_LIMIT_MAX=5
```

All env variables are **validated at startup** using Zod. The server will refuse to start if any required variable is missing.

---

## 14. Scalability Considerations

| Area | Current Approach | Future Option |
|------|-----------------|---------------|
| AI calls | Direct LangChain → AI provider | Add queue (BullMQ + Redis) for heavy batch processing |
| SSE connections | In-process | Use Redis Pub/Sub if multiple server instances needed |
| Auth | Stateless JWT | Already scalable — no changes needed |
| Database | Firestore | Already horizontally scalable |
| Caching | None initially | Add Redis cache for identical grammar requests (same text + language) |
| Model routing | Single model via env | LangChain Router to pick model based on language (e.g., Gemini for Tibetan, GPT-4o for English) |

---

## Appendix: Android API Contract Summary

The Android app's existing `YiglyCheckerApi.kt` uses these endpoints which this backend will implement:

| Android Method | New Backend Endpoint | Notes |
|---------------|---------------------|-------|
| `checkGrammar()` | `POST /grammar/check` | Renamed from `/grammar/check-short` |
| `adjustTone()` | `POST /tone/adjust` | Renamed from `/grammar/tone` |
| `translate()` | `POST /translation/translate` | Same path |
| *(new)* | `POST /content/generate` | New feature — SSE |
| *(new)* | `POST /auth/login` | New — was not in Android API interface |
| *(new)* | `POST /auth/refresh` | New |

> **Note for Android dev**: Update `YiglyCheckerApi.kt` base URL and add auth header interceptor in `NetworkModule.kt` once backend is deployed.
