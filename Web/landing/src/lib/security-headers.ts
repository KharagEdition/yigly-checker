// Security headers for every page (next.config.ts headers()). Netlify serves them through the
// Next.js runtime. Keep the CSP in step with what the site loads:
// - Firebase Auth (firebase/auth, signInWithPopup): apis.google.com script, the auth domain's
//   iframe, and the identitytoolkit / securetoken / www.googleapis.com APIs.
// - The Yigly API (NEXT_PUBLIC_API_BASE_URL, src/lib/config.ts).
// - Fonts are self-hosted by next/font; Google profile pictures come from *.googleusercontent.com.
// - /desktop-signin posts the sign-in form to Yigly Desktop on http://127.0.0.1:<port>.
// No upgrade-insecure-requests: it would turn the form POST to http://127.0.0.1 into https.
// 'unsafe-inline' scripts: Next.js inline bootstrap, the theme script in layout.tsx and JSON-LD.

const DEFAULT_API = "https://yiglychecker-api-db06ea020fe1.herokuapp.com";

export interface HeaderEnv {
  apiBaseUrl?: string;
  firebaseAuthDomain?: string;
  firebaseProjectId?: string;
  dev?: boolean;
}

function originOf(url: string | undefined): string | null {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
}

/** The Content-Security-Policy value. `desktopSignIn` adds the loopback form target. */
export function contentSecurityPolicy(env: HeaderEnv, desktopSignIn = false): string {
  const api = originOf(env.apiBaseUrl?.trim() || DEFAULT_API);
  const authFrames = new Set<string>(["https://accounts.google.com"]);
  const domain = env.firebaseAuthDomain?.trim();
  if (domain && /^[A-Za-z0-9.-]+$/.test(domain)) authFrames.add(`https://${domain}`);
  const project = env.firebaseProjectId?.trim();
  // firebase.ts uses <project>.firebaseapp.com when the site runs on localhost.
  if (project && /^[a-z0-9-]+$/.test(project)) authFrames.add(`https://${project}.firebaseapp.com`);

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'wasm-unsafe-eval': Harper (the instant English check) is WebAssembly. It allows compiling .wasm,
    // not eval() of strings.
    "script-src": ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", "https://apis.google.com", ...(env.dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", "https://*.googleusercontent.com"],
    "font-src": ["'self'", "data:"],
    "connect-src": [
      "'self'",
      ...(api ? [api] : []),
      "https://identitytoolkit.googleapis.com",
      "https://securetoken.googleapis.com",
      "https://www.googleapis.com",
      "https://apis.google.com",
      ...(env.dev ? ["ws:", "wss:"] : []),
    ],
    "frame-src": [...authFrames],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'", ...(desktopSignIn ? ["http://127.0.0.1:*"] : [])],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
    "manifest-src": ["'self'"],
    "worker-src": ["'self'", "blob:"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

type Header = { key: string; value: string };

export function securityHeaders(env: HeaderEnv, desktopSignIn = false): Header[] {
  const headers: Header[] = [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(env, desktopSignIn) },
    { key: "X-Frame-Options", value: "DENY" },
    // /desktop-signin: "origin", because with strict-* policies a POST from https to
    // http://127.0.0.1 carries `Origin: null` (Fetch spec), and the app checks Origin. "origin"
    // never sends the path or query (the app's port and state) either.
    { key: "Referrer-Policy", value: desktopSignIn ? "origin" : "strict-origin-when-cross-origin" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  ];
  // Browsers ignore HSTS over http; leave it out of local runs entirely.
  if (!env.dev) headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" });
  return headers;
}
