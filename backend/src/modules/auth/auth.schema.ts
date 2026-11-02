import { z } from 'zod';

export const loginSchema = z.object({
  firebaseToken: z.string().min(1, 'firebaseToken is required'),
  fcmToken: z.string().optional(),
  /** Display name typed at email sign-up; used when the Firebase token has no name yet. */
  name: z.string().trim().min(1).max(80).optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'refreshToken is required'),
});

export type LoginDto = z.infer<typeof loginSchema>;
export type RefreshDto = z.infer<typeof refreshSchema>;
