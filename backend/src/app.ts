import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';

import { env } from './config/env';
import { openApiSpec } from './config/swagger';
import { apiRateLimiter } from './middleware/rateLimit.middleware';
import { AppError, errorMiddleware, notFoundMiddleware } from './middleware/error.middleware';
import { requestIdMiddleware } from './middleware/request-id.middleware';

// Routers
import authRouter from './modules/auth/auth.router';
import billingRouter from './modules/billing/billing.router';
import referralRouter from './modules/referral/referral.router';
import adminRouter from './modules/admin/admin.router';
import contentRouter from './modules/content/content.router';
import documentRouter from './modules/document/document.router';
import grammarRouter from './modules/grammar/grammar.router';
import humanizeRouter from './modules/humanize/humanize.router';
import tryRouter from './modules/try/try.router';
import toneRouter from './modules/tone/tone.router';
import translationRouter from './modules/translation/translation.router';
import userRouter from './modules/user/user.router';
import eventsRouter from './modules/events/events.router';
import feedbackRouter from './modules/feedback/feedback.router';
import analyticsAdminRouter from './modules/analytics-admin/analytics-admin.router';
import rulesResultsRouter from './modules/rules/rules-results.router';
import deviceAiRouter from './modules/device-ai/device-ai.router';
import replyRouter from './modules/reply/reply.router';
import assistRouter from './modules/assist/assist.router';
import pricingRouter from './modules/pricing/pricing.router';
import { apiRequestEvents } from './middleware/analytics.middleware';
import { serverEvents } from './middleware/server-events.middleware';
import { safetyRequests } from './middleware/safety.middleware';

// ─── CORS origins ─────────────────────────────────────────────────────────────

/** A local dev server (website on localhost) may call a non-production API. */
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const allowedOrigins = env.CORS_ORIGINS.split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function isAllowedOrigin(origin: string): boolean {
  if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) return true;
  return env.NODE_ENV !== 'production' && LOCAL_ORIGIN.test(origin);
}

/** The staff analytics API answers browsers on the dashboard's own site only (never '*'). */
export const ANALYTICS_API_PREFIX = '/v1/admin/analytics';

export function isAllowedAnalyticsOrigin(
  origin: string,
  dashboardOrigins: string = env.ANALYTICS_DASHBOARD_ORIGINS,
  nodeEnv: string = env.NODE_ENV,
): boolean {
  const list = dashboardOrigins.split(',').map((o) => o.trim()).filter((o) => o && o !== '*');
  if (list.includes(origin)) return true;
  return nodeEnv !== 'production' && LOCAL_ORIGIN.test(origin);
}

/** Express matches routes case-insensitively, so this check must too. */
function isAnalyticsPath(path: string): boolean {
  const p = path.toLowerCase();
  return p === ANALYTICS_API_PREFIX || p.startsWith(`${ANALYTICS_API_PREFIX}/`);
}

// ─── App ───────────────────────────────────────────────────────────────────────

const app = express();

// Every route reads flat query strings (?email=, ?limit=). Node's parser instead of qs: no nested
// objects from `a[b]=c`, and qs (pinned by Express 4) is no longer on the request path.
// Must be set before the first app.use(), which captures the parser.
app.set('query parser', 'simple');

// Request ID must be first for proper distributed tracing
app.use(requestIdMiddleware);

// Trust the first upstream proxy hop (ngrok in dev, Cloud Run / load balancer in prod).
// Required so express-rate-limit sees the real client IP from X-Forwarded-For.
app.set('trust proxy', 1);

// ─── Security ─────────────────────────────────────────────────────────────────

app.use(
  helmet({
    // Relax CSP in non-production so Swagger UI can load its inline scripts/styles
    contentSecurityPolicy:
      env.NODE_ENV === 'production'
        ? undefined
        : {
            directives: {
              defaultSrc: ["'self'"],
              imgSrc: ["'self'", 'data:', 'https:'],
              scriptSrc: ["'self'", "'unsafe-inline'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
            },
          },
  }),
);

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    const allowed = isAnalyticsPath(req.path ?? '')
      ? origin === undefined || isAllowedAnalyticsOrigin(origin)
      : origin === undefined || isAllowedOrigin(origin);
    callback(null, {
      // X-Admin-Key is not allowed: admin calls come from scripts, never from a web page.
      // X-Client-*: platform, app version and time zone for analytics (safety/request-context.ts).
      allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-ID', 'X-Client-Platform', 'X-Client-Version', 'X-Client-TZ', 'Idempotency-Key'],
      exposedHeaders: ['X-Request-ID'], // the website reads it to attach feedback to a result
      methods: ['DELETE', 'GET', 'PATCH', 'POST'],
      origin: allowed,
    });
  }),
);

