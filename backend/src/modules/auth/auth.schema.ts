import { z } from 'zod';

export const loginSchema = z.object({
  firebaseToken: z.string().min(1, 'firebaseToken is required'),
  fcmToken: z.string().optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'refreshToken is required'),
});

export type LoginDto = z.infer<typeof loginSchema>;
export type RefreshDto = z.infer<typeof refreshSchema>;
