import type { Request } from 'express';
import { verifyAccessToken } from './jwt';

/** The signed-in user's uid if a valid Bearer token is sent; undefined otherwise (never an error). */
export function optionalUid(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return undefined;
  try {
    return verifyAccessToken(header.slice(7)).uid;
  } catch {
    return undefined;
  }
}
