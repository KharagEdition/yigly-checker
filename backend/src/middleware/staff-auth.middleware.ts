/**
 * Staff sign-in for the analytics dashboard (`/v1/admin/analytics/*`, plan §7, §10 step 11).
 *
 * The dashboard sends the Firebase ID token of a Google sign-in. We accept it only when:
 *   1. Firebase verifies it (signature, project, not expired) and it is not revoked and the
 *      account is not disabled (checkRevoked = true);
 *   2. it comes from a Google sign-in (staff accounts are Google accounts, with Google's 2-step
 *      verification) and the email is verified;
 *   3. the account is not suspended (blocklist; checked fail-closed, unlike user sign-in);
 *   4. the account's role in Firestore (`users/{uid}.role`, read fresh on every request, so a
 *      removed role stops working at once) is analyst, admin or owner.
 *
 * Failures: no / bad / expired / revoked token → 401 INVALID_TOKEN; any other account → 403 NOT_STAFF;
 * a staff role below the route's (requireStaffRole) → 403 ROLE_REQUIRED (contract.ts AnalyticsErrorCode).
 * The shared X-Admin-Key is never accepted here, so the secret never has to reach a browser.
 */
import type { NextFunction, Request, Response } from 'express';
import { AppError } from './error.middleware';
import { isAnalyticsStaff, type AnalyticsStaffRole } from '../domain/access';
import logger from '../utils/logger';

export interface StaffUser {
  uid: string;
  email: string | null;
  role: AnalyticsStaffRole;
}

/** What the middleware needs from Firebase and Firestore: injectable so tests never call Firebase. */
export interface StaffAuthDeps {
  verifyIdToken(token: string): Promise<{
    uid: string;
    email?: string;
    email_verified?: boolean;
    firebase?: { sign_in_provider?: string };
  }>;
  getRole(uid: string): Promise<unknown>;
  isBlocked(uid: string): Promise<boolean>;
}

/** Firebase and Firestore are loaded on first use, so importing this file in tests needs no credentials. */
const firebaseDeps: StaffAuthDeps = {
  async verifyIdToken(token) {
    const { firebaseAuth } = await import('../config/firebase');
    return firebaseAuth.verifyIdToken(token, true);
  },
  async getRole(uid) {
    const { userRepository } = await import('../repositories/user.repository');
    return (await userRepository.getById(uid))?.role;
  },
  async isBlocked(uid) {
    const { blocklistRepository } = await import('../repositories/blocklist.repository');
    return blocklistRepository.isBlocked(uid);
  },
};

export const STAFF_SIGN_IN_PROVIDER = 'google.com';
/** Firebase ID tokens are JWTs of about 1 KB; anything far larger is not one. */
const MAX_TOKEN_LENGTH = 4096;

function invalidToken(message = 'Sign in again: the token is missing, expired or invalid.'): AppError {
  return new AppError('INVALID_TOKEN', message, 401);
}

function forbidden(message: string, code: 'NOT_STAFF' | 'ROLE_REQUIRED' = 'NOT_STAFF'): AppError {
  return new AppError(code, message, 403);
}

export function createStaffAuth(deps: StaffAuthDeps = firebaseDeps) {
  return async function staffAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const header = req.headers.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return next(invalidToken());
    const token = header.slice(7).trim();
    if (!token || token.length > MAX_TOKEN_LENGTH) return next(invalidToken());

    let decoded: Awaited<ReturnType<StaffAuthDeps['verifyIdToken']>>;
    try {
      decoded = await deps.verifyIdToken(token);
    } catch (err) {
      // Expired, revoked, disabled account, wrong project, bad signature: all the same to the caller.
      logger.info('Analytics staff token refused', { code: (err as { code?: string }).code ?? 'unknown' });
      return next(invalidToken());
    }

    if (decoded.firebase?.sign_in_provider !== STAFF_SIGN_IN_PROVIDER || decoded.email_verified !== true) {
      return next(forbidden('Staff sign in with their Google account.'));
    }

    let role: unknown;
    try {
      // A suspended account (POST /admin/users/:uid/block) loses dashboard and text access at once.
      if (await deps.isBlocked(decoded.uid)) {
        logger.warn('Analytics access refused: account suspended', { uid: decoded.uid });
        return next(forbidden('This account has been suspended.'));
      }
      role = await deps.getRole(decoded.uid);
    } catch (err) {
      return next(err); // fail closed: no access when Firestore cannot be read
    }
    if (!isAnalyticsStaff(role)) {
      logger.warn('Analytics access refused: not staff', { uid: decoded.uid });
      return next(forbidden('This account has no analytics access.'));
    }

    req.staff = { uid: decoded.uid, email: decoded.email ?? null, role };
    next();
  };
}

/** Allows the route only for these staff roles (after staffAuth). */
export function requireStaffRole(roles: readonly AnalyticsStaffRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.staff || !roles.includes(req.staff.role)) {
      return next(forbidden(`Needs role ${roles.join(' or ')}.`, 'ROLE_REQUIRED'));
    }
    next();
  };
}

export const staffAuth = createStaffAuth();
