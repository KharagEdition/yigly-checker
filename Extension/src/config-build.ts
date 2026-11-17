// Build-time choice of the API host and the website origin. Mirrors Desktop's config.rs: a release
// build only accepts a public https host, so a stray env var cannot point users at localhost or a
// private address. Runs in Node (wxt.config.ts) and in tests; no browser APIs here.

export const DEFAULT_API = "https://yiglychecker-api-db06ea020fe1.herokuapp.com";
export const DEFAULT_WEBSITE = "https://yiglychecker.kharagedition.com";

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

/** Match pattern for host_permissions: the API host only. */
export function apiHostPermission(apiBase: string): string {
  const u = new URL(apiBase);
  return `${u.protocol}//${u.hostname}/*`;
}
