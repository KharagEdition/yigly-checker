import { z } from 'zod';
import {
  AGE_GROUPS,
  GENDERS,
  INTERFACE_LANGUAGES,
  OCCUPATIONS,
  REWRITE_STYLES,
  TIBETAN_LEVELS,
  WRITES_FOR,
} from '../../domain/profile';

/**
 * Profile update. Every field is optional so sign-up can send just `ageGroup`
 * and the profile screen can send one field at a time. Unknown fields are rejected.
 */
export const updateProfileSchema = z
  .object({
    ageGroup: z.enum(AGE_GROUPS).optional(),
    gender: z.enum(GENDERS).optional(),
    country: z
      .string()
      .length(2)
      .regex(/^[A-Za-z]{2}$/, 'ISO-3166 alpha-2 code, e.g. "IN"')
      .transform((v) => v.toUpperCase())
      .optional(),
    region: z.string().trim().max(80).optional(),
    occupation: z.enum(OCCUPATIONS).optional(),
    tibetanLevel: z.enum(TIBETAN_LEVELS).optional(),
    writesFor: z.array(z.enum(WRITES_FOR)).max(WRITES_FOR.length).optional(),
    heardFrom: z.string().trim().max(80).optional(),
    interests: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
    preferences: z
      .object({
        interfaceLanguage: z.enum(INTERFACE_LANGUAGES).optional(),
        rewriteStyle: z.enum(REWRITE_STYLES).optional(),
        translateTo: z.string().trim().toLowerCase().min(2).max(40).optional(),
        autoCheck: z.boolean().optional(),
        voiceSample: z.string().max(1500).optional(),
      })
      .strict()
      .optional(),
    consent: z
      .object({
        analytics: z.boolean().optional(),
        marketing: z.boolean().optional(),
        research: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update.' });

export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
