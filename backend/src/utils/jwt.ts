import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import type { JwtPayload, TokenPair } from '../types';

export function signAccessToken(payload: Omit<JwtPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRY,
    issuer: 'yiglychecker-api',
    audience: 'yiglychecker-app',
  } as jwt.SignOptions);
}

export function signRefreshToken(payload: Pick<JwtPayload, 'uid'>): string {
  return jwt.sign({ uid: payload.uid, type: 'refresh' }, env.JWT_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRY,
    issuer: 'yiglychecker-api',
    audience: 'yiglychecker-app',
  } as jwt.SignOptions);
}

export function verifyAccessToken(token: string): JwtPayload {
  return jwt.verify(token, env.JWT_SECRET, {
    issuer: 'yiglychecker-api',
    audience: 'yiglychecker-app',
  }) as JwtPayload;
}

export function verifyRefreshToken(token: string): { uid: string; type: string } {
  return jwt.verify(token, env.JWT_SECRET, {
    issuer: 'yiglychecker-api',
    audience: 'yiglychecker-app',
  }) as { uid: string; type: string };
}

export function createTokenPair(payload: Omit<JwtPayload, 'iat' | 'exp'>): TokenPair {
  return {
    accessToken: signAccessToken(payload),
    refreshToken: signRefreshToken({ uid: payload.uid }),
  };
}
