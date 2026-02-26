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
import { initCache, closeCache } from './utils/cache';
import { initAiProvider } from './providers/ai/ai.factory';
import { firestoreDb } from './config/firebase';
import { configRepository } from './repositories/config.repository';

// Eagerly initialize Firebase on startup so connection errors surface immediately
import './config/firebase';

const PORT = parseInt(env.PORT, 10);

const server = http.createServer(app);

server.listen(PORT, async () => {
  logger.info(`🚀  YiglyChecker API running`, {
    port: PORT,
    environment: env.NODE_ENV,
    aiProvider: env.AI_PROVIDER,
  });

  // 1. Initialize Firebase config
  try {
    await configRepository.initialize();
    logger.info('Configuration system ready');
  } catch (err) {
    logger.error('Failed to initialize configuration', { error: (err as Error).message });
  }

  // 2. Initialize AI provider and budget
  try {
    await initAiProvider();
  } catch (err) {
    logger.warn('AI provider initialization failed, continuing anyway', {
      error: (err as Error).message,
    });
  }

  // 3. Initialize Redis cache (non-blocking)
  try {
    await initCache();
    logger.info('Cache system ready');
  } catch (err) {
    logger.warn('Cache initialization failed, continuing without cache', {
      error: (err as Error).message,
    });
  }
});

// ─── Graceful Shutdown ────────────────────────────────────────────────────────

const shutdown = async (signal: string) => {
  logger.info(`${signal} received — shutting down gracefully`);

  // Stop accepting new connections
  server.close(async () => {
    logger.info('HTTP server closed');

    // Close connections
    try {
      await Promise.all([
        closeCache(),
        firestoreDb.terminate(),
        // Firebase Auth doesn't have a delete method in newer versions
      ]);
      logger.info('All connections closed gracefully');
      process.exit(0);
    } catch (err) {
      logger.error('Error during shutdown', { error: (err as Error).message });
      process.exit(1);
    }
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
