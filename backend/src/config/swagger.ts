import type { OpenAPIV3 } from 'openapi-types';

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
    model: { type: 'string', example: 'gemini-2.0-flash' },
    provider: { type: 'string', example: 'gemini' },
    processingTimeMs: { type: 'integer', example: 420 },
  },
};

const GrammarCorrectionSchema: OpenAPIV3.SchemaObject = {
  type: 'object',
  properties: {
    error_type: {
      type: 'string',
      enum: ['spelling', 'grammar', 'punctuation', 'honorific', 'word_choice'],
      example: 'punctuation',
    },
    original: { type: 'string', example: 'རང' },
    replacement: { type: 'string', example: 'རང་' },
    start_index: {
      type: 'integer',
      description: 'Zero-based character index where the error starts. Use for UI highlighting (red underline).',
      example: 5,
    },
    end_index: {
      type: 'integer',
      description: 'Zero-based character index where the error ends.',
      example: 7,
    },
    explanation: {
      type: 'string',
      example: "Missing tsheg (་) after the syllable 'rang'.",
    },
  },
};

// ─── Full OpenAPI 3.0 Document ────────────────────────────────────────────────

export const openApiSpec: OpenAPIV3.Document = {
  openapi: '3.0.3',

  info: {
    title: 'YiglyChecker API',
    version: '1.0.0',
    description: `
## Overview
AI-powered writing assistant backend focused on **Tibetan language** (བོད་སྐད།), followed by English and other languages.

Built with Node.js + TypeScript + LangChain (Gemini 2.0 Flash).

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

## Tibetan Grammar Notes
- \`start_index\` / \`end_index\` in grammar corrections are **zero-based Unicode character positions**
- Use these to draw red underlines in the Android text editor
- Tsheg (་) counts as 1 character
- \`honorific_register\` tells you if the text uses the correct social register
    `,
    contact: {
      name: 'YiglyChecker Team',
      email: 'support@yiglychecker.com',
    },
  },

  servers: [
    {
      url: 'http://localhost:3000',
      description: 'Local development',
    },
    {
      url: 'https://api.yiglychecker.kharagedition.com',
      description: 'Production',
    },
  ],

  tags: [
    { name: '🔑 Auth', description: 'Authentication — Google Sign-In, token management' },
    { name: '🛠 Dev', description: 'Development tools — only active when NODE_ENV=development' },
    { name: '✍️ Grammar', description: 'Grammar and spelling correction (Tibetan-first)' },
    { name: '🎨 Tone', description: 'Tone adjustment — rewrite text in 7 styles' },
    { name: '🌐 Translation', description: 'Translation (Tibetan ↔ English and more)' },
    { name: '✨ Content', description: 'AI content generation with real-time SSE streaming' },
    { name: '💚 Health', description: 'Server status' },
  ],

  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'JWT access token obtained from `POST /v1/auth/login` or `POST /dev/token` (dev only). Expires in 1 hour.',
      },
    },
    schemas: {
      ApiError: ApiErrorSchema,
      AiMeta: AiMetaSchema,
      GrammarCorrection: GrammarCorrectionSchema,
    },
  },

  paths: {
    // ─── Health ──────────────────────────────────────────────────────────────
    '/health': {
      get: {
        tags: ['💚 Health'],
        summary: 'Server health check',
        description: 'Returns server status, AI provider, and version. No auth required.',
        operationId: 'healthCheck',
        responses: {
          '200': {
            description: 'Server is healthy',
            content: {
              'application/json': {
                example: {
                  status: 'ok',
                  timestamp: '2026-02-21T00:00:00.000Z',
                  version: '1.0.0',
                  environment: 'development',
                  aiProvider: 'gemini',
                  aiModel: 'gemini-2.0-flash',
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
          '**Only available when `NODE_ENV=development`.**\n\nGenerates a valid access + refresh token pair without needing a real Firebase token. Use this to test all protected endpoints locally.\n\n**Steps:**\n1. Call this endpoint with any uid/email/name\n2. Copy `data.accessToken`\n3. Click **Authorize** (top right) and paste the token\n4. All protected endpoints are now unlocked',
        operationId: 'devGetToken',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  uid: { type: 'string', example: 'dev-user-001' },
                  email: { type: 'string', example: 'dev@yiglychecker.com' },
                  name: { type: 'string', example: 'Dev Tester' },
                  picture: { type: 'string', example: 'https://example.com/photo.jpg' },
                },
                required: ['uid', 'email', 'name'],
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
          'The primary login endpoint for the Android app.\n\n**Flow:**\n1. Android authenticates with Google via Firebase\n2. Android receives a Firebase ID Token\n3. Android calls this endpoint with that token\n4. Backend verifies with Firebase Admin SDK\n5. Backend returns a short-lived `accessToken` (1h) and long-lived `refreshToken` (30d)\n6. Android stores tokens and includes `accessToken` in all subsequent API calls',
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
                    description: 'Firebase ID Token from Google Sign-In on the Android device',
                    example: 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjEifQ...',
                  },
                  fcmToken: {
                    type: 'string',
                    description: 'Firebase Cloud Messaging device token for push notifications (optional)',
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
            description: 'Firebase token invalid or expired',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '422': {
            description: 'Validation error — firebaseToken is missing',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    '/v1/auth/refresh': {
      post: {
        tags: ['🔑 Auth'],
        summary: 'Refresh an expired access token',
        description:
          'Call this when the `accessToken` expires (after 1 hour) to get a new one without requiring the user to log in again.\n\nStore the `refreshToken` securely (Android `EncryptedSharedPreferences`).',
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
                    description: 'The refresh token received from /v1/auth/login',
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
                  data: {
                    accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
                  },
                },
              },
            },
          },
          '401': {
            description: 'Refresh token invalid or expired',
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
          'Stateless logout — the client discards both tokens. The server confirms receipt. Always call this before wiping local storage.',
        operationId: 'authLogout',
        security: [{ BearerAuth: [] }],
        responses: {
          '200': {
            description: 'Logged out',
            content: { 'application/json': { example: { success: true } } },
          },
          '401': {
            description: 'Token missing or invalid',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    // ─── Grammar ──────────────────────────────────────────────────────────────
    '/v1/grammar/check': {
      post: {
        tags: ['✍️ Grammar'],
        summary: 'Check text for grammar and spelling errors',
        description:
          'Analyzes text for grammar, spelling, punctuation, and word-choice errors.\n\n**Tibetan-specific analysis:**\n- Tsheg (་) placement errors (most common Tibetan mistake)\n- Syllable structure validation\n- Honorific register detection\n- `start_index` / `end_index` are Unicode character positions — use these to draw red underlines in the editor\n\n**Input:** Max 5000 characters\n**Language:** Auto-detected (Tibetan or English)',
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
                    description: 'Text to analyze. Max 5000 characters.',
                    example: 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།',
                  },
                  language: {
                    type: 'string',
                    description: 'ISO language code. Use `auto` for automatic detection.',
                    default: 'auto',
                    example: 'bo',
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
                  summary: 'Correct Tibetan text',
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
                      },
                      {
                        error_type: 'spelling',
                        original: 'གཟགས་',
                        replacement: 'གཟུགས་',
                        start_index: 10,
                        end_index: 15,
                        explanation: "Spelling error in 'ku-zug'. Needs 'zhabkyu' (ུ) vowel.",
                      },
                    ],
                    suggestions: ['ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ། (Honorific)', 'ཁྱོད་རང་གཟུགས་པོ་བདེ་པོ་ཡིན་པས། (Casual)'],
                    meta: { model: 'gemini-2.0-flash', provider: 'gemini', processingTimeMs: 420 },
                  },
                },
              },
            },
          },
          '401': {
            description: 'Unauthorized',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '422': {
            description: 'Validation error (e.g. text too long)',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '502': {
            description: 'AI provider error',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
        },
      },
    },

    // ─── Tone ─────────────────────────────────────────────────────────────────
    '/v1/tone/adjust': {
      post: {
        tags: ['🎨 Tone'],
        summary: 'Rewrite text in a different tone',
        description:
          'Rewrites the input text in one of 7 tones while preserving the meaning.\n\nWorks for both Tibetan and English. For Tibetan, `formal` uses the honorific register (ཞེ་ས།).\n\n**Input:** Max 3000 characters',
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
                    description: 'Text to rewrite. Max 3000 characters.',
                    example: 'This report is okay I guess.',
                  },
                  tone: {
                    type: 'string',
                    enum: ['formal', 'simple', 'standard', 'longer', 'shorter', 'academic', 'funny'],
                    description:
                      '`formal` — professional/honorific\n`simple` — plain language\n`standard` — neutral\n`longer` — expanded\n`shorter` — condensed\n`academic` — scholarly\n`funny` — humorous',
                    example: 'formal',
                  },
                  language: {
                    type: 'string',
                    default: 'auto',
                    example: 'auto',
                  },
                  variations: {
                    type: 'integer',
                    minimum: 1,
                    maximum: 5,
                    default: 3,
                    description: 'Number of rewrite variations to return',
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
                    meta: { model: 'gemini-2.0-flash', provider: 'gemini', processingTimeMs: 610 },
                  },
                },
              },
            },
          },
          '401': { description: 'Unauthorized', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
          '422': { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
          '502': { description: 'AI provider error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
        },
      },
    },

    // ─── Translation ──────────────────────────────────────────────────────────
    '/v1/translation/translate': {
      post: {
        tags: ['🌐 Translation'],
        summary: 'Translate text between languages',
        description:
          'Translates text between any supported language pair. Tibetan is a primary supported language.\n\n**Supported languages:** bo (Tibetan), en, fr, zh, hi, es\n\n**Input:** Max 3000 characters',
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
                  text: { type: 'string', description: 'Text to translate. Max 3000 chars.', example: 'Good morning, how are you?' },
                  sourceLang: { type: 'string', default: 'auto', description: 'ISO 639-1 code or `auto` for auto-detection', example: 'en' },
                  targetLang: { type: 'string', description: 'ISO 639-1 code for the output language', example: 'bo' },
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
                  summary: 'Auto-detect source',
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
                    meta: { model: 'gemini-2.0-flash', provider: 'gemini', processingTimeMs: 380 },
                  },
                },
              },
            },
          },
          '401': { description: 'Unauthorized', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
          '422': { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
          '502': { description: 'AI provider error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
        },
      },
    },

    // ─── Content Generation (SSE) ─────────────────────────────────────────────
    '/v1/content/generate': {
      post: {
        tags: ['✨ Content'],
        summary: 'Generate content from a prompt (real-time streaming)',
        description: `Generates written content from a prompt using AI, **streamed token-by-token** via Server-Sent Events (SSE).

**Response type:** \`text/event-stream\` (not JSON)

**SSE Event types:**

| Event | When | Data |
|-------|------|------|
| \`start\` | Stream begins | \`{ sessionId }\` |
| \`chunk\` | Each token arrives | \`{ text }\` |
| \`done\` | Generation complete | \`{ fullText, meta }\` |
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
data: {"fullText":"བོད་རིག་གཞུང་...","meta":{"model":"gemini-2.0-flash","processingTimeMs":1200}}
\`\`\`

**Input:** Max 1000 character prompt`,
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
                    description: 'The content generation instruction. Max 1000 characters.',
                    example: 'Write a short introduction about the importance of Tibetan culture',
                  },
                  language: {
                    type: 'string',
                    default: 'auto',
                    description: 'Output language. `auto` uses the prompt language.',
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
                    description: 'Approximate target character count',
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
              'SSE stream — **not standard JSON**. The response body is a stream of SSE events. Use an EventSource client or OkHttp streaming on Android.',
            content: {
              'text/event-stream': {
                example:
                  'event: start\ndata: {"sessionId":"abc-123"}\n\nevent: chunk\ndata: {"text":"བོད་"}\n\nevent: done\ndata: {"fullText":"བོད་རིག་གཞུང་...","meta":{"model":"gemini-2.0-flash","processingTimeMs":1200,"characterCount":45}}\n\n',
              },
            },
          },
          '401': { description: 'Unauthorized', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
          '422': { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
          '429': {
            description: 'SSE rate limit exceeded (5 requests/min)',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
          },
          '502': { description: 'AI provider error or timeout (90s max)', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } },
        },
      },
    },
  },
};
