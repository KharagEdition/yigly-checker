/**
 * Google Play Developer API client with a fake fetch: never calls Google.
 */
import { generateKeyPairSync } from 'crypto';
import jwt from 'jsonwebtoken';
import { createPlayApi, parseServiceAccountKey, PlayApiError, type FetchLike } from '../../src/providers/google-play/play-api';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEY = { client_email: 'billing@test-project.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function fakeFetch(handler: (url: string, init: RequestInit) => Response) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fn: FetchLike = async (url, init) => {
    calls.push({ url, init: init ?? {} });
    return handler(url, init ?? {});
  };
  return { fn, calls };
}

const tokenOk = (url: string) => (url.includes('oauth2') ? json(200, { access_token: 'at-1', expires_in: 3600 }) : null);

describe('parseServiceAccountKey', () => {
  it('reads the JSON or its base64, and refuses anything else', () => {
    const raw = JSON.stringify({ ...KEY, private_key: KEY.private_key.replace(/\n/g, '\\n') });
    expect(parseServiceAccountKey(raw)?.client_email).toBe(KEY.client_email);
    expect(parseServiceAccountKey(raw)?.private_key).toContain('\n');
    expect(parseServiceAccountKey(Buffer.from(raw).toString('base64'))?.client_email).toBe(KEY.client_email);
    expect(parseServiceAccountKey(undefined)).toBeNull();
    expect(parseServiceAccountKey('  ')).toBeNull();
    expect(parseServiceAccountKey('{"client_email":"x"}')).toBeNull();
    expect(parseServiceAccountKey('{"client_email":"x","private_key":"nope"}')).toBeNull();
    expect(parseServiceAccountKey('not json at all')).toBeNull();
  });
});

describe('createPlayApi', () => {
  it('signs in with a signed JWT, then reads the subscription with the bearer token', async () => {
    const { fn, calls } = fakeFetch((url) => tokenOk(url) ?? json(200, { subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE' }));
    const api = createPlayApi({ packageName: 'com.x', key: KEY, fetch: fn });
    expect(await api.getSubscription('tok/en')).toEqual({ subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE' });

    const assertion = new URLSearchParams(String(calls[0].init.body)).get('assertion')!;
    const claims = jwt.verify(assertion, publicKey.export({ type: 'spki', format: 'pem' }).toString(), { algorithms: ['RS256'] }) as Record<string, unknown>;
    expect(claims).toMatchObject({ iss: KEY.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token' });

    expect(calls[1].url).toBe('https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.x/purchases/subscriptionsv2/tokens/tok%2Fen');
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer at-1');
  });

  it('reuses the access token until it is about to expire', async () => {
    let t = 0;
    const { fn, calls } = fakeFetch((url) => tokenOk(url) ?? json(200, {}));
    const api = createPlayApi({ packageName: 'com.x', key: KEY, fetch: fn, now: () => t });
    await api.getSubscription('a');
    await api.getSubscription('b');
    expect(calls.filter((c) => c.url.includes('oauth2'))).toHaveLength(1);
    t = 3600_000 - 30_000;
    await api.getSubscription('c');
    expect(calls.filter((c) => c.url.includes('oauth2'))).toHaveLength(2);
  });

  it('returns null for a token Google does not know, and throws on other failures', async () => {
    for (const status of [400, 404, 410]) {
      const { fn } = fakeFetch((url) => tokenOk(url) ?? json(status, { error: {} }));
      expect(await createPlayApi({ packageName: 'com.x', key: KEY, fetch: fn }).getSubscription('t')).toBeNull();
    }
    const { fn } = fakeFetch((url) => tokenOk(url) ?? json(500, {}));
    await expect(createPlayApi({ packageName: 'com.x', key: KEY, fetch: fn }).getSubscription('t')).rejects.toBeInstanceOf(PlayApiError);
  });

  it('throws when sign-in fails or the network is down', async () => {
    const denied = fakeFetch(() => json(401, {}));
    await expect(createPlayApi({ packageName: 'com.x', key: KEY, fetch: denied.fn }).getSubscription('t')).rejects.toThrow(/sign-in failed with HTTP 401/);
    const down: FetchLike = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(createPlayApi({ packageName: 'com.x', key: KEY, fetch: down }).getSubscription('t')).rejects.toBeInstanceOf(PlayApiError);
  });

  it('acknowledges with POST to the subscription token', async () => {
    const { fn, calls } = fakeFetch((url) => tokenOk(url) ?? new Response('', { status: 200 }));
    await createPlayApi({ packageName: 'com.x', key: KEY, fetch: fn }).acknowledge('yigly_premium', 'tok');
    expect(calls[1].url).toBe('https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.x/purchases/subscriptions/yigly_premium/tokens/tok:acknowledge');
    expect(calls[1].init.method).toBe('POST');
  });
});
