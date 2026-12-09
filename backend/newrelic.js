'use strict';

/**
 * New Relic agent configuration.
 * All sensitive values are read from environment variables.
 * See: https://docs.newrelic.com/docs/apm/agents/nodejs-agent/installation-configuration/nodejs-agent-configuration/
 */
exports.config = {
  app_name: [process.env.NEW_RELIC_APP_NAME || 'yiglychecker-api'],
  license_key: process.env.NEW_RELIC_LICENSE_KEY || '',

  logging: {
    level: process.env.NODE_ENV === 'production' ? 'info' : 'warn',
    enabled: true,
    filepath: 'stdout',
  },

  distributed_tracing: {
    enabled: true,
  },

  application_logging: {
    enabled: true,
    forwarding: {
      enabled: true,
      max_samples_stored: 10000,
    },
    local_decorating: {
      enabled: false,
    },
    metrics: {
      enabled: true,
    },
  },

  // Only the agent's default safe headers (Accept, Content-Type, User-Agent, …) are recorded.
  // With allow_all_headers every request header, including X-Admin-Key, became a transaction attribute.
  allow_all_headers: false,

  error_collector: {
    enabled: true,
    ignore_status_codes: [401, 403, 404, 422, 429],
  },

  transaction_tracer: {
    enabled: true,
    record_sql: 'off',
  },

  attributes: {
    exclude: [
      'request.headers.cookie',
      'request.headers.authorization',
      'request.headers.proxyAuthorization',
      'request.headers.xAdminKey',
      'request.headers.x-admin-key',
      'request.headers.xRequestId',
      'request.headers.x-request-id',
      // Query strings can carry an email (GET /admin/users?email=).
      'request.parameters.*',
      'request.headers.setCookie*',
      'response.headers.cookie',
      'response.headers.authorization',
      'response.headers.setCookie*',
    ],
  },
};
