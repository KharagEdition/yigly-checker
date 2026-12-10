/**
 * Tells the `api_request` analytics event whether a request is an app's own silent repeat of an
 * action (timeout plan Step 1: every app sends an `Idempotency-Key` with each AI action and the same
 * key when it repeats that action by itself after a failure or timeout).
 *
 * The staff dashboard (Analytics/, "After slow answers") needs this to tell the app's automatic
 * repeat apart from a person running the action again: both arrive as a second request for the same
 * task a few seconds later, but only the person's re-run is a behaviour signal.
 *
 *   auto_retry = null   the request had no valid Idempotency-Key (older app, script)
 *   auto_retry = false  first request seen with this key
 *   auto_retry = true   this key was already seen for the same task within TTL_MS
 *
 * PRIVACY: the key is a random id the app makes per action, not user data, and it stays in this
 * process: only the boolean reaches analytics. Bounded and short-lived like request-timings.ts.
 */
import { idempotencyKeyOf } from '../utils/idempotency';

/** Same window as the charge-once record (utils/idempotency.ts): apps repeat within seconds. */
export const TTL_MS = 2 * 60 * 1000;
export const MAX_ENTRIES = 20_000;

/** Insertion-ordered, so the first key is always the oldest. Value: when the entry expires. */
const seen = new Map<string, number>();

function prune(now: number): void {
  for (const [id, expires] of seen) {
    if (expires > now && seen.size <= MAX_ENTRIES) break;
    seen.delete(id);
  }
}

export const repeatKeys = {
  /**
   * Notes one tracked request and says whether it repeats an earlier one (see the file header).
   * `task` is the api_request `feature` (grammar, tone, try_grammar, …), so one key reused for a
   * different action is not counted as a repeat.
   */
  observe(task: string, header: unknown, now = Date.now()): boolean | null {
    const key = idempotencyKeyOf(header);
    if (!key) return null;
    const id = `${task}\u0000${key}`;
    const expires = seen.get(id);
    const repeat = expires !== undefined && expires > now;
    seen.delete(id);
    seen.set(id, now + TTL_MS);
    prune(now);
    return repeat;
  },

  _sizeForTests(): number {
    return seen.size;
  },
  _clearForTests(): void {
    seen.clear();
  },
};
