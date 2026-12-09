/**
 * A short memory of recent AI requests (no text): which feature, model and provider
 * answered, and with which languages. Feedback arrives later with the request id; this
 * lets the feedback row carry the model the server actually used rather than whatever the
 * app reports. Lost on restart — feedback then falls back to the app-reported values.
 */

export interface RequestMeta {
  uid: string | null;
  feature: string;
  model: string | null;
  provider: string | null;
  language: string | null;
  sourceLanguage: string | null;
  targetLanguage: string | null;
  tone: string | null;
  voice: string | null;
}

const TTL_MS = 2 * 60 * 60 * 1000;
const MAX_ENTRIES = 20_000;
const MAX_ID_LENGTH = 64;

/** Insertion-ordered, so the first key is always the oldest. */
const store = new Map<string, { meta: RequestMeta; expiresAt: number }>();

export const requestMeta = {
  remember(requestId: string, meta: RequestMeta): void {
    // Ids come from requestIdMiddleware (validated, at most 64 chars); refuse anything else.
    if (!requestId || requestId.length > MAX_ID_LENGTH) return;
    store.delete(requestId);
    store.set(requestId, { meta, expiresAt: Date.now() + TTL_MS });
    while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
  },

  get(requestId: string): RequestMeta | undefined {
    const hit = store.get(requestId);
    if (!hit) return undefined;
    if (hit.expiresAt < Date.now()) {
      store.delete(requestId);
      return undefined;
    }
    return hit.meta;
  },

  _clearForTests(): void {
    store.clear();
  },
};
