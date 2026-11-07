import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import type { JwtPayload, TokenPair } from '../types';

const SIGN_OPTIONS = { issuer: 'yiglychecker-api', audience: 'yiglychecker-app' } as const;

/** Claims of a refresh token. `type` is the old name of `typ`; tokens issued before `typ` carry only `type`. */
export interface RefreshPayload {
  uid: string;
  type: 'refresh';
  typ?: 'refresh';
  /** The user's token generation when the token was issued. Absent on old tokens = ''. */
  gen?: string;
}

export function signAccessToken(payload: Omit<JwtPayload, 'iat' | 'exp'>): string {
  const { uid, email, name, picture } = payload;
  return jwt.sign({ uid, email, name, picture, typ: 'access' }, env.JWT_SECRET, {
    ...SIGN_OPTIONS,
    expiresIn: env.JWT_ACCESS_EXPIRY,
  } as jwt.SignOptions);
}

export function signRefreshToken(payload: Pick<JwtPayload, 'uid'>, gen = ''): string {
  return jwt.sign({ uid: payload.uid, type: 'refresh', typ: 'refresh', gen }, env.JWT_SECRET, {
    ...SIGN_OPTIONS,
    expiresIn: env.JWT_REFRESH_EXPIRY,
  } as jwt.SignOptions);
}

/**
 * Verifies an access token. Refresh tokens are signed with the same key, so their type is checked
 * here: a refresh token must never work as a 30-day bearer token.
 * Access tokens issued before `typ` existed carry neither `typ` nor `type`; they expire within
 * JWT_ACCESS_EXPIRY of this change.
 */
export function verifyAccessToken(token: string): JwtPayload {
  const payload = jwt.verify(token, env.JWT_SECRET, SIGN_OPTIONS) as JwtPayload & { typ?: unknown; type?: unknown };
  const isAccess = payload.typ === 'access' || (payload.typ === undefined && payload.type === undefined);
  if (!isAccess) throw new jwt.JsonWebTokenError('not an access token');
  return payload;
}

export function verifyRefreshToken(token: string): RefreshPayload {
  const payload = jwt.verify(token, env.JWT_SECRET, SIGN_OPTIONS) as Partial<RefreshPayload> & { typ?: unknown };
  const isRefresh = payload.type === 'refresh' && (payload.typ === undefined || payload.typ === 'refresh');
  if (!isRefresh || typeof payload.uid !== 'string') throw new jwt.JsonWebTokenError('not a refresh token');
  return payload as RefreshPayload;
}

/** `gen` is the user's current token generation (see FirestoreUser.tokenGen). */
export function createTokenPair(payload: Omit<JwtPayload, 'iat' | 'exp'>, gen = ''): TokenPair {
  return {
    accessToken: signAccessToken(payload),
    refreshToken: signRefreshToken({ uid: payload.uid }, gen),
  };
}
