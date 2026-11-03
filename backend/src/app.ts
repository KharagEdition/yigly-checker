import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';

import { env } from './config/env';
import { openApiSpec } from './config/swagger';
import { apiRateLimiter } from './middleware/rateLimit.middleware';
import { errorMiddleware, notFoundMiddleware } from './middleware/error.middleware';
import { requestIdMiddleware } from './middleware/request-id.middleware';

// Routers
import authRouter from './modules/auth/auth.router';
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
import { apiRequestEvents } from './middleware/analytics.middleware';

// ─── AI model lookup (used by /health) ────────────────────────────────────────

const AI_MODEL_MAP: Record<string, string> = {
  anthropic: env.ANTHROPIC_MODEL,
  gemini: env.GEMINI_MODEL,
  openai: env.OPENAI_MODEL,
};

// ─── App ───────────────────────────────────────────────────────────────────────

const app = express();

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
  cors({
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Admin-Key', 'X-Request-ID'],
    exposedHeaders: ['X-Request-ID'], // the website reads it to attach feedback to a result
    methods: ['DELETE', 'GET', 'PATCH', 'POST'],
    origin: env.CORS_ORIGINS === '*' ? '*' : env.CORS_ORIGINS.split(',').map((o) => o.trim()),
  }),
);

// ─── Body Parsing ──────────────────────────────────────────────────────────────

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ─── API Docs ──────────────────────────────────────────────────────────────────

app.use(
  '/docs',
  swaggerUi.serve,
  swaggerUi.setup(openApiSpec, {
    customSiteTitle: 'YiglyChecker API Docs',
    swaggerOptions: {
      defaultModelsExpandDepth: 2,
      displayRequestDuration: true,
      persistAuthorization: true,
      tryItOutEnabled: true,
    },
  }),
);

// Raw OpenAPI JSON — useful for Postman / SDK generation
app.get('/docs.json', (_req, res) => {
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

app.use('/v1', apiRateLimiter);
app.use(apiRequestEvents); // one analytics event per AI request (no-op when ANALYTICS_SINK=none)

// ─── Public Routes ─────────────────────────────────────────────────────────────

app.get('/', (_req, res) => {
  res.status(200).json({
    name: 'YiglyChecker API',
    version: process.env.npm_package_version ?? '1.0.0',
    docs: '/docs',
    health: '/health',
  });
});

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version ?? '1.0.0',
    environment: env.NODE_ENV,
    aiProvider: env.AI_PROVIDER,
    aiModel: AI_MODEL_MAP[env.AI_PROVIDER],
  });
});

// ─── Admin Routes ──────────────────────────────────────────────────────────────

app.use('/admin', adminRouter);

// ─── API v1 Routes ─────────────────────────────────────────────────────────────

app.use('/v1/auth', authRouter);
app.use('/v1/content', contentRouter);
app.use('/v1/events', eventsRouter); // product analytics from web and apps
app.use('/v1/feedback', feedbackRouter); // thumbs up/down and problem reports
app.use('/v1/documents', documentRouter);
app.use('/v1/grammar', grammarRouter);
app.use('/v1/humanize', humanizeRouter);
app.use('/v1/try', tryRouter); // public free try for the website's tool pages
app.use('/v1/tone', toneRouter);
app.use('/v1/translation', translationRouter);
app.use('/v1/user', userRouter);

// ─── Error Handling (must be last) ────────────────────────────────────────────

app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;