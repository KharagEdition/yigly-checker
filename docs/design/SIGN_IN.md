# Sign in — one design for web, Android and iOS

Black and white, same tokens as [`PROFILE.md`](PROFILE.md). Firebase Authentication does the work;
our backend only exchanges the Firebase ID token for its own tokens (`POST /v1/auth/login`).

Providers now: **Google** and **Email + password**. Apple comes later (needs the Apple Developer
Program); keep a disabled slot in code behind a flag (`APPLE_SIGN_IN_ENABLED = false`), not on screen.
Phone (SMS) is out of scope.

## Screen
```
[YC]  Yigly Checker
Sign in to keep your writing and plan on every device.

[ G  Continue with Google ]          ← secondary button (panel fill, line border)

──────────  or  ──────────

Email     [                    ]
Password  [                ][show]
[        Continue        ]           ← primary (ink)
Forgot password?                     ← text link, left
New here? Create an account          ← text link, centered

By continuing you agree to the Terms of Service and Privacy Policy.
```
- **Create account** mode replaces the form with: Name, Email, Password (≥ 8 characters; hint "At least 8 characters"), primary **Create account**, and "Already have an account? Sign in".
- **Forgot password?** mode: Email, primary **Send reset link**, then the confirmation "If an account exists for {email}, we've sent a link to reset the password." (same text whether or not the account exists), "Back to sign in".
- Errors appear in one notice line under the form (ink text, 1 px ink left border), never as a toast only.

## After creating an account
1. `createUserWithEmailAndPassword`, then set the display name (`updateProfile`), then `sendEmailVerification`.
2. Exchange the token with the backend, sending `name` too (`POST /v1/auth/login { firebaseToken, name }`) — the first token may not carry the name yet.
3. Show **Check your inbox**: "We sent a link to {email}. Open it to verify your email." Buttons: **I've verified** (reloads the Firebase user; if verified, continue), **Resend email** (disabled for 60 s after each send), "Use a different email" (signs out).
4. The user may also **Continue to the app** without verifying. Until verified, show a slim banner at the top of the editor/home: "Verify your email to keep your account safe. [Resend]". Unverified accounts stay on the Free plan (upgrades require a verified email).

## Error messages (map Firebase codes)
| Firebase code | Message |
|---|---|
| `auth/invalid-credential`, `auth/wrong-password`, `auth/user-not-found`, `auth/invalid-login-credentials` | "Email or password is wrong." (don't reveal which) |
| `auth/email-already-in-use` | "An account with this email already exists. Sign in instead — or use Continue with Google if you signed up with Google." |
| `auth/weak-password` | "Use at least 8 characters." |
| `auth/invalid-email` | "Check the email address." |
| `auth/too-many-requests` | "Too many tries. Wait a moment and try again." |
| `auth/network-request-failed` | "No connection. Check your internet and try again." |
| `auth/user-disabled` | "This account is turned off. Contact support@kharagedition.com." |
| Google: no account on device (Android "No credentials available") | Open the system "add Google account" / Google sign-in flow instead of failing. If that's impossible, show: "Add a Google account to this phone, or sign in with email." |

## Same email, two ways
Firebase is set to link accounts with the same email. If someone created an email account and later
taps Google with the same address, Firebase signs them into the same user. If they signed up with
Google and then try **Create account** with that email, they get `email-already-in-use` (message above).

## Backend
- `POST /v1/auth/login` accepts optional `name` (used when the token has none).
- Stores `emailVerified` and `signInProvider` on the user; `GET /v1/user/me` returns `emailVerified` and `signInProvider`.
- Empty name/email/photo from a token never overwrite saved values.
