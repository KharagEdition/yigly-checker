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
  async login(dto: LoginDto): Promise<LoginResult> {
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

    // 2. Upsert user in Firestore
    const saved = await userRepository.upsert({
      uid: user.uid,
      email: user.email,
      name: user.name,
      photoUrl: user.picture,
      emailVerified: decodedToken.email_verified === true,
      signInProvider: provider,
      ...(dto.fcmToken ? { fcmToken: dto.fcmToken } : {}),
    });

    // 3. Issue custom JWT pair, bound to the user's current token generation
    const tokens = createTokenPair(user, saved?.tokenGen ?? '');

    logger.info('User logged in', { uid: user.uid });

    // A brand-new account has createdAt === lastSeenAt (both set in the same write).
    const isNew = Boolean(saved?.createdAt && saved.lastSeenAt && saved.createdAt.isEqual?.(saved.lastSeenAt));
    void userFields(user.uid).then((fields) =>
      analytics.track({
        ...fields,
        event: isNew ? 'user_signed_up' : 'user_logged_in',
        props: { provider: decodedToken.firebase?.sign_in_provider ?? null },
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
