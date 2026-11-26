/**
 * User profile — the fields used for analysis and personalisation. Kept apart from the
 * identity record (`users`) so it can be exported or erased on its own, and so analytics
 * never needs the email.
 *
 * At sign-up only `ageGroup` is asked. Everything else is optional and edited later.
 */

export const AGE_GROUPS = ['under_18', '18_24', '25_34', '35_44', '45_54', '55_plus', 'undisclosed'] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

export const GENDERS = ['female', 'male', 'non_binary', 'undisclosed'] as const;
export type Gender = (typeof GENDERS)[number];

export const OCCUPATIONS = ['student', 'teacher', 'monastic', 'writer', 'translator', 'office', 'other'] as const;
export type Occupation = (typeof OCCUPATIONS)[number];

export const TIBETAN_LEVELS = ['native', 'fluent', 'learning', 'beginner'] as const;
export type TibetanLevel = (typeof TIBETAN_LEVELS)[number];

export const WRITES_FOR = ['school', 'work', 'social', 'religious', 'publishing', 'personal'] as const;
export type WritesFor = (typeof WRITES_FOR)[number];

export const INTERFACE_LANGUAGES = ['en', 'bo'] as const;
export const REWRITE_STYLES = ['simple', 'formal', 'standard', 'friendly', 'shorter', 'longer', 'academic', 'funny'] as const;

/** Writing preferences, shared by the web, Android and iOS apps. */
export interface ProfilePreferences {
  interfaceLanguage?: (typeof INTERFACE_LANGUAGES)[number];
  /** Style Rewrite starts on. */
  rewriteStyle?: (typeof REWRITE_STYLES)[number];
  /** Translate's default target, as a lower-case English language name ("tibetan"). */
  translateTo?: string;
  /** Check while typing. */
  autoCheck?: boolean;
  /** The Humanizer's "My voice" sample (Premium). */
  voiceSample?: string;
}

export interface ProfileConsent {
  analytics: boolean;
  marketing: boolean;
  research: boolean;
  consentedAt: string;
}

export interface ProfileDoc {
  userId: string;
  ageGroup?: AgeGroup;
  gender?: Gender;
  /** ISO-3166 alpha-2, upper case. */
  country?: string;
  region?: string;
  occupation?: Occupation;
  tibetanLevel?: TibetanLevel;
  writesFor?: WritesFor[];
  heardFrom?: string;
  interests?: string[];
  preferences?: ProfilePreferences;
  consent: ProfileConsent;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
}

export const PROFILE_SCHEMA_VERSION = 1;

/** Consent defaults for a new profile: analytics is off for under-18s, research/marketing always opt-in. */
export function defaultConsent(ageGroup: AgeGroup | undefined, now: string): ProfileConsent {
  return {
    analytics: ageGroup !== 'under_18',
    marketing: false,
    research: false,
    consentedAt: now,
  };
}

/**
 * Whether we may keep data that can point back to this person beyond the bare minimum:
 * the user id and linkable ids on analytics events, and the text in feedback.
 *
 * Needs a profile that says the user is not under 18 and has analytics consent on.
 * No profile yet means the age is not known, so the answer is no until onboarding is done.
 */
export function allowsPersonalData(profile: Pick<ProfileDoc, 'ageGroup' | 'consent'> | null | undefined): boolean {
  if (!profile) return false;
  if (profile.ageGroup === 'under_18') return false;
  return profile.consent?.analytics !== false;
}