// ─── Body Parsing ──────────────────────────────────────────────────────────────

// JSON only. No client sends compressed bodies (inflate off → 415) or form posts (no urlencoded parser).
app.use(express.json({ limit: '1mb', inflate: false }));

// ─── API Docs (not in production) ────────────────────────────────────────────

/** The docs describe every route, the admin header and the dev-token contract: 404 in production. */
function docsOutsideProduction(req: express.Request, _res: express.Response, next: express.NextFunction): void {
  if (env.NODE_ENV === 'production') return next(new AppError('NOT_FOUND', `Route ${req.method} ${req.path} not found.`, 404));
  next();
}

app.use(
  '/docs',
  docsOutsideProduction,
  swaggerUi.serve,
  swaggerUi.setup(openApiSpec, {
    customSiteTitle: 'YiglyChecker API Docs',
    swaggerOptions: {
      defaultModelsExpandDepth: 2,
      displayRequestDuration: true,
      tryItOutEnabled: true,
    },
  }),
);

// Raw OpenAPI JSON — useful for Postman / SDK generation
app.get('/docs.json', docsOutsideProduction, (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.json(openApiSpec);
});

// ─── Dev-only Routes ───────────────────────────────────────────────────────────

if (env.NODE_ENV === 'development') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const devRouter = require('./modules/dev/dev.router').default;
  app.use('/dev', devRouter);
}

// ─── Rate Limiting ─────────────────────────────────────────────────────────────

app.use('/v1', serverEvents); // word limit, rate limit, blocked and AI-failed events (before the limiter)
// Before the rate limiter, so refused calls (429) are in the safety records too (no-op unless SAFETY_SINK=bigquery).
app.use(safetyRequests);
app.use('/v1', apiRateLimiter);
app.use(apiRequestEvents); // one analytics event per AI request (no-op when ANALYTICS_SINK=none)

// ─── Public Routes ─────────────────────────────────────────────────────────────

app.get('/', (_req, res) => {
  res.status(200).json({
    name: 'YiglyChecker API',
    version: process.env.npm_package_version ?? '1.0.0',
    ...(env.NODE_ENV === 'production' ? {} : { docs: '/docs' }),
    health: '/health',
  });
});

// Kept minimal: the deploy smoke test only needs a 200. No environment, provider or model.
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version ?? '1.0.0',
  });
});

// ─── Admin Routes ──────────────────────────────────────────────────────────────

app.use('/admin', adminRouter);

// ─── API v1 Routes ─────────────────────────────────────────────────────────────

app.use(ANALYTICS_API_PREFIX, analyticsAdminRouter); // staff dashboard (Firebase ID token + staff role)
app.use('/v1/auth', authRouter);
// Google Play purchases and Google's notifications. Merged dark (Tashi, 2026-12-09: no store payments
// for now, payments move to the website later): mounted only when PLAY_BILLING_ENABLED is 'true'.
if (env.PLAY_BILLING_ENABLED) app.use('/v1/billing', billingRouter);
app.use('/v1/content', contentRouter);
app.use('/v1/events', eventsRouter); // product analytics from web and apps
app.use('/v1/feedback', feedbackRouter); // thumbs up/down and problem reports
app.use('/v1/device-ai', deviceAiRouter); // text + answer of an AI check run on the device (safety layer)
app.use('/v1/documents', documentRouter);
app.use('/v1/grammar', grammarRouter);
app.use('/v1/humanize', humanizeRouter);
app.use('/v1/assist', assistRouter); // More tab: summary, continue, explain
app.use('/v1/reply', replyRouter); // three replies to a message the user selected or pasted
app.use('/v1/pricing', pricingRouter); // public website prices by country (404 while NEW_PLANS_ENABLED is off)
app.use('/v1/referral', referralRouter); // invite a friend, both get Premium days
app.use('/v1/rules', rulesResultsRouter); // final text + results of the rules run on the device (safety layer)
app.use('/v1/try', tryRouter); // public free try for the website's tool pages
app.use('/v1/tone', toneRouter);
app.use('/v1/translation', translationRouter);
app.use('/v1/user', userRouter);

// ─── Error Handling (must be last) ────────────────────────────────────────────

app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;