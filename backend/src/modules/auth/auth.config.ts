/**
 * AUTH_REQUIRE_EMAIL_VERIFIED=true refuses login (403 EMAIL_NOT_VERIFIED) for email/password accounts
 * whose address is not verified yet. Off by default: web, Android and iOS sign a new email account in
 * straight after sign-up, before the user clicks the verification link, so turning it on blocks new
 * sign-ups until the clients handle EMAIL_NOT_VERIFIED. Read per call so tests and a config change
 * apply without a restart.
 */
export function requireVerifiedEmail(): boolean {
  return process.env.AUTH_REQUIRE_EMAIL_VERIFIED === 'true';
}
