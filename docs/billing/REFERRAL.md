# Referral: invite a friend, both get Premium days (plan item B3)

**Status:** design note for the referral pull requests (backend first, then Android). **Merged dark:** Tashi decided on 2026-12-09 to take no store payments for now (payments move to the website later), so invites are off (`REFERRAL_ENABLED=false`, and the Android card needs its build flag) until he turns them on. Plan item B3 in
`docs/design/KEYBOARD-FEATURE-PLAN.md` (Tashi's decisions of 2026-12-07). The numbers below are config
vars, so they can be changed on Heroku without a code change.

## 1. What the user sees

- On the price page (Android), a card: **"Invite a friend. When they sign up and verify their email,
  you both get 7 days of Premium."** Buttons: **Copy link**, **Share**. Under it: how many friends
  joined and the days earned; when the limit is reached, it says so.
- The friend opens the link. It goes to Yigly on Google Play with the invite code in Play's install
  referrer. After they install, sign up and verify, the app sends the code and both accounts get the days.
- No install referrer (link opened on a computer, the app was already installed): the friend can type
  the code under **"Have an invite code?"** on the price page.
- Referral days run from the moment they are given, or from the end of referral days still running.
  They do not pause or extend a paid subscription (Premium from Play and from invites run side by
  side; the plan is Premium while either runs). The card's sheet says this plainly.

## 2. Rules (server-side; the app is never trusted)

`POST /v1/referral/claim { code, device }` gives the reward only when **all** of these hold. They are
checked in one Firestore transaction with the writes, so two claims at once cannot both pass a cap.

| Rule | Why |
|---|---|
| The code exists, its owner still has an account, and it is not the claimant's own | No self-invites |
| Neither account is on the blocklist (fails closed: no reward if the blocklist cannot be read) | Abuse |
| The claimant never claimed before: neither this account nor any account with the same email (one claim per person, ever) | Per-account cap that survives deleting the account and signing up again |
| The claimant's account was created at most **14 days** ago | Only new people count |
| The phone was never used for a claim | Per-device cap: many accounts on one phone give nothing |
| The inviter (as a person, all accounts with the same email) has fewer than **10** rewarded invites, and fewer than **3** in the last 24 hours | Per-account caps stop farming |
| The claimant's email is verified (Google sign-in counts) | "Signs up and verifies" |

The verified check comes last, so a person who still has to verify is told only that. A refused
claim says why in plain words (`REFERRAL_CODE_NOT_FOUND`, `_OWN_CODE`, `_BLOCKED`, `_ALREADY_CLAIMED`,
`_ACCOUNT_TOO_OLD`, `_DEVICE_USED`, `_INVITER_LIMIT`, `_NOT_VERIFIED`) and writes nothing. Claims are
limited to 10 an hour per account (each guess at a code costs one).

**The device id.** The app sends `sha256("yigly-referral-device:" + ANDROID_ID)` in hex. The raw
Android ID never leaves the phone. The server hashes it again with its own key (`safetyHash('device', …)`,
HMAC-SHA256) before storing it, so the stored value is useless anywhere else. A modified app can send
any value, so the device cap only stops casual abuse; the account-age, verification and inviter caps
are what bound the cost (at most 10 × 7 = 70 days per inviter).

**The person key.** Every cap is also kept per person: the email lower-cased, without a `+tag`, and for
Gmail without dots (`a.b+x@googlemail.com` = `ab@gmail.com`). Without it, deleting an account and
signing up again with the same email would give a new uid with no history, and two people could farm
each other forever. The key is stored only as a keyed hash (`safetyHash('email', …)`). A second account
of the inviter (same email) using the inviter's code counts as their own code. Someone with many
different email addresses can still claim once per address; that costs a new verified address and a
new phone per 7 days, and each inviter is capped at 70 days.

## 3. Data (Firestore)

| Collection | Fields | |
|---|---|---|
| `referral_codes/{code}` | `uid`, `createdAt` | Code: 8 characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (no 0/O/1/I), random, made on the first `GET /v1/referral` |
| `referral_stats/{uid}` | `code`, `rewarded`, `daysEarned`, `recent` (reward times in the last 24 h), dates | The inviter's counts |
| `referral_claims/{claimantUid}` | `inviterUid`, `deviceHash`, `days`, `createdAt` | One per account |
| `referral_devices/{deviceHash}` | `claimantUid`, `createdAt` | One per phone |
| `referral_people/{personHash}` | `claimed`, `rewarded`, `recent` | The caps per person (keyed hash of the normalised email); no uid |

**Reward:** the `referral` entry of `users/{uid}.premiumGrants` (from the Play billing PR #422) for both
people: `until = max(now, current referral until) + days`. One plan per account still holds: a grant
only lifts the plan to Premium, never lowers it, and never touches the user's own `tier`.

**Account deletion:** the code record loses its uid (so the code stops working and is never handed out
again) and the stats are deleted; the user's own claim is deleted, but the phone's hash stays without a
uid, so deleting the account and signing up again on the same phone cannot claim again; friends' claims
that name the user as inviter lose the uid. `referral_people` is kept: it holds no uid and no email (only a
keyed hash), and keeping it is what stops a re-created account from claiming again.

## 4. API

- `GET /v1/referral` (signed in) → `{ code, link, days, rewarded, daysEarned, maxRewards, limitReached, claimed, canClaim }`.
  `link` is `https://play.google.com/store/apps/details?id=com.kharagedition.yiglychecker&referrer=ref%3D<CODE>`.
- `POST /v1/referral/claim` (signed in) `{ code, device }` → `{ days, premiumUntil, plan }`. The code may
  be typed in lower case, with spaces or a dash.

## 5. Privacy

New data: a keyed hash of a hash of the phone's Android ID, a keyed hash of the normalised email with two counts, which account invited which, and dates. No
user text, no names or emails shown to the other person (the inviter sees only counts). The invite link
carries only the code. The privacy policy needs one line: "If you use an invite, we keep which account
invited you and one-way hashes of your device identifier and email address, to stop the same phone or person claiming twice."

## 6. Numbers (config vars)

| Var | Default |
|---|---|
| `REFERRAL_ENABLED` | `false` — merged dark (Tashi, 2026-12-09). Off: both routes answer 503 and the app hides the card. `true` turns invites on |
| `REFERRAL_DAYS` | `7` |
| `REFERRAL_MAX_ACCOUNT_AGE_DAYS` | `14` |
| `REFERRAL_MAX_REWARDS` | `10` |
| `REFERRAL_MAX_REWARDS_PER_DAY` | `3` |

## 7. Play policy

Rewards for inviting friends are allowed; rewards for ratings or reviews are not, and we give none.
The card never promises more than the server gives, and the reward is Premium days, not money. The
install referrer is read with Google's Install Referrer library (Apache-2.0).

## 8. Not doing

- A reward for the inviter before the friend verifies.
- Cash or store credit.
- Showing the friend's name or email to the inviter (only counts).
- Invites on iOS and the web (later, same API).
