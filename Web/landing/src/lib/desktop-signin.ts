// Yigly Desktop sign-in (app/desktop-signin): where the Firebase ID token goes back to the app.
// Desktop/src-tauri/src/auth.rs is the other half; the two must change together.

/** Yigly Desktop listens only in the IANA dynamic range (auth.rs PORT_MIN..PORT_MAX). */
export const PORT_MIN = 49152;
export const PORT_MAX = 65535;

export interface LoopbackTarget {
  /** http://127.0.0.1:<port>/callback — never another host. */
  action: string;
  /** The app's one-time state; the app refuses a callback without it. */
  state: string;
}

/** The app's loopback port and its one-time state; anything else is refused. */
export function loopbackTarget(port: string | null, state: string | null): LoopbackTarget | null {
  if (!port || !state || !/^\d{5}$/.test(port) || !/^[A-Za-z0-9_-]{32,128}$/.test(state)) return null;
  const n = Number(port);
  if (n < PORT_MIN || n > PORT_MAX) return null;
  return { action: `http://127.0.0.1:${n}/callback`, state };
}

/**
 * Sends the token to the app as a form POST (a top-level navigation), so the token is in the
 * request body and never in a URL or the browser history. The app's page then says "signed in".
 */
export function submitToLoopback(target: LoopbackTarget, firebaseToken: string, doc: Document = document): void {
  const form = doc.createElement("form");
  form.method = "post";
  form.action = target.action;
  form.enctype = "application/x-www-form-urlencoded";
  form.style.display = "none";
  for (const [name, value] of [
    ["state", target.state],
    ["firebaseToken", firebaseToken],
  ]) {
    const input = doc.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  doc.body.appendChild(form);
  form.submit();
}
