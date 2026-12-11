import { z } from 'zod';

/**
 * Browser origins allowed to call the API: the website, which the same Netlify site serves on
 * yigly.app (added 2026-12), www.yigly.app and the old host yiglychecker.kharagedition.com, plus
 * yiglychecker.com. Leaving a served domain out breaks sign-in there: /v1/auth/login is a
 * cross-origin POST, and its preflight gets no Access-Control-Allow-Origin.
 * Native apps and Desktop send no Origin and are not affected. Add Netlify previews etc. via
 * CORS_ORIGINS; setting CORS_ORIGINS replaces this whole list.
 */
export const DEFAULT_CORS_ORIGINS = [
  'https://yigly.app',
  'https://www.yigly.app',
  'https://yiglychecker.kharagedition.com',
  'https://yiglychecker.com',
  'https://www.yiglychecker.com',
].join(',');

/** Values published in backend/.env.example; anyone can read them, so production refuses them. */
const PLACEHOLDER_SECRETS = new Set([
  'your_jwt_secret_minimum_32_chars_here',
  'your_admin_secret_here',
  'change_me',
  'changeme',
  'secret',
]);

function isPlaceholderSecret(value: string): boolean {
  return PLACEHOLDER_SECRETS.has(value.trim().toLowerCase()) || /^(.)\1*$/.test(value);
}

/**
 * Reasons the app must not start in production with these secrets. JWT_SECRET signs every
 * session token and ADMIN_SECRET opens /admin, so a published value hands out both.
 * An unset ADMIN_SECRET stays allowed (admin routes then always answer 401).
 */
