import { firebaseAuth } from '../../config/firebase';
import { userRepository } from '../../repositories/user.repository';
import { createTokenPair, verifyRefreshToken, signAccessToken } from '../../utils/jwt';
import { AppError } from '../../middleware/error.middleware';
import type { LoginDto, RefreshDto } from './auth.schema';
import type { AuthUser, TokenPair } from '../../types';
import logger from '../../utils/logger';
import { analytics } from '../../analytics/analytics.service';
import { userFields } from '../../analytics/user-context';

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export const authService = {
  async login(dto: LoginDto): Promise<LoginResult> {
    // 1. Verify Firebase ID token
    let decodedToken;
    try {
      decodedToken = await firebaseAuth.verifyIdToken(dto.firebaseToken);
    } catch (err) {
      logger.warn('Firebase token verification failed', { error: (err as Error).message });
      throw new AppError('FIREBASE_TOKEN_INVALID', 'Firebase token is invalid or expired.', 401);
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
      signInProvider: decodedToken.firebase?.sign_in_provider ?? 'unknown',
      ...(dto.fcmToken ? { fcmToken: dto.fcmToken } : {}),
    });

    // 3. Issue custom JWT pair
    const tokens = createTokenPair(user);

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

    if (decoded.type !== 'refresh') {
      throw new AppError('INVALID_TOKEN', 'Provided token is not a refresh token.', 401);
    }

    // Verify user still exists
    const user = await userRepository.getById(decoded.uid);
    if (!user) {
      throw new AppError('INVALID_TOKEN', 'User no longer exists.', 401);
    }

    const accessToken = signAccessToken({
      uid: user.uid,
      email: user.email,
      name: user.name,
      picture: user.photoUrl,
    });

    return { accessToken };
  },
};
