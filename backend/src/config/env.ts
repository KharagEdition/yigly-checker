import { z } from 'zod';

const envSchema = z.object({
  PORT: z.string().default('3000'),
  // Defaults to production on purpose: with NODE_ENV unset the app must be quiet and must
  // never show internal error details. Set NODE_ENV=development in backend/.env to see logs.
  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),

  // JWT
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRY: z.string().default('1h'),
  JWT_REFRESH_EXPIRY: z.string().default('30d'),

  // Firebase — Option A: service account JSON path (local dev)
  FIREBASE_SERVICE_ACCOUNT_PATH: z.string().optional(),
  // Firebase — Option B: individual vars (production)
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),

  // AI provider
  AI_PROVIDER: z.enum(['gemini', 'openai', 'anthropic']).default('gemini'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash-lite'),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default('gpt-4o'),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default('claude-opus-4-6'),

  // OpenRouter — runs the cheap English models (see docs/ai-models/ENGLISH-MODEL-ROUTING.md).
  // Both spellings are accepted: OPENROUTER_API_KEY (preferred) and OpenRouter_API_KEY.
  OPENROUTER_API_KEY: z.string().optional(),
  OpenRouter_API_KEY: z.string().optional(),
  // Kill switch for the English model chain. 'false' sends English back to the default
  // model (Gemini) without a code change. The chain is also skipped when no key is set.
  AI_ENGLISH_CHAIN_ENABLED: z.string().transform(val => val !== 'false').default('true'),
  // Kill switch for the Tibetan grammar chain (DeepSeek -> hy3 -> Gemini). 'false' sends Tibetan
  // grammar back to the default model (Gemini). Also skipped when no OpenRouter key is set.
  AI_TIBETAN_CHAIN_ENABLED: z.string().transform(val => val !== 'false').default('true'),
  // Kill switch for the Tibetan rule safety net (particle agreement and shad / tsheg repairs applied
  // to the model's corrected text). 'false' returns the model's text unchanged.
  TIBETAN_RULES_ENABLED: z.string().transform(val => val !== 'false').default('true'),
  // Kill switch for the Tibetan checklist added to the grammar prompt (honorific words, ergative).
  TIBETAN_PROMPT_HINTS_ENABLED: z.string().transform(val => val !== 'false').default('true'),
  // Pause between attempts inside the chain, in ms (kept tiny; tests set it to 0).
  AI_CHAIN_RETRY_DELAY_MS: z.string().default('200'),

  // New Relic
  NEW_RELIC_LICENSE_KEY: z.string().optional(),
  NEW_RELIC_APP_NAME: z.string().default('yiglychecker-api'),
  NEW_RELIC_ACCOUNT_ID: z.string().optional(),

  // Rate limiting
  RATE_LIMIT_WINDOW_MS: z.string().default('60000'),
  RATE_LIMIT_MAX_REQUESTS: z.string().default('60'),
  SSE_RATE_LIMIT_MAX: z.string().default('5'),
  USER_RATE_LIMIT_MAX: z.string().default('20'),  // per-uid, per window
  USER_DAILY_QUOTA: z.string().default('50'),      // AI calls per user per day

  // Free try (public tool pages, no sign-in): per-visitor and site-wide daily caps
  TRY_DAILY_LIMIT_PER_IP: z.string().default('5'),
  TRY_DAILY_GLOBAL_LIMIT: z.string().default('1000'),

  // CORS
  CORS_ORIGINS: z.string().default('*'),

  // Admin — protects /admin/* routes via X-Admin-Key header
  ADMIN_SECRET: z.string().optional(),

  // Product analytics (see backend/src/analytics). 'none' accepts events and drops them;
  // 'bigquery' writes them to BIGQUERY_DATASET.BIGQUERY_EVENTS_TABLE using the Firebase
  // service account (needs BigQuery Data Editor + BigQuery Job User).
  ANALYTICS_SINK: z.enum(['none', 'bigquery']).default('none'),
  BIGQUERY_DATASET: z.string().default('analytics'),
  BIGQUERY_EVENTS_TABLE: z.string().default('events'),
  BIGQUERY_FEEDBACK_TABLE: z.string().default('feedback'),
  BIGQUERY_LOCATION: z.string().default('US'),

  // Redis — Upstash Redis for caching
  REDIS_URL: z.string().optional(),
  // Keys the cache's HMAC key names and encrypts its values (utils/cache.ts). Without it the
  // cache stays off. Changing it empties the cache; nothing else depends on it.
  CACHE_KEY_SECRET: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(32, 'CACHE_KEY_SECRET must be at least 32 characters').optional(),
  ),

  // AI Fallback — enable/disable fallback to backup model on primary failure
  AI_FALLBACK_ENABLED: z.string().transform(val => val === 'true').default('true'),

  // LanguageTool hybrid (PROTOTYPE) — deterministic English pre-check.
  // When enabled, English grammar requests are first checked by a LanguageTool
  // server; only text it cannot fully resolve falls through to the LLM.
  LANGUAGETOOL_ENABLED: z.string().transform(val => val === 'true').default('false'),
  LANGUAGETOOL_API_URL: z.string().default('https://api.languagetool.org'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌  Invalid environment variables:');
  console.error(JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
  process.exit(1);
}

// Validate AI provider has required API key
const { AI_PROVIDER, GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY } = parsed.data;

if (AI_PROVIDER === 'gemini' && !GEMINI_API_KEY) {
  console.error('❌  GEMINI_API_KEY is required when AI_PROVIDER=gemini');
  process.exit(1);
}

if (AI_PROVIDER === 'openai' && !OPENAI_API_KEY) {
  console.error('❌  OPENAI_API_KEY is required when AI_PROVIDER=openai');
  process.exit(1);
}

if (AI_PROVIDER === 'anthropic' && !ANTHROPIC_API_KEY) {
  console.error('❌  ANTHROPIC_API_KEY is required when AI_PROVIDER=anthropic');
  process.exit(1);
}

// Warn if using default JWT secret in production
if (parsed.data.NODE_ENV === 'production' && parsed.data.JWT_SECRET === 'your_jwt_secret_minimum_32_chars_here') {
  console.warn('⚠️  WARNING: Using default JWT_SECRET in production. Change this immediately!');
}

// Warn if ADMIN_SECRET not set in production
if (parsed.data.NODE_ENV === 'production' && !parsed.data.ADMIN_SECRET) {
  console.warn('⚠️  WARNING: ADMIN_SECRET not set in production. Admin routes will be inaccessible.');
}

// Warn if the cache is configured but cannot be used
if (parsed.data.NODE_ENV === 'production' && parsed.data.REDIS_URL && !parsed.data.CACHE_KEY_SECRET) {
  console.warn('⚠️  WARNING: REDIS_URL is set but CACHE_KEY_SECRET is not. The AI response cache is off.');
}

// Validate rate limit values are positive numbers
const rateLimitWindow = parseInt(parsed.data.RATE_LIMIT_WINDOW_MS, 10);
const rateLimitMax = parseInt(parsed.data.RATE_LIMIT_MAX_REQUESTS, 10);

if (isNaN(rateLimitWindow) || rateLimitWindow <= 0) {
  console.error('❌  RATE_LIMIT_WINDOW_MS must be a positive number');
  process.exit(1);
}

if (isNaN(rateLimitMax) || rateLimitMax <= 0) {
  console.error('❌  RATE_LIMIT_MAX_REQUESTS must be a positive number');
  process.exit(1);
}

// Accept the mixed-case spelling that exists in some .env files.
if (!parsed.data.OPENROUTER_API_KEY && parsed.data.OpenRouter_API_KEY) {
  parsed.data.OPENROUTER_API_KEY = parsed.data.OpenRouter_API_KEY;
}

export const env = parsed.data;
export type Env = typeof env;
