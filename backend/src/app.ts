import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { apiRateLimiter } from './middleware/rateLimit.middleware';
import { errorMiddleware, notFoundMiddleware } from './middleware/error.middleware';
import { requestIdMiddleware } from './middleware/request-id.middleware';
import { openApiSpec } from './config/swagger';

// Routers
import authRouter from './modules/auth/auth.router';
import grammarRouter from './modules/grammar/grammar.router';
import toneRouter from './modules/tone/tone.router';
import translationRouter from './modules/translation/translation.router';
import contentRouter from './modules/content/content.router';
import adminRouter from './modules/admin/admin.router';
import userRouter from './modules/user/user.router';
import documentRouter from './modules/document/document.router';

const app = express();

// ─── Request ID (must be first for proper tracing) ─────────────────────────────
app.use(requestIdMiddleware);

// ─── Proxy Trust ──────────────────────────────────────────────────────────────
// Trust the first upstream proxy hop (ngrok in dev, Cloud Run / load balancer
// in production). Required for express-rate-limit to correctly identify clients
// when X-Forwarded-For is present, and for req.ip to return the real client IP.
app.set('trust proxy', 1);

// ─── Security ────────────────────────────────────────────────────────────────
// Relax helmet's CSP for Swagger UI to load its inline scripts and styles
app.use(
  helmet({
    contentSecurityPolicy:
      env.NODE_ENV === 'production'
        ? undefined
        : {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", "'unsafe-inline'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:', 'https:'],
            },
          },
  }),
);
app.use(
  cors({
    origin: env.CORS_ORIGINS === '*' ? '*' : env.CORS_ORIGINS.split(',').map((o) => o.trim()),
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Key', 'X-Request-ID'],
  }),
);

// ─── Body Parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ─── Swagger UI — API Docs ────────────────────────────────────────────────────
// Available at http://localhost:3000/docs
app.use(
  '/docs',
  swaggerUi.serve,
  swaggerUi.setup(openApiSpec, {
    customSiteTitle: 'YiglyChecker API Docs',
    swaggerOptions: {
      persistAuthorization: true,          // keeps the token after page refresh
      displayRequestDuration: true,        // shows how long each request took
      defaultModelsExpandDepth: 2,
      tryItOutEnabled: true,               // "Try it out" open by default
    },
  }),
);

// Raw OpenAPI JSON — useful for Postman import
app.get('/docs.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.json(openApiSpec);
});

// ─── Dev Routes (development only) ───────────────────────────────────────────
if (env.NODE_ENV === 'development') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const devRouter = require('./modules/dev/dev.router').default;
  app.use('/dev', devRouter);
}

// ─── Rate Limiting ────────────────────────────────────────────────────────────
app.use('/v1', apiRateLimiter);

// ─── Health Check ─────────────────────────────────────────────────────────────
const AI_MODEL_MAP: Record<string, string> = {
  gemini: env.GEMINI_MODEL,
  openai: env.OPENAI_MODEL,
  anthropic: env.ANTHROPIC_MODEL,
};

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

// ─── Admin Routes (all environments) ─────────────────────────────────────────
app.use('/admin', adminRouter);

// ─── API Routes ───────────────────────────────────────────────────────────────
app.use('/v1/auth', authRouter);
app.use('/v1/user', userRouter);
app.use('/v1/grammar', grammarRouter);
app.use('/v1/tone', toneRouter);
app.use('/v1/translation', translationRouter);
app.use('/v1/content', contentRouter);
app.use('/v1/documents', documentRouter);

// ─── Error Handling ───────────────────────────────────────────────────────────
app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
