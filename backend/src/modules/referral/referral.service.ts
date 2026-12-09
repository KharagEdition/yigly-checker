/**
 * Referral (plan item B3, docs/billing/REFERRAL.md): each account has an invite code; a new,
 * verified account that claims a friend's code gives both accounts Premium days.
 *
 * Every rule is checked here, in one Firestore transaction with the writes, so two claims at the
 * same time cannot both pass a cap. The app is never trusted: it only sends the code and a device id.
 *
 * Firestore:
 *   referral_codes/{code}          { uid | null, createdAt }               who owns a code
 *   referral_stats/{uid}           { code, rewarded, daysEarned, recent: ISO[] (last 24 h), createdAt, updatedAt }
 *   referral_claims/{claimantUid}  { inviterUid | null, deviceHash, days, createdAt }   one per account, ever
 *   referral_devices/{deviceHash}  { claimantUid | null, createdAt }      one claim per phone, ever
 *   referral_people/{personHash}   { claimed, rewarded, recent: ISO[] }   the same caps per person
 *                                  (keyed hash of the normalised email): deleting an account and signing
 *                                  up again with the same email starts nothing afresh. Never deleted; no uid.
 *   users/{uid}.premiumGrants.referral  { source: "referral", until, updatedAt }
 *
 * `deviceHash` is the server's keyed hash (safetyHash 'device') of the id the phone sends, which is
 * itself a one-way hash of the phone's Android ID: the raw id never reaches the server.
 */
import { firestoreDb } from '../../config/firebase';
import { AppError } from '../../middleware/error.middleware';
import { activeGrantUntil, withGrant, type PremiumGrants } from '../../domain/premium-grants';
import {
  extendReferralUntil,
  newReferralCode,
  personKeyOf,
  recentCount,
  refuseClaim,
  type ClaimRefusal,
  type ReferralLimits,
} from '../../domain/referral';
import {
  REFERRAL_CLAIMS_COLLECTION,
  REFERRAL_CODES_COLLECTION,
  REFERRAL_DEVICES_COLLECTION,
  REFERRAL_PEOPLE_COLLECTION,
  REFERRAL_STATS_COLLECTION,
} from '../../repositories/referral.repository';

const USERS_COLLECTION = 'users';
export const REFERRAL_GRANT_KEY = 'referral';

export interface ReferralDeps {
  limits: ReferralLimits;
  packageName: string;
  /** Keyed hash of the device id the phone sends. */
  hashDevice: (device: string) => string;
  /** Keyed hash of a person key (normalised email, or "uid:<uid>" when there is none). */
  hashPerson: (key: string) => string;
  isBlocked: (uid: string) => Promise<boolean>;
  /** True when the account's email is verified (Google sign-in counts). Gets the user doc it read. */
  isVerified: (uid: string, user: Record<string, unknown>) => Promise<boolean>;
  /** Called after a user's grants change, so the new plan applies at once. */
  onUserChanged: (uid: string) => void;
  now?: () => Date;
  newCode?: () => string;
}

export interface StatsDoc {
  code: string;
  rewarded: number;
  daysEarned: number;
  recent: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PersonDoc {
  claimed: boolean;
  rewarded: number;
  recent: string[];
}

export interface ClaimDoc {
  inviterUid: string | null;
  deviceHash: string;
  days: number;
  createdAt: string;
}

export interface ReferralSummary {
  code: string;
  /** Google Play link with the code in Play's install referrer. */
  link: string;
  /** Days each person gets per invite. */
  days: number;
  rewarded: number;
  daysEarned: number;
  maxRewards: number;
  /** True when this account can earn no more invites. */
  limitReached: boolean;
  /** True when this account already used someone's invite. */
  claimed: boolean;
  /** True when this account may still use an invite code (new enough and none used). */
  canClaim: boolean;
}

export interface ClaimResult {
  days: number;
  premiumUntil: string | null;
}

/** Plain sentences for each refusal; the app shows its own translation of the code. */
const REFUSALS: Record<ClaimRefusal, { status: number; message: string }> = {
  CODE_NOT_FOUND: { status: 404, message: 'This invite code was not found. Check it and try again.' },
  OWN_CODE: { status: 409, message: 'This is your own invite code. Send it to a friend instead.' },
  BLOCKED: { status: 403, message: 'This invite cannot be used.' },
  ALREADY_CLAIMED: { status: 409, message: 'You have already used an invite.' },
  ACCOUNT_TOO_OLD: { status: 409, message: 'Invites are for new accounts only.' },
  DEVICE_USED: { status: 409, message: 'An invite was already used on this phone.' },
  INVITER_LIMIT: { status: 409, message: 'Your friend has reached the invite limit for now.' },
  NOT_VERIFIED: { status: 403, message: 'Verify your email address first, then use the invite again.' },
};

function refusal(r: ClaimRefusal): AppError {
  return new AppError(`REFERRAL_${r}`, REFUSALS[r].message, REFUSALS[r].status);
}

/** Firestore Timestamp, Date or ISO string → Date; null when unreadable. */
export function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v : null;
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return Number.isFinite(t) ? new Date(t) : null;
  }
  const maybe = v as { toDate?: () => Date };
  return typeof maybe.toDate === 'function' ? maybe.toDate() : null;
}

