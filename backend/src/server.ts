/**
 * Server entry point.
 *
 * IMPORTANT: Load order is critical:
 *   1. dotenv  — must set env vars before anything else
 *   2. newrelic — must instrument Node.js internals before any app modules load
 *   3. Everything else
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
require('dotenv').config();
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('newrelic');

import http from 'http';
import app from './app';
import { env } from './config/env';
import logger from './utils/logger';

// Eagerly initialize Firebase on startup so connection errors surface immediately
import './config/firebase';

const PORT = parseInt(env.PORT, 10);

const server = http.createServer(app);

server.listen(PORT, () => {
  logger.info(`🚀  YiglyChecker API running`, {
    port: PORT,
    environment: env.NODE_ENV,
    aiProvider: env.AI_PROVIDER,
  });
});

// ─── Graceful Shutdown ────────────────────────────────────────────────────────

const shutdown = (signal: string) => {
  logger.info(`${signal} received — shutting down gracefully`);
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });

  // Force-exit if server doesn't close within 10s
  setTimeout(() => {
    logger.error('Forcing shutdown after timeout');
    process.exit(1);
  }, 10_000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason });
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { error: err.message, stack: err.stack });
  process.exit(1);
});

export default server;