export function productionSecretProblems(cfg: { JWT_SECRET: string; ADMIN_SECRET?: string }): string[] {
  const problems: string[] = [];
  if (isPlaceholderSecret(cfg.JWT_SECRET)) problems.push('JWT_SECRET is a placeholder value');
  if (cfg.ADMIN_SECRET !== undefined && cfg.ADMIN_SECRET !== '' && isPlaceholderSecret(cfg.ADMIN_SECRET)) {
    problems.push('ADMIN_SECRET is a placeholder value');
  }
  return problems;
}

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
  // Hosts for the first model of the Tibetan chain (DeepSeek 1017), comma-separated OpenRouter host slugs in
  // order, e.g. "cohere/fp8,deepinfra/fp8". Empty (default): the pinned hosts in config/models.ts. Cheaper hosts
  // scored the same in the 2026-12-09 benchmark: docs/ai-models/TIBETAN-COST-ACCURACY.md.
  AI_TIBETAN_PRIMARY_HOSTS: z.string().default(''),
  // The model tried first for translations to or from Tibetan (both directions), e.g.
  // "google/gemini-3.1-flash-lite". It must be in config/models.ts with the translation task; anything else is
  // ignored. The Tibetan chain stays behind it as the fallback. Empty (default): off, so English-to-Tibetan
  // stays on the default model and Tibetan-to-English on the Tibetan chain.
  // Why and which model: docs/ai-models/LATENCY-AND-TRANSLATION-2026-12.md.
  AI_TIBETAN_TRANSLATION_MODEL: z.string().default(''),
  // Kill switch for the Tibetan rule safety net (particle agreement and shad / tsheg repairs applied
  // to the model's corrected text). 'false' returns the model's text unchanged.
  TIBETAN_RULES_ENABLED: z.string().transform(val => val !== 'false').default('true'),
  // Tibetan: after the rules, a second small model call picks among the options of the rules' possible issues
  // (utils/tibetan/ai-choice.ts). 'false' leaves them as cards only.
  TIBETAN_AI_CHOICE_ENABLED: z.string().transform(val => val !== 'false').default('true'),
  // English rules (Harper) in the quick check, the AI-down fallback and the rules-vs-AI comparison.
  // On by default since 2026-12-02 (owner decision): the iOS app and keyboard have no room for Harper
  // on the device and read English through /v1/grammar/quick. Harper is loaded once, on the first
  // English text: measured 2026-12-02 on Linux (Node 20 and 22, whole app loaded, no traffic) the
  // process went from about 85-100 MB to about 600 MB RSS and stayed at 560-650 MB over 300 checks.
  // It needs a dyno of 1 GB or more, never the 512 MB Eco dyno. 'false' turns English off again
  // (Tibetan rules work either way).
  QUICK_ENGLISH_ENABLED: z.string().transform(val => val !== 'false').default('true'),
  // Rules vs AI (docs/analytics/ANALYTICS-PLAN.md D5): on each AI grammar check, also run the quick
  // check's rules on the original text and record both results side by side (analytics.check_results).
  // Never slows or fails the answer. 'false' turns it off. English needs QUICK_ENGLISH_ENABLED too.
  RULES_VS_AI_ENABLED: z.string().transform(val => val !== 'false').default('true'),
  // Longest the rules may take for the comparison (ms); a slower run is dropped, not waited for.
  RULES_VS_AI_BUDGET_MS: z.string().default('3000'),
  // Harper runs in worker threads with a short queue (utils/basic-check/harper-pool.ts, 2026-12-04).
  // Each worker is its own copy of Harper (about 250-300 MB on Alpine): keep 1 on a 1 GB dyno.
  HARPER_WORKERS: z.string().default('1'),
  // Longest a text waits for a worker (ms); past it the text is refused ("busy, try again").
  HARPER_MAX_WAIT_MS: z.string().default('1000'),
  // Most texts waiting at once; more are refused at once.
  HARPER_QUEUE_MAX: z.string().default('200'),
  // A lint running longer than this (ms) restarts its worker (the slowest measured is about 500 ms).
  HARPER_LINT_TIMEOUT_MS: z.string().default('5000'),
  // Long texts (timeout plan Step 3, backend/docs/LONG-TEXT-CHUNKING.md). 'true': a grammar check or a translation
  // longer than its chunk size is split at paragraph and sentence ends and the pieces go to the model in
  // parallel (utils/long-text.ts), so the answer takes about as long as one piece instead of the whole text.
  // Same words charged, same answer shape. Off by default; recommended 'true' after a look at the quality notes in
  // the doc.
  AI_LONG_TEXT_CHUNKING_ENABLED: z.string().transform(val => val === 'true').default('false'),
  // Most pieces of one request sent to the model at once (each also takes a slot of the global AI queue of 10).
  AI_LONG_TEXT_CONCURRENCY: z.string().default('4'),
  // 'true': Rewrite (tone), Humanize and Reply stream their answer as server-sent events to a client that asks
  // with `Accept: text/event-stream`; other clients get JSON as before. Off by default (JSON for everyone).
  AI_STREAMING_ENABLED: z.string().transform(val => val === 'true').default('false'),
  // Tibetan for the newer AI actions (Reply, Summary, Continue, Explain, My tones, My assistants).
  // Off until a native speaker has reviewed their Tibetan prompts (owner, 2026-12-07): Tibetan text
  // gets 422 LANGUAGE_NOT_AVAILABLE. 'true' turns it on.
  AI_ACTIONS_TIBETAN_ENABLED: z.string().transform(val => val === 'true').default('false'),
  // The honorific (ཞེ་ས།) converter. Off until a native speaker approves its prompt and test set
  // (docs/ai-models/HONORIFIC-CONVERTER-REVIEW.md): 403 FEATURE_NOT_AVAILABLE. 'true' turns it on.
  AI_HONORIFIC_ENABLED: z.string().transform(val => val === 'true').default('false'),
  // The new plans and units allowance (docs/billing/PAYMENTS-PLAN.md §8, domain/allowance.ts). Off until
  // web checkout works in test mode; while off, the old word limits (domain/plans.ts) apply unchanged.
  NEW_PLANS_ENABLED: z.string().transform(val => val === 'true').default('false'),
  // Kill switch for the Tibetan checklist added to the grammar prompt (honorific words, ergative).
  TIBETAN_PROMPT_HINTS_ENABLED: z.string().transform(val => val !== 'false').default('true'),
  // Pause between attempts inside the chain, in ms (kept tiny; tests set it to 0).
  AI_CHAIN_RETRY_DELAY_MS: z.string().default('200'),
  // Hedged second attempt (timeout plan Step 2, backend/docs/AI-HEDGING.md). Off by default: when the
  // first model of a chain has not answered within its "slow" threshold, the next model of the chain
  // starts too, and the first valid answer wins. 'true' turns it on.
  AI_HEDGE_ENABLED: z.string().transform(val => val === 'true').default('false'),
  // The threshold never goes below this (ms), however fast the recent answers were.
  AI_HEDGE_FLOOR_MS: z.coerce.number().int().min(500).max(30_000).catch(2_500),
  // The threshold until a task + model + length bucket has AI_HEDGE_MIN_SAMPLES answers (ms). Either way
  // it is capped at 60% of the first attempt's time limit (but not below the floor).
  AI_HEDGE_DEFAULT_MS: z.coerce.number().int().min(500).max(30_000).catch(4_000),
  // Answers needed before the rolling p90 replaces the default.
  AI_HEDGE_MIN_SAMPLES: z.coerce.number().int().min(1).max(1_000).catch(20),
  // At most this share of chain requests may start a hedge (token bucket; 0.1 = 10%).
  AI_HEDGE_BUDGET_RATIO: z.coerce.number().min(0).max(1).catch(0.1),
  // Hedges allowed in a burst on top of the ratio (the bucket's size).
  AI_HEDGE_BUDGET_BURST: z.coerce.number().int().min(0).max(100).catch(3),
  // No hedge starts when less than this is left of the request's AI deadline (ms).
  AI_HEDGE_MIN_REMAINING_MS: z.coerce.number().int().min(0).max(30_000).catch(3_000),

  // New Relic
  NEW_RELIC_LICENSE_KEY: z.string().optional(),
  NEW_RELIC_APP_NAME: z.string().default('yiglychecker-api'),
  NEW_RELIC_ACCOUNT_ID: z.string().optional(),

  // Rate limiting
  RATE_LIMIT_WINDOW_MS: z.string().default('60000'),
  RATE_LIMIT_MAX_REQUESTS: z.string().default('60'),
  SSE_RATE_LIMIT_MAX: z.string().default('5'),
  USER_RATE_LIMIT_MAX: z.string().default('20'),  // per-uid, per window
  QUICK_RATE_LIMIT_MAX: z.string().default('60'), // per-uid, per window, POST /v1/grammar/quick only
  USER_DAILY_QUOTA: z.string().default('50'),      // AI calls per user per day

  // Free try (public tool pages, no sign-in): per-visitor and site-wide daily caps
  TRY_DAILY_LIMIT_PER_IP: z.string().default('5'),
  TRY_DAILY_GLOBAL_LIMIT: z.string().default('1000'),

  // CORS — comma-separated origins, or '*' for any (not recommended in production)
  CORS_ORIGINS: z.string().default(DEFAULT_CORS_ORIGINS),

  // Admin — protects /admin/* routes via X-Admin-Key header
  ADMIN_SECRET: z.string().optional(),

  // Product analytics (see backend/src/analytics). 'none' accepts events and drops them;
  // 'bigquery' writes them to BIGQUERY_DATASET.BIGQUERY_EVENTS_TABLE using the Firebase
  // service account (needs BigQuery Data Editor + BigQuery Job User).
  ANALYTICS_SINK: z.enum(['none', 'bigquery']).default('none'),
  BIGQUERY_DATASET: z.string().default('analytics'),
  BIGQUERY_EVENTS_TABLE: z.string().default('events'),
  BIGQUERY_FEEDBACK_TABLE: z.string().default('feedback'),
  BIGQUERY_CHECK_RESULTS_TABLE: z.string().default('check_results'),
  BIGQUERY_LOCATION: z.string().default('US'),
  // Analytics dashboard (Analytics/, its own Netlify site): the only browser origins that may call
  // /v1/admin/analytics/*. Comma-separated, e.g. https://yigly-analytics.netlify.app. Empty = none
  // (localhost is still allowed outside production).
  ANALYTICS_DASHBOARD_ORIGINS: z.string().default(''),
  // Dataset of the safety layer (plan §4.2), read by the aggregation job for risk flags.
  BIGQUERY_SAFETY_DATASET: z.string().default('safety'),
  // Bytes-billed cap per analytics query (jobs and dashboard API): a query that would scan more
  // fails instead of costing money. Default 5 GB; the free tier is 1 TB a month.
  ANALYTICS_MAX_BYTES_BILLED: z.coerce.number().int().positive().default(5_000_000_000),

  // Safety records (backend/src/safety, docs/analytics/ANALYTICS-PLAN.md §4.2): raw IP, geo and
  // network per request and per sign-in, in a separate, locked-down dataset. 'none' (default) keeps
  // nothing; 'bigquery' writes to SAFETY_DATASET with the Firebase service account.
  SAFETY_SINK: z.enum(['none', 'bigquery']).default('none'),
  SAFETY_DATASET: z.string().regex(/^[A-Za-z0-9_]{1,1024}$/, 'SAFETY_DATASET must be a BigQuery dataset id').default('safety'),
  // HMAC key for ip_hash and text_hash. Unset: derived from JWT_SECRET (HKDF), so the hashes change
  // if JWT_SECRET is rotated. Set it (32+ random characters) to keep them stable.
  SAFETY_HASH_KEY: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(32, 'SAFETY_HASH_KEY must be at least 32 characters').optional(),
  ),
  // Key for the encrypted text store `safety.texts` (safety/text-crypto.ts): "v1:<base64 of 32
  // random bytes>"; to rotate, "v2:<new>,v1:<old>". Unset or invalid = the text store is off (logged
  // once, never a crash). Back it up: without it the stored texts cannot be read.
  SAFETY_TEXT_KEY: z.string().optional(),
  // Folder with the DB-IP Lite databases (downloaded at image build time, never committed).
  // Missing files = no geo / network fields, logged once.
  GEOIP_DIR: z.string().default('geoip'),
  // Which location database to load: 'city' (country, region, city; ~137 MB of memory), 'country'
  // (~10 MB) or 'off'. The network (ASN) database (~10 MB) loads unless 'off'. Restart applies it.
  GEOIP_LOCATION: z.enum(['city', 'country', 'off']).default('city'),
  // The region this backend runs in, stamped on events (server_region) for latency by country.
  SERVER_REGION: z.string().max(40).default('heroku-us'),

  // Redis — Upstash Redis for caching
  REDIS_URL: z.string().optional(),
  // Keys the cache's HMAC key names and encrypts its values (utils/cache.ts). Without it the
  // cache stays off. Changing it empties the cache; nothing else depends on it.
  CACHE_KEY_SECRET: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(32, 'CACHE_KEY_SECRET must be at least 32 characters').optional(),
  ),

  // Google Play Billing (docs/billing/PLAY-BILLING-POLICY.md, modules/billing). Merged dark: off unless
  // PLAY_BILLING_ENABLED is 'true' (Tashi, 2026-12-09: no store payments for now; payments move to the
  // website later). Off = /v1/billing is not mounted (404) and no Play grant is ever written, so plans
  // work exactly as before. On but without the service-account key, the routes answer 503.
  PLAY_BILLING_ENABLED: z.string().transform((val) => val === 'true').default('false'),
  GOOGLE_PLAY_PACKAGE_NAME: z.string().default('com.kharagedition.yiglychecker'),
  // The service account's JSON key (or that JSON in base64). Needs "View financial data" and
  // "Manage orders and subscriptions" in Play Console. Never commit it; never log it.
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: z.string().optional(),
  // Comma-separated subscription product ids that mean Premium (Play Console → Subscriptions).
  GOOGLE_PLAY_PREMIUM_PRODUCT_IDS: z.string().default('yigly_premium'),
  // 'false': purchases by Play licence testers (test cards) give no Premium. On by default, so Tashi's
  // testers can try the purchase flow on the internal track.
  GOOGLE_PLAY_ALLOW_TEST_PURCHASES: z.string().transform((val) => val !== 'false').default('true'),
  // Secret in the Pub/Sub push URL for Real-time Developer Notifications
  // (…/v1/billing/play/rtdn?token=<this>). Unset = the notification route answers 404.
  GOOGLE_PLAY_RTDN_TOKEN: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(32, 'GOOGLE_PLAY_RTDN_TOKEN must be at least 32 characters').optional(),
  ),

  // Referral (docs/billing/REFERRAL.md): invite a friend, both get Premium days when the friend signs up
  // and verifies. Merged dark (Tashi, 2026-12-09): off unless 'true'. Off = both /v1/referral routes
  // answer 503 and the app hides the invite card.
  REFERRAL_ENABLED: z.string().transform((val) => val === 'true').default('false'),
  REFERRAL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  // Only accounts at most this many days old may use an invite.
  REFERRAL_MAX_ACCOUNT_AGE_DAYS: z.coerce.number().int().min(1).max(365).default(14),
  // Rewarded invites per inviter, ever, and in any 24 hours.
  REFERRAL_MAX_REWARDS: z.coerce.number().int().min(0).max(1000).default(10),
  REFERRAL_MAX_REWARDS_PER_DAY: z.coerce.number().int().min(0).max(100).default(3),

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

// Refuse published placeholder secrets in production
if (parsed.data.NODE_ENV === 'production') {
  const problems = productionSecretProblems(parsed.data);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`❌  ${problem}. Set a random value (32+ characters).`);
    process.exit(1);
  }
}

if (parsed.data.NODE_ENV === 'production' && (parsed.data.ADMIN_SECRET ?? '').length > 0 && (parsed.data.ADMIN_SECRET ?? '').length < 32) {
  console.warn('⚠️  WARNING: ADMIN_SECRET is shorter than 32 characters. Use a long random value.');
}

if (parsed.data.NODE_ENV === 'production' && parsed.data.CORS_ORIGINS.trim() === '*') {
  console.warn('⚠️  WARNING: CORS_ORIGINS=* lets any website call the API from a browser. List the real origins.');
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
