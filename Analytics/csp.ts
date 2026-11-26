/**
 * Security headers for the staff dashboard, written to `dist/_headers` at build time (Netlify reads
 * it). Built from the same env vars the app uses, so the CSP allows exactly one API origin and the
 * Firebase sign-in hosts, nothing else.
 */

export interface HeaderInputs {
  /** VITE_API_BASE_URL, e.g. https://api.example.com */
  apiBaseUrl: string;
  /** VITE_FIREBASE_AUTH_DOMAIN, e.g. yigly-checker.firebaseapp.com */
  firebaseAuthDomain: string;
}

/** Origin of a URL; throws on anything but https (or http on localhost, for dev builds). */
export function safeOrigin(url: string): string {
  const u = new URL(url);
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) {
    throw new Error(`Refusing non-https origin: ${u.origin}`);
  }
  return u.origin;
}

/** Bare host name (no scheme, path or wildcard). */
export function safeHost(host: string): string {
  if (!/^[a-z0-9.-]+$/i.test(host)) throw new Error(`Bad host: ${host}`);
  return host;
}

/**
 * Netlify sets CONTEXT=production for the live deploy. A live build must use real data from a public
 * https API, never sample data or a localhost URL copied from .env.example.
 */
export function productionProblem(context: string | undefined, env: Record<string, string | undefined>): string | null {
  if (context !== "production") return null;
  if (env.VITE_DATA_SOURCE !== "api") return "Production build needs VITE_DATA_SOURCE=api (sample data is for development only).";
  const host = (() => {
    try {
      return new URL(env.VITE_API_BASE_URL ?? "").hostname;
    } catch {
      return "";
    }
  })();
  if (!host || host === "localhost" || host === "127.0.0.1" || host.endsWith(".invalid")) {
    return "Production build needs VITE_API_BASE_URL set to the public https backend, not localhost.";
  }
  return null;
}

export function buildCsp({ apiBaseUrl, firebaseAuthDomain }: HeaderInputs): string {
  const api = safeOrigin(apiBaseUrl);
  const authHost = `https://${safeHost(firebaseAuthDomain)}`;
  const directives: [string, string[]][] = [
    ["default-src", ["'none'"]],
    ["script-src", ["'self'", "https://apis.google.com"]],
    ["style-src", ["'self'"]],
    ["img-src", ["'self'", "data:", "https://lh3.googleusercontent.com"]],
    ["font-src", ["'self'"]],
    [
      "connect-src",
      [
        "'self'",
        api,
        "https://identitytoolkit.googleapis.com",
        "https://securetoken.googleapis.com",
        "https://www.googleapis.com",
      ],
    ],
    // Google sign-in popup and Firebase's hidden auth iframe.
    ["frame-src", [authHost, "https://accounts.google.com", "https://apis.google.com"]],
    ["frame-ancestors", ["'none'"]],
    ["base-uri", ["'none'"]],
    ["form-action", ["'none'"]],
    ["object-src", ["'none'"]],
  ];
  return directives.map(([k, v]) => `${k} ${v.join(" ")}`).join("; ");
}

export function buildHeadersFile(inputs: HeaderInputs): string {
  return [
    "/*",
    `  Content-Security-Policy: ${buildCsp(inputs)}`,
    "  X-Robots-Tag: noindex, nofollow, noarchive",
    "  X-Frame-Options: DENY",
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: no-referrer",
    "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
    "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
    // Popup sign-in needs the opener to see the popup (Firebase signInWithPopup).
    "  Cross-Origin-Opener-Policy: same-origin-allow-popups",
    "",
  ].join("\n");
}
