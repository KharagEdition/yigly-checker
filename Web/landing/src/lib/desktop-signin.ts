// Yigly Desktop sign-in (app/desktop-signin): where the Firebase ID token goes back to the app.

/** The app's loopback port and its one-time state; anything else is refused. */
export function loopbackTarget(port: string | null, state: string | null): string | null {
  if (!port || !state || !/^\d{4,5}$/.test(port) || !/^[A-Za-z0-9_-]{16,128}$/.test(state)) return null;
  const n = Number(port);
  if (n < 1024 || n > 65535) return null;
  return `http://127.0.0.1:${n}/callback?state=${encodeURIComponent(state)}`;
}
