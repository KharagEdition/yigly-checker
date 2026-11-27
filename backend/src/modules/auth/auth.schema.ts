import { z } from 'zod';

export const loginSchema = z.object({
  firebaseToken: z.string().min(1, 'firebaseToken is required'),
  /** Saved for future push messages; nothing sends pushes yet. FCM registration tokens are ~160 chars. */
  fcmToken: z.string().max(512, 'fcmToken is too long').regex(/^[A-Za-z0-9:_-]+$/, 'fcmToken is invalid').optional(),
  /** Display name typed at email sign-up; used when the Firebase token has no name yet. */
  name: z.string().trim().min(1).max(80).optional(),
  /** Where the user signs in from; kept on the user record at sign-up (invalid values are ignored). */
  platform: z.string().max(20).optional(),
  appVersion: z.string().max(30).optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'refreshToken is required'),
});

export type LoginDto = z.infer<typeof loginSchema>;
export type RefreshDto = z.infer<typeof refreshSchema>;