/** Google Play link that hands the code to the app through Play's install referrer. */
export function inviteLink(packageName: string, code: string): string {
  return `https://play.google.com/store/apps/details?id=${encodeURIComponent(packageName)}&referrer=${encodeURIComponent(`ref=${code}`)}`;
}

const MAX_CODE_TRIES = 5;

export function createReferralService(deps: ReferralDeps) {
  const now = deps.now ?? (() => new Date());
  const makeCode = deps.newCode ?? (() => newReferralCode());
  const { limits } = deps;

  function summary(stats: StatsDoc, claimed: boolean, createdAt: Date | null, at: Date): ReferralSummary {
    const young = !!createdAt && at.getTime() - createdAt.getTime() <= limits.maxAccountAgeDays * 86_400_000;
    return {
      code: stats.code,
      link: inviteLink(deps.packageName, stats.code),
      days: limits.days,
      rewarded: stats.rewarded,
      daysEarned: stats.daysEarned,
      maxRewards: limits.maxRewards,
      limitReached: stats.rewarded >= limits.maxRewards,
      claimed,
      canClaim: !claimed && young,
    };
  }

  return {
    /** GET /v1/referral: this account's code (made on the first call), link and counts. */
    async get(uid: string): Promise<ReferralSummary> {
      const statsRef = firestoreDb.collection(REFERRAL_STATS_COLLECTION).doc(uid);
      const claimRef = firestoreDb.collection(REFERRAL_CLAIMS_COLLECTION).doc(uid);
      const userRef = firestoreDb.collection(USERS_COLLECTION).doc(uid);
      const [statsSnap, claimSnap, userSnap] = await Promise.all([statsRef.get(), claimRef.get(), userRef.get()]);
      if (!userSnap.exists) throw new AppError('USER_NOT_FOUND', 'Account not found.', 404);
      const createdAt = toDate(userSnap.data()?.createdAt);
      if (statsSnap.exists) return summary(statsSnap.data() as StatsDoc, claimSnap.exists, createdAt, now());

      // First visit: make a code no one has. A clash is very rare (32^8 codes); try a few.
      for (let i = 0; i < MAX_CODE_TRIES; i++) {
        const code = makeCode();
        const codeRef = firestoreDb.collection(REFERRAL_CODES_COLLECTION).doc(code);
        const made = await firestoreDb.runTransaction(async (tx) => {
          const [s, c, u] = await Promise.all([tx.get(statsRef), tx.get(codeRef), tx.get(userRef)]);
          // Deleted while this call ran: make nothing that would name the deleted uid.
          if (!u.exists) throw new AppError('USER_NOT_FOUND', 'Account not found.', 404);
          if (s.exists) return s.data() as StatsDoc; // made by a call at the same time
          if (c.exists) return null;
          const at = now().toISOString();
          const stats: StatsDoc = { code, rewarded: 0, daysEarned: 0, recent: [], createdAt: at, updatedAt: at };
          tx.set(codeRef, { uid, createdAt: at });
          tx.set(statsRef, stats as unknown as FirebaseFirestore.DocumentData);
          return stats;
        });
        if (made) return summary(made, claimSnap.exists, createdAt, now());
      }
      throw new AppError('REFERRAL_UNAVAILABLE', 'Invites are not available right now. Please try again.', 503);
    },

    /**
     * POST /v1/referral/claim: a new account uses a friend's code. On success both accounts get
     * `limits.days` of Premium (added after referral days still running). Nothing is written on a refusal.
     */
    async claim(claimantUid: string, code: string, device: string): Promise<ClaimResult> {
      const codeSnap = await firestoreDb.collection(REFERRAL_CODES_COLLECTION).doc(code).get();
      const inviterUid = codeSnap.exists ? ((codeSnap.data()?.uid as string | null) ?? null) : null;
      // Checked before the transaction: the blocklist is a cached set, not a document to lock.
      const eitherBlocked = inviterUid ? (await deps.isBlocked(claimantUid)) || (await deps.isBlocked(inviterUid)) : false;
      const deviceHash = deps.hashDevice(device);

      const claimantRef = firestoreDb.collection(USERS_COLLECTION).doc(claimantUid);
      const claimRef = firestoreDb.collection(REFERRAL_CLAIMS_COLLECTION).doc(claimantUid);
      const deviceRef = firestoreDb.collection(REFERRAL_DEVICES_COLLECTION).doc(deviceHash);
      const inviterRef = inviterUid ? firestoreDb.collection(USERS_COLLECTION).doc(inviterUid) : null;
      const statsRef = inviterUid ? firestoreDb.collection(REFERRAL_STATS_COLLECTION).doc(inviterUid) : null;

      // Read once outside the transaction: it may ask Firebase Auth, which must not run on every retry.
      const claimantDoc = (await claimantRef.get()).data() ?? {};
      const verified = await deps.isVerified(claimantUid, claimantDoc);
      const inviterDoc = inviterRef ? ((await inviterRef.get()).data() ?? {}) : {};
      const personRef = (uid: string, doc: Record<string, unknown>) =>
        firestoreDb.collection(REFERRAL_PEOPLE_COLLECTION).doc(deps.hashPerson(personKeyOf(doc.email) ?? `uid:${uid}`));
      const claimantPersonRef = personRef(claimantUid, claimantDoc);
      const inviterPersonRef = inviterUid ? personRef(inviterUid, inviterDoc) : null;

      const result = await firestoreDb.runTransaction(async (tx) => {
        const at = now();
        const [claimantSnap, claimSnap, deviceSnap, inviterSnap, statsSnap, claimantPersonSnap, inviterPersonSnap] = await Promise.all([
          tx.get(claimantRef),
          tx.get(claimRef),
          tx.get(deviceRef),
          inviterRef ? tx.get(inviterRef) : Promise.resolve(null),
          statsRef ? tx.get(statsRef) : Promise.resolve(null),
          tx.get(claimantPersonRef),
          inviterPersonRef ? tx.get(inviterPersonRef) : Promise.resolve(null),
        ]);
        if (!claimantSnap.exists) throw new AppError('USER_NOT_FOUND', 'Account not found.', 404);
        const stats = statsSnap?.exists ? (statsSnap.data() as StatsDoc) : null;
        const claimantPerson = claimantPersonSnap.exists ? (claimantPersonSnap.data() as PersonDoc) : null;
        const inviterPerson = inviterPersonSnap?.exists ? (inviterPersonSnap.data() as PersonDoc) : null;
        // The same person claiming their own code from a second account is still their own code.
        const samePerson = !!inviterPersonRef && inviterPersonRef.path === claimantPersonRef.path;
        // A code whose owner deleted the account (or lost the stats) is a code that does not exist.
        const inviterExists = !!inviterSnap?.exists && !!stats;

        const why = refuseClaim(
          {
            claimantUid,
            inviterUid: inviterExists ? (samePerson ? claimantUid : inviterUid) : null,
            claimantCreatedAt: toDate(claimantSnap.data()?.createdAt),
            claimantVerified: verified,
            claimantAlreadyClaimed: claimSnap.exists || claimantPerson?.claimed === true,
            deviceAlreadyUsed: deviceSnap.exists,
            // The person record holds every reward of every account with this email (this one's too).
            inviterRewarded: Math.max(stats?.rewarded ?? 0, inviterPerson?.rewarded ?? 0),
            inviterRecent: inviterPerson ? inviterPerson.recent : (stats?.recent ?? []),
            eitherBlocked,
          },
          limits,
          at,
        );
        if (why) throw refusal(why);

        const iso = at.toISOString();
        const reward = (grants: PremiumGrants | undefined): PremiumGrants =>
          withGrant(
            grants,
            REFERRAL_GRANT_KEY,
            { source: 'referral', until: extendReferralUntil(grants?.[REFERRAL_GRANT_KEY]?.until, limits.days, at), updatedAt: iso },
            at,
          );
        const claimantGrants = reward(claimantSnap.data()?.premiumGrants as PremiumGrants | undefined);
        const inviterGrants = reward(inviterSnap!.data()?.premiumGrants as PremiumGrants | undefined);
        // Keep only the last 24 hours of reward times, then add this one.
        const recent = stats!.recent.filter((t) => recentCount([t], at) === 1).concat(iso);
        const personRecent = (inviterPerson?.recent ?? []).filter((t) => recentCount([t], at) === 1).concat(iso);
        const person: PersonDoc = { claimed: claimantPerson?.claimed ?? false, rewarded: claimantPerson?.rewarded ?? 0, recent: claimantPerson?.recent ?? [] };

        const claim: ClaimDoc = { inviterUid: inviterUid!, deviceHash, days: limits.days, createdAt: iso };
        tx.set(claimRef, claim as unknown as FirebaseFirestore.DocumentData);
        tx.set(deviceRef, { claimantUid, createdAt: iso });
        tx.update(statsRef!, { rewarded: stats!.rewarded + 1, daysEarned: stats!.daysEarned + limits.days, recent, updatedAt: iso });
        tx.update(claimantRef, { premiumGrants: claimantGrants });
        tx.update(inviterRef!, { premiumGrants: inviterGrants });
        tx.set(claimantPersonRef, { ...person, claimed: true } as unknown as FirebaseFirestore.DocumentData);
        tx.set(inviterPersonRef!, {
          claimed: inviterPerson?.claimed ?? false,
          rewarded: (inviterPerson?.rewarded ?? 0) + 1,
          recent: personRecent,
        } as unknown as FirebaseFirestore.DocumentData);
        return { days: limits.days, premiumUntil: activeGrantUntil(claimantGrants, at) };
      });
      deps.onUserChanged(claimantUid);
      deps.onUserChanged(inviterUid!);
      return result;
    },
  };
}

export type ReferralService = ReturnType<typeof createReferralService>;
