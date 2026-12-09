/**
 * Server entry point.
 *
 * Load order is critical:
 *   1. dotenv — must populate env vars before anything else imports them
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
import logger, { lifecycleLog } from './utils/logger';
import { analytics } from './analytics/analytics.service';
import { safety } from './safety/safety.service';
import { geo } from './safety/geo';
import { textCrypto } from './safety/text-crypto';
import { harperPool } from './modules/grammar/quick.service';

// Eagerly import Firebase so connection errors surface at startup, not on first use
import './config/firebase';

// ─── Constants ────────────────────────────────────────────────────────────────────

const PORT = parseInt(env.PORT, 10);
const SHUTDOWN_TIMEOUT = 10_000;

// ─── Server ───────────────────────────────────────────────────────────────────────

const server = http.createServer(app);

// ─── Service Initialization ───────────────────────────────────────────────────────

interface InitTask {
  name: string;
  fn: () => Promise<void>;
  required: boolean;
}

async function initializeServices(): Promise<void> {
  const initTasks: InitTask[] = [
    {
      name: 'Configuration',
      fn: async () => {
        await configRepository.initialize();
      },
      required: false,
    },
    {
      name: 'AI Provider',
      fn: async () => {
        await initAiProvider();
      },
      required: false,
    },
    {
      name: 'Cache',
      fn: async () => {
        await initCache();
      },
      required: false,
    },
  ];

  for (const task of initTasks) {
    try {
      await task.fn();
      logger.info(`${task.name} ready`);
      // Fixed sentence for production: the deploy pipeline's boot test looks for it.
      lifecycleLog(`${task.name} ready`);
    } catch (err) {
      const error = err as Error;
      const logLevel = task.required ? 'error' : 'warn';
      logger[logLevel](`${task.name} initialization failed`, {
        error: error.message,
      });
      // The reason (error.message) stays out of production output; only the fixed sentence is printed.
      lifecycleLog(`${task.name} initialization failed`, logLevel);
    }
  }
}

// ─── Graceful Shutdown ───────────────────────────────────────────────────────────

async function shutdown(signal: string): Promise<void> {
  logger.info(`${signal} received — shutting down gracefully`);

  // Stop accepting new connections, then drain existing ones
  server.close(async () => {
    logger.info('HTTP server closed');

    try {
      await analytics.flush(); // write queued analytics events before exit
      await safety.flush(); // and queued safety rows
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
  }, SHUTDOWN_TIMEOUT).unref();
}

// ─── Error Handlers ──────────────────────────────────────────────────────────────

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason });
  lifecycleLog('Unhandled promise rejection', 'error');
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { error: err.message, stack: err.stack });
  lifecycleLog('Uncaught exception: exiting', 'error');
  process.exit(1);
});

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// ─── Start Server ─────────────────────────────────────────────────────────────────

server.listen(PORT, async () => {
  logger.info('YiglyChecker API running', {
    environment: env.NODE_ENV,
    port: PORT,
    aiProvider: env.AI_PROVIDER,
  });

  await initializeServices();
  void geo.load(); // IP location / network databases (in memory; missing files = empty fields)
  if (safety.enabled()) textCrypto.enabled(); // logs once now if SAFETY_TEXT_KEY is missing or invalid
  // Harper loads in its worker now (about 1.5 s, off the main thread), not on the first user's check.
  if (env.QUICK_ENGLISH_ENABLED) harperPool().warm();
});

server.on('error', (err: Error) => {
  logger.error('Server error', { error: err.message });
  process.exit(1);
});

export default server;
