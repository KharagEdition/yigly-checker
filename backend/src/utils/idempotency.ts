/**
 * Charge-once record for silent retries (timeout plan Step 1).
 *
 * Every app sends an `Idempotency-Key` header with each AI action and sends the same key when it
 * repeats that action on its own after a dropped connection or a slow answer. The first request is
 * charged as usual; a repeat of the same key by the same user within `TTL_MS` is not charged again.
 * If the first request fails and its words are refunded, the record is dropped, so the repeat is
 * charged then (it is the one that does the work).
 *
 * Kept in memory: the backend runs one web dyno, and a lost record (restart) only means a retry is
 * charged, as it was before this existed. Bounded by `MAX_ENTRIES`; the oldest entries go first.
 */

export const IDEMPOTENCY_HEADER = 'idempotency-key';
export const TTL_MS = 2 * 60 * 1000;
export const MAX_ENTRIES = 20_000;

/** A client key: 8–64 characters of letters, digits, '-' or '_' (a UUID fits). Anything else is ignored. */
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export function idempotencyKeyOf(header: unknown): string | null {
  return typeof header === 'string' && KEY_PATTERN.test(header) ? header : null;
}

class ChargeRecord {
  // Map keeps insertion order, so the first entry is the oldest.
  private readonly entries = new Map<string, number>();

  private id(uid: string, key: string): string {
    return `${uid}\u0000${key}`;
  }

  private prune(now: number): void {
    for (const [id, expires] of this.entries) {
      if (expires > now && this.entries.size <= MAX_ENTRIES) break;
      this.entries.delete(id);
    }
  }

  /** True when this user already sent this key within the TTL (and it was not refunded). */
  seen(uid: string, key: string, now = Date.now()): boolean {
    const expires = this.entries.get(this.id(uid, key));
    return expires !== undefined && expires > now;
  }

  /** Remember a charged request. */
  charged(uid: string, key: string, now = Date.now()): void {
    const id = this.id(uid, key);
    this.entries.delete(id);
    this.entries.set(id, now + TTL_MS);
    this.prune(now);
  }

  /** The charged request failed and was refunded: a repeat must be charged. */
  refunded(uid: string, key: string): void {
    this.entries.delete(this.id(uid, key));
  }

  size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
  }
}

export const chargeRecord = new ChargeRecord();
