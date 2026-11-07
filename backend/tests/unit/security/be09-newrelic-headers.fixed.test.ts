// Security audit 2026-11-04: regression test for BE-9 (flipped copy of the audit's be09 proof).
// New Relic must not record the admin key, auth headers or query strings.

import type { Request } from 'express';
import { redactHeaders } from '../../../src/middleware/error.middleware';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { config } = require('../../../newrelic.js') as {
  config: { allow_all_headers: boolean; attributes: { exclude: string[] } };
};

describe('BE-9: New Relic does not record secret headers', () => {
  it('allow_all_headers is off', () => {
    expect(config.allow_all_headers).toBe(false);
  });

  it('the exclude list names the admin key, auth, request id and query parameters', () => {
    expect(config.attributes.exclude).toEqual(
      expect.arrayContaining([
        'request.headers.cookie',
        'request.headers.authorization',
        'request.headers.xAdminKey',
        'request.headers.xRequestId',
        'request.parameters.*',
      ]),
    );
  });
});

describe('BE-9: error logs redact secret headers', () => {
  it('replaces authorization, cookie and x-admin-key, keeps the rest', () => {
    const headers = {
      authorization: 'Bearer abc',
      cookie: 'a=b',
      'x-admin-key': 'secret',
      'content-type': 'application/json',
    } as unknown as Request['headers'];
    expect(redactHeaders(headers)).toEqual({
      authorization: '[redacted]',
      cookie: '[redacted]',
      'x-admin-key': '[redacted]',
      'content-type': 'application/json',
    });
  });
});
