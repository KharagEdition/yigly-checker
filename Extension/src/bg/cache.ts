// Result cache for the worker (plan §5.3). Memory only (the worker forgets it when Chrome stops it).
// Key: SHA-256 of endpoint + body, so no raw text is used as a key. Cleared on sign-out.

export class ResultCache<T> {
  private readonly map = new Map<string, { at: number; value: T }>();

  constructor(
    private readonly max = 50,
    private readonly ttlMs = 10 * 60_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  static async key(endpoint: string, body: unknown): Promise<string> {
    const bytes = new TextEncoder().encode(`${endpoint}\n${JSON.stringify(body)}`);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  get(key: string): T | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (this.now() - hit.at > this.ttlMs) {
      this.map.delete(key);
      return undefined;
    }
    // Most recently used goes last.
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }

  set(key: string, value: T): void {
    this.map.delete(key);
    this.map.set(key, { at: this.now(), value });
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  clear(): void {
    this.map.clear();
  }

  get size(): number {
    return this.map.size;
  }
}

/** Plan §6.5: at most `limit` checks per minute overall, so one tab cannot burn the user's rate limit. */
export class MinuteLimiter {
  private stamps: number[] = [];

  constructor(
    private readonly limit = 10,
    private readonly now: () => number = () => Date.now(),
  ) {}

  tryTake(): boolean {
    const t = this.now();
    this.stamps = this.stamps.filter((s) => t - s < 60_000);
    if (this.stamps.length >= this.limit) return false;
    this.stamps.push(t);
    return true;
  }
}
