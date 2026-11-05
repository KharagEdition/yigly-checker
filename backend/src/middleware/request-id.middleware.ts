/**
 * Request ID middleware.
 *
 * Adds a unique request ID to each request for distributed tracing and debugging.
 */

import type { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      id: string;
    }
  }
}

/**
 * Accepted client ids: 8 to 64 letters, digits, dot, dash or underscore (a UUID fits). The cap
 * matches the feedback schema's requestId. The id is echoed, logged, sent to analytics and used
 * as a key in analytics/request-meta, so anything else is replaced.
 */
export const CLIENT_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Request ID middleware.
 *
 * - Uses the client's X-Request-ID header if it matches CLIENT_REQUEST_ID
 * - Generates a new UUID otherwise
 * - Adds to response headers for client-side correlation
 */
export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const given = req.headers['x-request-id'];
  const requestId = typeof given === 'string' && CLIENT_REQUEST_ID.test(given) ? given : uuidv4();
  req.id = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
}
