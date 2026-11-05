/**
 * Caps for the public write routes (/v1/feedback, /v1/events), where sign-in is optional:
 * a body-size cap and daily caps per IP (anonymous), per user (signed in) and site-wide.
 * Security audit 2026-11-04, BE-7.
 */
import type { Request, Response, NextFunction } from 'express';
import { AppError } from './error.middleware';
import { optionalUid } from '../utils/optional-uid';
import { sharedCounter } from '../utils/shared-counter';
import logger from '../utils/logger';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 413 when the JSON body is bigger than `maxBytes`. The app-wide parser (app.ts) allows 1 MB; this
 * keeps oversized bodies out of Firestore and BigQuery.
 */
export function maxBodyBytes(maxBytes: number) {
  return function maxBodyBytesMiddleware(req: Request, _res: Response, next: NextFunction): void {
    const header = Number(req.headers['content-length']);
    const size = Number.isFinite(header) && header > 0 ? header : Buffer.byteLength(JSON.stringify(req.body ?? {}));
    if (size > maxBytes) {
      return next(new AppError('PAYLOAD_TOO_LARGE', `Request body is too large (max ${maxBytes} bytes).`, 413));
    }
    next();
  };
}

export interface DailyCaps {
  /** Counter name, e.g. 'feedback'. */
  name: string;
  /** Anonymous requests, per IP (anonId is chosen by the client, so it is not a usable key). */
  perIp: number;
  /**
   * Signed-in requests, per user instead of per IP, so people behind one school or office address
   * don't use up each other's allowance.
   */
  perUser: number;
  global: number;
  /** Error code and message for the 429. */
  code: string;
  message: string;
}

/** Count the request against today's caps (UTC day); 429 once any of them is over. */
export function dailyCaps(caps: DailyCaps) {
  return async function dailyCapsMiddleware(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const day = new Date().toISOString().slice(0, 10);
    const uid = optionalUid(req);
    const checks: Array<[string, number, string]> = [
      uid
        ? [`${caps.name}:user:${uid}:${day}`, caps.perUser, 'user']
        : [`${caps.name}:ip:${req.ip ?? 'unknown'}:${day}`, caps.perIp, 'ip'],
      [`${caps.name}:global:${day}`, caps.global, 'global'],
    ];

    const counts = await Promise.all(checks.map(([key]) => sharedCounter.increment(key, DAY_MS)));
    const over = checks.findIndex(([, limit], i) => counts[i].count > limit);
    if (over >= 0) {
      const scope = checks[over][2];
      // Log the first time each cap trips today, not every refused request.
      if (counts[over].count === checks[over][1] + 1) {
        logger.warn('Daily write cap reached', { request_id: req.id, cap: caps.name, scope });
      }
      return next(new AppError(caps.code, caps.message, 429));
    }
    next();
  };
}
