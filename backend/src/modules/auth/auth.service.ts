import { firebaseAuth } from '../../config/firebase';
import { userRepository } from '../../repositories/user.repository';
import { createTokenPair, verifyRefreshToken, signAccessToken } from '../../utils/jwt';
import { AppError } from '../../middleware/error.middleware';
import type { LoginDto, RefreshDto } from './auth.schema';
import type { AuthUser, TokenPair } from '../../types';
import logger from '../../utils/logger';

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
      name: decodedToken.name ?? '',
      picture: decodedToken.picture ?? '',
    };

    // 2. Upsert user in Firestore
    await userRepository.upsert({
      uid: user.uid,
      email: user.email,
      name: user.name,
      photoUrl: user.picture,
      ...(dto.fcmToken ? { fcmToken: dto.fcmToken } : {}),
    });

    // 3. Issue custom JWT pair
    const tokens = createTokenPair(user);

    logger.info('User logged in', { uid: user.uid });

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
