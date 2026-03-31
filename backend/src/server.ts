/**
 * Server entry point.
 *
 * Load order is critical:
 *   1. dotenv  — must populate env vars before anything else imports them
 *   2. newrelic — must instrument Node.js internals before any app code loads
 *   3. Everything else
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
require('dotenv').config();
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('newrelic');

import http from 'http';

import app from './app';
import { env } from './config/env';
import { firestoreDb } from './config/firebase';
import { initAiProvider } from './providers/ai/ai.factory';
import { configRepository } from './repositories/config.repository';
import { initCache, closeCache } from './utils/cache';
import logger from './utils/logger';

// Eagerly import Firebase so connection errors surface at startup, not on first use
import './config/firebase';

// ─── Server ────────────────────────────────────────────────────────────────────

const PORT = parseInt(env.PORT, 10);
const server = http.createServer(app);

server.listen(PORT, async () => {
  logger.info('🚀  YiglyChecker API running', {
    environment: env.NODE_ENV,
    port: PORT,
    aiProvider: env.AI_PROVIDER,
  });

  // 1. Firebase remote config
  try {
    await configRepository.initialize();
    logger.info('Configuration system ready');
  } catch (err) {
    logger.error('Failed to initialize configuration', { error: (err as Error).message });
  }

  // 2. AI provider + budget
  try {
    await initAiProvider();
    logger.info('AI provider ready');
  } catch (err) {
    logger.warn('AI provider initialization failed — continuing without it', {
      error: (err as Error).message,
    });
  }

  // 3. Redis cache (non-blocking — app functions without it)
  try {
    await initCache();
    logger.info('Cache system ready');
  } catch (err) {
    logger.warn('Cache initialization failed — continuing without cache', {
      error: (err as Error).message,
    });
  }
});

// ─── Graceful Shutdown ─────────────────────────────────────────────────────────

const shutdown = async (signal: string): Promise<void> => {
  logger.info(`${signal} received — shutting down gracefully`);

  // Stop accepting new connections, then drain existing ones
  server.close(async () => {
    logger.info('HTTP server closed');

    try {
      await Promise.all([closeCache(), firestoreDb.terminate()]);
      logger.info('All connections closed');
      process.exit(0);
    } catch (err) {
      logger.error('Error during shutdown', { error: (err as Error).message });
      process.exit(1);
    }
  });

  // Force-kill if graceful close takes too long
  setTimeout(() => {
    logger.error('Shutdown timeout exceeded — forcing exit');
    process.exit(1);
  }, 10_000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason });
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { error: err.message, stack: err.stack });
  process.exit(1);
});

export default server;