// Build-time choice of the API host and the website origin. Mirrors Desktop's config.rs: a release
// build only accepts a public https host, so a stray env var cannot point users at localhost or a
// private address. Runs in Node (wxt.config.ts) and in tests; no browser APIs here.

export const DEFAULT_API = "https://yiglychecker-api-db06ea020fe1.herokuapp.com";
export const DEFAULT_WEBSITE = "https://yigly.app";
/**
 * The website's address until 2026-12. It redirects to yigly.app except its sign-in pages, which
 * builds made before the move still open there (Web/landing/src/lib/domain-redirect.ts).
 */
export const OLD_WEBSITE = "https://yiglychecker.kharagedition.com";

/**
 * Origins whose /extension-signin page may sign the extension in: the build's website, plus the
 * other Yigly address when the build uses one of the two (so a tab still open on the old host keeps
 * working). A custom website (dev, e2e) gets only itself.
 */
export function websiteOrigins(website: string): string[] {
  const yigly = [DEFAULT_WEBSITE, OLD_WEBSITE];
  return yigly.includes(website) ? [website, ...yigly.filter((o) => o !== website)] : [website];
}

function isPrivateHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower === "localhost" || lower.endsWith(".localhost") || lower.endsWith(".test") || lower.endsWith(".local")) return true;
  if (lower.startsWith("[")) {
    // IPv6 literal. Only global unicast is public; refuse loopback, unique-local, link-local,
    // IPv4-mapped/compatible and anything else unusual rather than list every range.
    const v6 = lower.slice(1, -1);
    if (v6 === "::1" || v6 === "::" || v6.startsWith("::")) return true;
    return !/^[23][0-9a-f]{0,3}:/.test(v6);
  }
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(lower);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

/** Returns the origin (no trailing slash) or null when the value is not acceptable. */
export function acceptOrigin(raw: string | undefined, release: boolean): string | null {
  const v = raw?.trim();
  if (!v) return null;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (release && (url.protocol !== "https:" || isPrivateHost(url.hostname))) return null;
  return url.origin;
}

export function resolveApiBase(raw: string | undefined, release: boolean): string {
  return acceptOrigin(raw, release) ?? DEFAULT_API;
}

export function resolveWebsiteOrigin(raw: string | undefined, release: boolean): string {
  return acceptOrigin(raw, release) ?? DEFAULT_WEBSITE;
}

/**
 * Public key that fixes the extension ID of development and tester builds to
 * focjkdfkblkchdadpkcbcldapobfnpho (Web/landing/src/lib/extension-signin.ts DEV_EXTENSION_ID).
 * Public, not a secret: the private key was not kept and is not needed to load an unpacked build.
 * Store uploads leave it out (YIGLY_STORE_BUILD=1): the stores assign their own IDs.
 */
export const DEV_PUBLIC_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA6Oo3/t9Qid2OD+Dqj58xlYN0KoorLjZAEQq9rG9vpyqtIwmSV4VlqUfNwqQqQu1bFmWIHPXJ2mbZJ/BeJm6DWSld++xBX5WZg2WexCduUJE6d7CJXxZ06GAJeu+42QJ5bK1H6MYRA7VlMgmLUN6Li1wvlPdnXWnOXnfCKBo2I2wTdO4Calo2Ogm8af3C7fAieNk1Ks7smio1aEmPa801abUgmfKw/FUkJoGw0PFBtnD1UpL1aOV4Lf3bTZKMBsTMxOlLRuBlZwDo/3CXyl/PA5ywR8iWLslREat4izIbk+nvhG95p59zDbup9CKkXJmlEdX3DDW+U+qu6Dp74VzjhwIDAQAB";

export const DEV_EXTENSION_ID = "focjkdfkblkchdadpkcbcldapobfnpho";

/** Extension ID Chrome derives from a public key (first 32 hex of SHA-256, mapped 0-f → a-p). */
export async function extensionIdFromKey(base64Key: string): Promise<string> {
  const der = Uint8Array.from(atob(base64Key), (c) => c.charCodeAt(0));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", der));
  let id = "";
  for (const b of digest.slice(0, 16)) id += String.fromCharCode(97 + (b >> 4), 97 + (b & 15));
  return id;
}

/** Match pattern for host_permissions: the API host only. */
export function apiHostPermission(apiBase: string): string {
  const u = new URL(apiBase);
  return `${u.protocol}//${u.hostname}/*`;
}

/**
 * The build's date for the version line in Options and the popup (ISO string): YIGLY_BUILD_DATE when
 * set, else the last commit's date (`git log -1 --format=%cI`), else the build time. Fixed at build
 * time, never the user's clock. Same rule as the website's footer (Web/landing/src/lib/build-date.ts).
 */
export function resolveBuildDate(env: Record<string, string | undefined>, gitCommitDate: () => string, now: () => Date = () => new Date()): string {
  const valid = (s: string | undefined) => !!s && !Number.isNaN(new Date(s).getTime());
  if (valid(env.YIGLY_BUILD_DATE)) return new Date(env.YIGLY_BUILD_DATE!).toISOString();
  try {
    const out = gitCommitDate().trim();
    if (valid(out)) return new Date(out).toISOString();
  } catch {
    /* no git: the build time */
  }
  return now().toISOString();
}
