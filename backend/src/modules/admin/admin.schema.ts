import { z } from 'zod';
import { USER_ROLES } from '../../domain/access';

/** A limit is a positive whole number, or null for "unlimited". */
const limitValue = z.number().int().positive().nullable();

export const limitSetSchema = z
  .object({
    tokensPerDay: limitValue.optional(),
    maxRequestTokens: limitValue.optional(),
    wordsPerPeriod: limitValue.optional(),
    maxChars: limitValue.optional(),
  })
  .strict();

const groupId = z
  .string()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'lowercase letters, numbers and dashes only');

export const createGroupSchema = z.object({
  id: groupId,
  name: z.string().min(1).max(80),
  description: z.string().max(300).optional(),
  limits: limitSetSchema.optional(),
  tier: z.enum(['free', 'starter', 'premium', 'paid']).optional(),
});

export const updateGroupSchema = z
  .object({
    name: z.string().min(1).max(80).optional(),
    description: z.string().max(300).optional(),
    limits: limitSetSchema.optional(),
    tier: z.enum(['free', 'starter', 'premium', 'paid']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update.' });

export const addMembersSchema = z
  .object({
    uids: z.array(z.string().min(1)).max(100).optional(),
    emails: z.array(z.string().email()).max(100).optional(),
  })
  .refine((v) => (v.uids?.length ?? 0) + (v.emails?.length ?? 0) > 0, {
    message: 'Provide at least one uid or email.',
  });

export const updateUserAccessSchema = z
  .object({
    role: z.enum(USER_ROLES).optional(),
    /** null removes the user from their group */
    groupId: groupId.nullable().optional(),
    reason: z.string().max(300).optional(),
  })
  .refine((v) => v.role !== undefined || v.groupId !== undefined, { message: 'Provide role or groupId.' });

export const setLimitOverrideSchema = z.object({
  limits: limitSetSchema.refine((v) => Object.keys(v).length > 0, { message: 'Set at least one limit.' }),
  reason: z.string().min(3).max(300),
  /** ISO date-time; after this the override is ignored. */
  expiresAt: z.string().datetime().optional(),
});
