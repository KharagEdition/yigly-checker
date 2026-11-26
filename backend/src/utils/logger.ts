import winston from 'winston';
import { env } from '../config/env';

/**
 * Logging policy (privacy):
 *
 *  - NODE_ENV=development  -> full logs in the console (request details, model choices,
 *                             costs, errors) to help while building.
 *  - production / test     -> the app writes NO logs. Nothing about requests, users or text
 *                             ever reaches the console, Heroku logs or New Relic Logs.
 *
 * The only output in production is `lifecycleLog` below: a few FIXED sentences about the
 * server starting or crashing, or an AI provider refusing our account (utils/ai-monitor.ts).
 * They never carry request data, and the deploy pipeline
 * (.github/scripts/heroku.sh boot-test) reads them to confirm the app booted.
 *
 * Because NODE_ENV defaults to `production` (see config/env.ts), a missing NODE_ENV is silent,
 * never verbose. To see logs locally set NODE_ENV=development in backend/.env.
 */
const LOGGING_ENABLED = env.NODE_ENV === 'development';

const { combine, colorize, simple, errors, timestamp } = winston.format;

const logger = winston.createLogger({
  level: 'debug',
  silent: !LOGGING_ENABLED,
  format: combine(errors({ stack: true }), colorize({ all: true }), timestamp({ format: 'HH:mm:ss' }), simple()),
  defaultMeta: {
    service: env.NEW_RELIC_APP_NAME,
    environment: env.NODE_ENV,
  },
  transports: [new winston.transports.Console()],
  exitOnError: false,
});

/**
 * Prints a fixed sentence in production (and nothing in development, where `logger` already
 * prints, or in tests). Pass ONLY constant text: never an error message, an id or any user data.
 */
export function lifecycleLog(message: string, level: 'info' | 'warn' | 'error' = 'info'): void {
  if (env.NODE_ENV !== 'production') return;
  const stream = level === 'info' ? process.stdout : process.stderr;
  stream.write(`${level.toUpperCase()} ${message}\n`);
}

export default logger;
