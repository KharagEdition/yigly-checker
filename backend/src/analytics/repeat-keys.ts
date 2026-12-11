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
 *   auto_retry = false  first request this process saw with this key (usually a person's action;
 *                       also an app repeat whose first try never reached this server, e.g. lost on
 *                       the network or sent to another dyno, so read it as "not known to be a repeat")
 *   auto_retry = true   this key was already seen for the same task within TTL_MS
 *
 * PRIVACY: the key is a random id the app makes per action, not user data, and it stays in this
 * process: only the boolean reaches analytics. Bounded and short-lived like request-timings.ts.
 */
import { idempotencyKeyOf, MAX_ENTRIES, TTL_MS } from '../utils/idempotency';

/** The charge-once record's window and cap (utils/idempotency.ts), so the two never drift apart. */
export { MAX_ENTRIES, TTL_MS };

/**
 * A task is a short code (grammar, tone, try_grammar, …). `feature()` builds it from the path, so an
 * unknown `/v1/try/<anything>` path could make it as long as a URL: such a task is not remembered,
 * which keeps every entry small (the cap counts entries, not bytes).
 */
const TASK = /^[a-z0-9_-]{1,40}$/;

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
    if (!key || !TASK.test(task)) return null;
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
