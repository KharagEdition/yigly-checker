import winston from 'winston';
import { env } from '../config/env';

// @newrelic/winston-enricher adds New Relic trace/span IDs to every log entry,
// correlating application logs with distributed traces in New Relic One.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const newrelicFormatter = require('@newrelic/winston-enricher')(winston);

const { combine, timestamp, json, colorize, simple, errors } = winston.format;

const developmentFormat = combine(
  errors({ stack: true }),
  colorize({ all: true }),
  timestamp({ format: 'HH:mm:ss' }),
  simple(),
);

const productionFormat = combine(
  errors({ stack: true }),
  timestamp(),
  newrelicFormatter(),
  json(),
);

const logger = winston.createLogger({
  level: env.NODE_ENV === 'production' ? 'info' : 'debug',
  format: env.NODE_ENV === 'production' ? productionFormat : developmentFormat,
  defaultMeta: {
    service: env.NEW_RELIC_APP_NAME,
    environment: env.NODE_ENV,
  },
  transports: [
    new winston.transports.Console({
      silent: env.NODE_ENV === 'test',
    }),
  ],
  exitOnError: false,
});

export default logger;
