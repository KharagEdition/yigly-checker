/**
 * The browser's own copy of CONFIRMED AI results (grammar, translation), kept 3 days.
 *
 * The server reuses an answer only after the model gave the same answer 3 times (meta.cached). Only those
 * answers are kept here, so a one-off answer is never repeated from this copy. Each entry is tied to the
 * server's meta.cacheVersion (prompt, model, Tibetan rules): when the server answers with a new version,
 * older entries are no longer used. The copy is in this browser only (localStorage), holds the user's own
 * text and is cleared on sign-out. Any storage error just means no copy.
 */

const PREFIX = "yg-ai:";
const VERSION_PREFIX = "yg-ai-ver:";
export const BROWSER_CACHE_DAYS = 3;
const MAX_AGE_MS = BROWSER_CACHE_DAYS * 24 * 3600 * 1000;
/** Keep the copy small: at most this many results; the oldest go first. */
const MAX_ENTRIES = 200;

interface Entry<T> {
  v: string;
  at: number;
  data: T;
}

async function keyOf(endpoint: string, body: unknown): Promise<string | null> {
  try {
    const bytes = new TextEncoder().encode(`${endpoint}\u0000${JSON.stringify(body)}`);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    return PREFIX + hex.slice(0, 40);
  } catch {
    return null;
  }
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** A confirmed result for exactly this request, if this browser has one that is current. */
export async function readCachedResult<T>(endpoint: string, body: unknown, now = Date.now()): Promise<T | null> {
  const s = storage();
  const key = s && (await keyOf(endpoint, body));
  if (!s || !key) return null;
  try {
    const raw = s.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as Entry<T>;
    const current = s.getItem(VERSION_PREFIX + endpoint);
    if (now - entry.at > MAX_AGE_MS || !current || entry.v !== current) {
      s.removeItem(key);
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

/**
 * Note the server's current version for this endpoint, and keep the result if the server says it is a
 * confirmed answer.
 */
export async function rememberResult<T extends { meta?: { cached?: boolean; cacheVersion?: string } }>(
  endpoint: string,
  body: unknown,
  data: T,
  now = Date.now(),
): Promise<void> {
  const s = storage();
  const version = data.meta?.cacheVersion;
  if (!s || !version) return;
  try {
    s.setItem(VERSION_PREFIX + endpoint, version);
    if (data.meta?.cached !== true) return;
    const key = await keyOf(endpoint, body);
    if (!key) return;
    prune(s, now);
    s.setItem(key, JSON.stringify({ v: version, at: now, data } satisfies Entry<T>));
  } catch {
    // Storage full or blocked: no copy.
  }
}

/** Drop expired entries, and the oldest ones beyond MAX_ENTRIES - 1 (room for one more). */
function prune(s: Storage, now: number): void {
  const entries: Array<{ key: string; at: number }> = [];
  for (let i = 0; i < s.length; i++) {
    const key = s.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    try {
      entries.push({ key, at: (JSON.parse(s.getItem(key) ?? "{}") as Entry<unknown>).at ?? 0 });
    } catch {
      entries.push({ key, at: 0 });
    }
  }
  entries.sort((a, b) => a.at - b.at);
  const extra = entries.length - (MAX_ENTRIES - 1);
  entries.forEach((e, i) => {
    if (i < extra || now - e.at > MAX_AGE_MS) s.removeItem(e.key);
  });
}

/** Remove every kept result (sign-out). */
export function clearCachedResults(): void {
  const s = storage();
  if (!s) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const key = s.key(i);
      if (key && (key.startsWith(PREFIX) || key.startsWith(VERSION_PREFIX))) keys.push(key);
    }
    keys.forEach((k) => s.removeItem(k));
  } catch {
    // nothing to clear
  }
}
