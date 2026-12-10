/**
 * Referral rules (plan item B3, docs/billing/REFERRAL.md): invite a friend; when the friend signs
 * up and verifies, both get Premium days. Pure module: no database, no clock of its own.
 */
import { randomInt } from 'crypto';

/** No 0/O/1/I, so a code read aloud or typed is not mistaken. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 8;
const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

export interface ReferralLimits {
  /** Premium days each person gets. */
  days: number;
  /** A claim is accepted only from an account at most this many days old. */
  maxAccountAgeDays: number;
  /** Rewarded invites per inviter, ever. */
  maxRewards: number;
  /** Rewarded invites per inviter in any 24 hours. */
  maxRewardsPerDay: number;
}

export const DEFAULT_REFERRAL_LIMITS: ReferralLimits = { days: 7, maxAccountAgeDays: 14, maxRewards: 10, maxRewardsPerDay: 3 };

export function newReferralCode(random: (max: number) => number = randomInt): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[random(CODE_ALPHABET.length)];
  return code;
}

/** Upper-cases and drops spaces and dashes, so "abcd-2345" is read as typed; null when it cannot be a code. */
export function normalizeCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/** Why a claim is refused. Each has a plain sentence for the user in the router. */
export type ClaimRefusal =
  | 'CODE_NOT_FOUND'
  | 'OWN_CODE'
  | 'ACCOUNT_TOO_OLD'
  | 'NOT_VERIFIED'
  | 'ALREADY_CLAIMED'
  | 'DEVICE_USED'
  | 'INVITER_LIMIT'
  | 'BLOCKED';

export interface ClaimFacts {
  claimantUid: string;
  /** Owner of the code; null when the code does not exist (or its owner deleted the account). */
  inviterUid: string | null;
  claimantCreatedAt: Date | null;
  claimantVerified: boolean;
  /** This account, or another account of the same person (email), already used an invite. */
  claimantAlreadyClaimed: boolean;
  deviceAlreadyUsed: boolean;
  /** Rewarded invites of the inviter as a person (every account with the same email). */
  inviterRewarded: number;
  /** Times of the inviter's rewarded invites (ISO), any age; only the last 24 h count. */
  inviterRecent: string[];
  eitherBlocked: boolean;
}

/** The first rule a claim breaks, or null when it earns the reward. Order: what the claimant can fix last. */
export function refuseClaim(f: ClaimFacts, limits: ReferralLimits, now: Date): ClaimRefusal | null {
  if (!f.inviterUid) return 'CODE_NOT_FOUND';
  if (f.inviterUid === f.claimantUid) return 'OWN_CODE';
  if (f.eitherBlocked) return 'BLOCKED';
  if (f.claimantAlreadyClaimed) return 'ALREADY_CLAIMED';
  if (!f.claimantCreatedAt || now.getTime() - f.claimantCreatedAt.getTime() > limits.maxAccountAgeDays * 86_400_000) return 'ACCOUNT_TOO_OLD';
  if (f.deviceAlreadyUsed) return 'DEVICE_USED';
  if (f.inviterRewarded >= limits.maxRewards) return 'INVITER_LIMIT';
  if (recentCount(f.inviterRecent, now) >= limits.maxRewardsPerDay) return 'INVITER_LIMIT';
  if (!f.claimantVerified) return 'NOT_VERIFIED';
  return null;
}

/**
 * Rewarded invites in the 24 hours before `now`. A time slightly in the future (another server's
 * clock) still counts, so clock skew cannot open extra places.
 */
export function recentCount(times: string[], now: Date): number {
  const from = now.getTime() - 86_400_000;
  return times.filter((t) => {
    const ms = Date.parse(t);
    return Number.isFinite(ms) && ms > from;
  }).length;
}

/**
 * The person behind an account, for caps that must survive deleting the account and signing up
 * again: the email, lower-cased, without a "+tag", and for Gmail without dots
 * (a.b+x@googlemail.com and ab@gmail.com are one person). Null when there is no usable email.
 */
export function personKeyOf(email: unknown): string | null {
  if (typeof email !== 'string') return null;
  const at = email.trim().toLowerCase().lastIndexOf('@');
  if (at <= 0) return null;
  const e = email.trim().toLowerCase();
  let local = e.slice(0, at).split('+')[0];
  let domain = e.slice(at + 1);
  if (!local || !domain) return null;
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${domain}`;
}

/** The new end of a user's referral Premium: days added after any referral days still running. */
export function extendReferralUntil(current: string | null | undefined, days: number, now: Date): string {
  const cur = current ? Date.parse(current) : NaN;
  const start = Number.isFinite(cur) && cur > now.getTime() ? cur : now.getTime();
  return new Date(start + days * 86_400_000).toISOString();
}
