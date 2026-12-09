import { firebaseAuth } from '../../config/firebase';
import { userRepository } from '../../repositories/user.repository';
import { createTokenPair, verifyRefreshToken, signAccessToken } from '../../utils/jwt';
import { blocklistRepository } from '../../repositories/blocklist.repository';
import { AppError } from '../../middleware/error.middleware';
import type { LoginDto, RefreshDto } from './auth.schema';
import type { AuthUser, TokenPair } from '../../types';
import logger from '../../utils/logger';
import { analytics } from '../../analytics/analytics.service';
import { userFields } from '../../analytics/user-context';
import { requireVerifiedEmail } from './auth.config';
import { randomUUID } from 'crypto';
import { safety } from '../../safety/safety.service';
import type { RequestContext } from '../../safety/request-context';
import { PLATFORMS, type Platform } from '../../analytics/event-names';

/** Where a login came from (request IP, geo, User-Agent); absent in scripts and old tests. */
export interface LoginSource {
  context: RequestContext;
  requestId: string | null;
}

const APP_VERSION = /^[A-Za-z0-9_.+-]{1,30}$/;

/** The client's platform and version: the X-Client-* headers, else the login body. */
function clientOf(dto: LoginDto, ctx: RequestContext | undefined): { platform: Platform | null; appVersion: string | null } {
  const bodyPlatform = dto.platform && dto.platform !== 'server' && (PLATFORMS as readonly string[]).includes(dto.platform)
    ? (dto.platform as Platform)
    : null;
  const bodyVersion = dto.appVersion && APP_VERSION.test(dto.appVersion) ? dto.appVersion : null;
  return { platform: ctx?.platform ?? bodyPlatform, appVersion: ctx?.app_version ?? bodyVersion };
}

/**
 * Fails open like blocklistMiddleware: a passing Firestore error must not sign users out (Android
 * clears its tokens on any failed refresh). A blocked user then keeps access until the next check.
 */
async function isBlocked(uid: string): Promise<boolean> {
  try {
    return await blocklistRepository.isBlocked(uid);
  } catch (err) {
    logger.error('Failed to check blocklist', { uid, err });
    return false;
  }
}

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export const authService = {
  async login(dto: LoginDto, source?: LoginSource): Promise<LoginResult> {
    // 1. Verify Firebase ID token. checkRevoked also refuses tokens of disabled Firebase users and
    //    tokens issued before a revokeRefreshTokens() call (one extra Firebase lookup per login).
    let decodedToken;
    try {
      decodedToken = await firebaseAuth.verifyIdToken(dto.firebaseToken, true);
    } catch (err) {
      logger.warn('Firebase token verification failed', { code: (err as { code?: string }).code });
      throw new AppError('FIREBASE_TOKEN_INVALID', 'Firebase token is invalid or expired.', 401);
    }

    const provider = decodedToken.firebase?.sign_in_provider ?? 'unknown';
    // No client signs in anonymously; an anonymous Firebase account must not get the Free plan.
    if (provider === 'anonymous') {
      throw new AppError('SIGN_IN_PROVIDER_NOT_ALLOWED', 'Please sign in with Google or email.', 403);
    }
    if (provider === 'password' && decodedToken.email_verified !== true && requireVerifiedEmail()) {
      throw new AppError('EMAIL_NOT_VERIFIED', 'Please verify your email address, then sign in again.', 403);
    }

    // A blocked user must not get a new token pair by signing in again.
    if (await isBlocked(decodedToken.uid)) {
      throw new AppError('ACCOUNT_SUSPENDED', 'Your account has been suspended.', 403);
    }

    const user: AuthUser = {
      uid: decodedToken.uid,
      email: decodedToken.email ?? '',
      name: decodedToken.name ?? dto.name ?? '',
      picture: decodedToken.picture ?? '',
    };

    // 2. Upsert user in Firestore. Sign-up context (platform, app version, IP country) is written
    //    only when the account is created, never overwritten by later logins.
    const ctx = source?.context;
    const client = clientOf(dto, ctx);
    const { user: saved, created: isNew } = await userRepository.upsert(
      {
        uid: user.uid,
        email: user.email,
        name: user.name,
        photoUrl: user.picture,
        emailVerified: decodedToken.email_verified === true,
        signInProvider: provider,
        ...(dto.fcmToken ? { fcmToken: dto.fcmToken } : {}),
      },
      {
        ...(client.platform ? { signupPlatform: client.platform } : {}),
        ...(client.appVersion ? { signupAppVersion: client.appVersion } : {}),
        ...(ctx?.ip_country ? { signupIpCountry: ctx.ip_country } : {}),
      },
    );

    // 3. Issue custom JWT pair, bound to the user's current token generation
    const tokens = createTokenPair(user, saved?.tokenGen ?? '');

    logger.info('User logged in', { uid: user.uid });

    // isNew comes from the create itself, not from comparing timestamps: a login in the same
    // millisecond as the sign-up also has lastSeenAt === createdAt, and was counted as a sign-up.
    if (ctx) {
      safety.record('signins', {
        signin_id: randomUUID(),
        ts: new Date().toISOString(),
        uid: user.uid,
        kind: isNew ? 'signup' : 'login',
        provider,
        request_id: source?.requestId ?? null,
        ip: ctx.ip,
        ip_hash: ctx.ip_hash,
        ip_country: ctx.ip_country,
        ip_region: ctx.ip_region,
        ip_city: ctx.ip_city,
        asn: ctx.asn,
        asn_org: ctx.asn_org,
        is_datacenter: ctx.is_datacenter,
        user_agent: ctx.user_agent,
        platform: client.platform,
        app_version: client.appVersion,
        client_tz: ctx.client_tz,
      });
    }
    void userFields(user.uid).then((fields) =>
      analytics.track({
        ...fields,
        ...(ctx
          ? {
              ip_country: ctx.ip_country,
              ip_region: ctx.ip_region,
              ip_city: ctx.ip_city,
              client_tz: ctx.client_tz,
              server_region: ctx.server_region,
              user_agent_family: ctx.user_agent_family,
            }
          : {}),
        event: isNew ? 'user_signed_up' : 'user_logged_in',
        props: { provider, client_platform: client.platform, client_version: client.appVersion },
      }),
    );

    return { ...tokens, user };
  },

  async refresh(dto: RefreshDto): Promise<Pick<TokenPair, 'accessToken'>> {
    let decoded;
    try {
      decoded = verifyRefreshToken(dto.refreshToken);
    } catch {
      throw new AppError('INVALID_TOKEN', 'Refresh token is expired or invalid.', 401);
    }

    // Verify user still exists
    const user = await userRepository.getById(decoded.uid);
    if (!user) {
      throw new AppError('INVALID_TOKEN', 'User no longer exists.', 401);
    }

    // Signed out since this token was issued (logout changes tokenGen)
    if ((decoded.gen ?? '') !== (user.tokenGen ?? '')) {
      throw new AppError('INVALID_TOKEN', 'Refresh token has been revoked.', 401);
    }

    if (await isBlocked(decoded.uid)) {
      throw new AppError('ACCOUNT_SUSPENDED', 'Your account has been suspended.', 403);
    }

    const accessToken = signAccessToken({
      uid: user.uid,
      email: user.email,
      name: user.name,
      picture: user.photoUrl,
    });

    return { accessToken };
  },

  async logout(uid: string): Promise<void> {
    await userRepository.revokeTokens(uid);
    logger.info('User logged out', { uid });
  },
};
