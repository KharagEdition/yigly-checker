/**
 * Which provider and model failed last for a request, so the `ai_failed` server event
 * (middleware/server-events.middleware.ts) can say which provider failed. The executor notes each
 * failed attempt; the middleware takes the note once the response is sent. No text, only names.
 *
 * Bounded and short-lived: an entry nobody takes (the request was answered by a later model in the
 * chain) is dropped after a few minutes or when the map is full.
 */

export interface AiFailureNote {
  provider: string;
  model: string;
}

const TTL_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 5_000;
const MAX_ID_LENGTH = 64;

/** Insertion-ordered, so the first key is always the oldest. */
const store = new Map<string, { note: AiFailureNote; expiresAt: number }>();

export const aiFailureMeta = {
  note(requestId: string | undefined, note: AiFailureNote): void {
    if (!requestId || requestId === 'unknown' || requestId.length > MAX_ID_LENGTH) return;
    store.delete(requestId);
    store.set(requestId, { note, expiresAt: Date.now() + TTL_MS });
    while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
  },

  /** The last failure noted for this request, removed from the map. */
  take(requestId: string | undefined): AiFailureNote | undefined {
    if (!requestId) return undefined;
    const hit = store.get(requestId);
    store.delete(requestId);
    if (!hit || hit.expiresAt < Date.now()) return undefined;
    return hit.note;
  },

  /** Drops the note of a request that ended well (a later model answered). */
  forget(requestId: string | undefined): void {
    if (requestId) store.delete(requestId);
  },

  _sizeForTests(): number {
    return store.size;
  },
  _clearForTests(): void {
    store.clear();
  },
};
