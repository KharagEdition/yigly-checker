/**
 * Google Play Developer API — the two calls billing needs: read a subscription purchase
 * (`purchases.subscriptionsv2.get`) and acknowledge it (`purchases.subscriptions.acknowledge`).
 *
 * Signs in as a Google Cloud service account (OAuth 2.0 JWT bearer grant, RS256 via jsonwebtoken),
 * with the key from the GOOGLE_PLAY_SERVICE_ACCOUNT_JSON config var. The key is never logged and
 * never in code. `fetch` is injectable: tests use a fake and never call Google.
 */
import jwt from 'jsonwebtoken';
import type { SubscriptionPurchaseV2 } from '../../domain/play-subscription';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API_BASE = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const TIMEOUT_MS = 10_000;

export interface ServiceAccountKey {
  client_email: string;
  private_key: string;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface PlayApi {
  /** The purchase, or null when Google does not know the token (invalid, or for another app). */
  getSubscription(purchaseToken: string): Promise<SubscriptionPurchaseV2 | null>;
  acknowledge(productId: string, purchaseToken: string): Promise<void>;
}

/** A failure talking to Google (network, 5xx, auth). Callers answer 503 so the client or Pub/Sub retries. */
export class PlayApiError extends Error {
  constructor(message: string, readonly status: number | null) {
    super(message);
    this.name = 'PlayApiError';
  }
}

/**
 * Reads the service-account key from a config var: the JSON itself, or the JSON in base64 (easier
 * to paste into Heroku). Returns null when it is missing or not a usable key; never throws, never
 * logs the value.
 */
export function parseServiceAccountKey(raw: string | undefined): ServiceAccountKey | null {
  if (!raw || !raw.trim()) return null;
  const text = raw.trim().startsWith('{') ? raw.trim() : Buffer.from(raw.trim(), 'base64').toString('utf8');
  try {
    const key = JSON.parse(text) as Partial<ServiceAccountKey>;
    if (typeof key.client_email !== 'string' || typeof key.private_key !== 'string') return null;
    if (!key.private_key.includes('PRIVATE KEY')) return null;
    return { client_email: key.client_email, private_key: key.private_key.replace(/\\n/g, '\n') };
  } catch {
    return null;
  }
}

export function createPlayApi(opts: { packageName: string; key: ServiceAccountKey; fetch?: FetchLike; now?: () => number }): PlayApi {
  const doFetch: FetchLike = opts.fetch ?? ((url, init) => fetch(url, init));
  const now = opts.now ?? Date.now;
  let cached: { token: string; expiresAt: number } | null = null;

  async function accessToken(): Promise<string> {
    if (cached && cached.expiresAt > now() + 60_000) return cached.token;
    const iat = Math.floor(now() / 1000);
    const assertion = jwt.sign(
      { iss: opts.key.client_email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 },
      opts.key.private_key,
      { algorithm: 'RS256' },
    );
    let res: Response;
    try {
      res = await doFetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new PlayApiError(`Google sign-in failed: ${(err as Error).name}`, null);
    }
    if (!res.ok) throw new PlayApiError(`Google sign-in failed with HTTP ${res.status}`, res.status);
    const body = (await res.json()) as { access_token?: string; expires_in?: number };
    if (typeof body.access_token !== 'string') throw new PlayApiError('Google sign-in returned no token', res.status);
    cached = { token: body.access_token, expiresAt: now() + (body.expires_in ?? 3600) * 1000 };
    return cached.token;
  }

  async function call(url: string, init: RequestInit): Promise<Response> {
    const token = await accessToken();
    try {
      return await doFetch(url, {
        ...init,
        headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new PlayApiError(`Google Play API unreachable: ${(err as Error).name}`, null);
    }
  }

  const pkg = encodeURIComponent(opts.packageName);
  return {
    async getSubscription(purchaseToken) {
      const res = await call(`${API_BASE}/${pkg}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`, { method: 'GET' });
      // 400: malformed token; 404/410: unknown or too old. None of them will change on retry.
      if (res.status === 400 || res.status === 404 || res.status === 410) return null;
      if (!res.ok) throw new PlayApiError(`subscriptionsv2.get failed with HTTP ${res.status}`, res.status);
      return (await res.json()) as SubscriptionPurchaseV2;
    },
    async acknowledge(productId, purchaseToken) {
      const url = `${API_BASE}/${pkg}/purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`;
      const res = await call(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!res.ok) throw new PlayApiError(`subscriptions.acknowledge failed with HTTP ${res.status}`, res.status);
    },
  };
}
