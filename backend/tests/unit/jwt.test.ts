import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  createTokenPair,
} from '../../src/utils/jwt';
import type { JwtPayload } from '../../src/types';

const mockUser: Omit<JwtPayload, 'iat' | 'exp'> = {
  uid: 'user123',
  email: 'test@example.com',
  name: 'Test User',
  picture: 'https://example.com/photo.jpg',
};

describe('jwt utils', () => {
  describe('signAccessToken / verifyAccessToken', () => {
    it('signs and verifies a valid access token', () => {
      const token = signAccessToken(mockUser);
      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3); // JWT has 3 parts

      const decoded = verifyAccessToken(token);
      expect(decoded.uid).toBe(mockUser.uid);
      expect(decoded.email).toBe(mockUser.email);
      expect(decoded.name).toBe(mockUser.name);
    });

    it('throws on a tampered token', () => {
      const token = signAccessToken(mockUser);
      const tampered = token.slice(0, -5) + 'XXXXX';
      expect(() => verifyAccessToken(tampered)).toThrow();
    });

    it('throws on a completely invalid token string', () => {
      expect(() => verifyAccessToken('not-a-jwt')).toThrow();
    });
  });

  describe('signRefreshToken / verifyRefreshToken', () => {
    it('signs and verifies a valid refresh token', () => {
      const token = signRefreshToken({ uid: mockUser.uid });
      const decoded = verifyRefreshToken(token);
      expect(decoded.uid).toBe(mockUser.uid);
      expect(decoded.type).toBe('refresh');
    });

    it('throws on invalid refresh token', () => {
      expect(() => verifyRefreshToken('invalid')).toThrow();
    });
  });

  describe('createTokenPair', () => {
    it('returns both access and refresh tokens', () => {
      const pair = createTokenPair(mockUser);
      expect(pair.accessToken).toBeDefined();
      expect(pair.refreshToken).toBeDefined();

      // Access token should decode correctly
      const decoded = verifyAccessToken(pair.accessToken);
      expect(decoded.uid).toBe(mockUser.uid);

      // Refresh token should have type=refresh
      const refreshDecoded = verifyRefreshToken(pair.refreshToken);
      expect(refreshDecoded.type).toBe('refresh');
    });

    it('access token and refresh token are different', () => {
      const pair = createTokenPair(mockUser);
      expect(pair.accessToken).not.toBe(pair.refreshToken);
    });
  });
});
