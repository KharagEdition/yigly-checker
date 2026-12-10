// What the on-device model was asked and answered goes to the server (POST /v1/device-ai/results), so it
// is stored like the server's own AI checks: analytics for everyone, training only for users who gave
// research consent (decided on the server, docs/engineering/DEVICE-AI-RESULTS.md).
//
// Signed in only. Online: sent at once. Offline (or the send failed): kept in this browser, for this
// account only, and sent when the browser is back online or on the next check. Kept at most
// MAX_QUEUE items and MAX_AGE_MS; cleared on sign-out (lib/local-user-data.ts USER_TEXT_KEYS).

/** One check, in the server's contract (backend device-ai.schema.ts). */
export interface DeviceAiItem {
  text: string;
  language: "en";
  model: string;
  engine: string;
  promptVersion: string;
  fieldId: string;
  trigger: "pause" | "button" | "leave" | "open";
  fixedText: string | null;
  corrections: Array<{ start: number; end: number; original: string; replacement: string; errorType: string }>;
  latencyMs: number;
  checkedAt: string;
}

export interface DeviceAiBatch {
  platform: "web";
  appVersion?: string;
  items: DeviceAiItem[];
}

export const QUEUE_KEY = "yigly.deviceAiQueue";
export const MAX_QUEUE = 200;
export const MAX_PER_REQUEST = 20;
/** As the server's DEVICE_AI_LIMITS.maxAgeMs: older items are refused there, so they are dropped here. */
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface Saved {
  u: string;
  items: DeviceAiItem[];
}

export interface ResultsQueueDeps {
  /** The signed-in user's id, or null. Nothing is kept or sent without one. */
  uid: () => string | null;
  send: (batch: DeviceAiBatch) => Promise<unknown>;
  isOnline?: () => boolean;
  now?: () => number;
  storage?: () => Storage | null;
  appVersion?: string;
}

/** HTTP status of a failed send, if the error has one (ApiError). */
function statusOf(err: unknown): number {
  const s = (err as { status?: unknown } | null)?.status;
  return typeof s === "number" ? s : 0;
}

export function createResultsQueue(deps: ResultsQueueDeps) {
  const now = deps.now ?? (() => Date.now());
  const isOnline = deps.isOnline ?? (() => typeof navigator === "undefined" || navigator.onLine !== false);
  const storage =
    deps.storage ??
    (() => {
      try {
        return typeof localStorage === "undefined" ? null : localStorage;
      } catch {
        return null;
      }
    });
  /** In memory when storage is blocked; the copy for this visit. */
  let memory: Saved | null = null;
  let flushing: Promise<void> | null = null;

  /** This account's waiting checks: the copy in memory, loaded from storage once (an earlier visit's). */
  function read(uid: string): DeviceAiItem[] {
    if (!memory || memory.u !== uid) {
      memory = null;
      try {
        const raw = storage()?.getItem(QUEUE_KEY);
        if (raw) memory = JSON.parse(raw) as Saved;
      } catch {
        /* unreadable: start again */
      }
    }
    const saved = memory;
    if (!saved || saved.u !== uid || !Array.isArray(saved.items)) return [];
    const t = now();
    return saved.items.filter((i) => t - Date.parse(i.checkedAt) <= MAX_AGE_MS);
  }

  function write(uid: string, items: DeviceAiItem[]): void {
    memory = { u: uid, items: items.slice(-MAX_QUEUE) };
    try {
      const s = storage();
      if (!s) return;
      if (memory.items.length) s.setItem(QUEUE_KEY, JSON.stringify(memory));
      else s.removeItem(QUEUE_KEY);
    } catch {
      /* storage full or blocked: kept in memory for this visit */
    }
  }

  /** Sends what waits, oldest first, a batch at a time. One run at a time. */
  function flush(): Promise<void> {
    if (flushing) return flushing;
    const run = async () => {
      // Bounded: at most MAX_QUEUE items a run, whatever storage does.
      for (let round = 0; round < MAX_QUEUE / MAX_PER_REQUEST; round++) {
        {
          const uid = deps.uid();
          if (!uid || !isOnline()) return;
          const items = read(uid);
          if (!items.length) return write(uid, []);
          const batch = items.slice(0, MAX_PER_REQUEST);
          try {
            await deps.send({ platform: "web", ...(deps.appVersion ? { appVersion: deps.appVersion } : {}), items: batch });
          } catch (err) {
            const status = statusOf(err);
            // Refused for what it is (bad item, too long for the plan): dropped, never retried forever.
            // Offline, signed out, rate-limited or a server error: kept for later.
            const permanent = status >= 400 && status < 500 && ![401, 403, 408, 429].includes(status);
            if (!permanent) return;
          }
          // Sent (or refused for good): removed. Another user may have signed in meanwhile.
          if (deps.uid() !== uid) return;
          const sent = new Set(batch.map((i) => i.checkedAt + i.text));
          write(uid, read(uid).filter((i) => !sent.has(i.checkedAt + i.text)));
        }
      }
    };
    // Cleared after the run, in a later microtask: a run that ends at once must not leave it set.
    const current = run().finally(() => {
      if (flushing === current) flushing = null;
    });
    flushing = current;
    return current;
  }

  /** Keeps one check and tries to send everything waiting. */
  function add(item: DeviceAiItem): Promise<void> {
    const uid = deps.uid();
    if (!uid) return Promise.resolve();
    write(uid, [...read(uid), item]);
    // A run in flight may already have read the queue: send again once it ends.
    return flushing ? flushing.then(flush) : flush();
  }

  /** Signed out or another account: nothing of the previous one is sent. */
  function forget(): void {
    memory = null;
    try {
      storage()?.removeItem(QUEUE_KEY);
    } catch {
      /* nothing kept */
    }
  }

  return { add, flush, forget, pending: () => (deps.uid() ? read(deps.uid()!).length : 0) };
}

export type ResultsQueue = ReturnType<typeof createResultsQueue>;
