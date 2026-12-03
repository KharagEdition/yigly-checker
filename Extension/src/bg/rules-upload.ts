// Rules results upload for the extension (shared/basic-check/rules-upload.ts has the contract):
// when the user is signed in and online, the FINAL text the basic check read on this device, with
// its rule results, goes to POST /v1/rules/results so it can be compared with the AI's results.
// Offline or signed out nothing is stored and nothing is queued.
//
// Lives in the service worker: it is the only part that holds the token, and every basic check runs
// here. The content script names its field with an opaque id (a random per-page id plus a counter,
// never the URL, the host or the field's name) and tells the worker when the field's text is final:
//   - after each basic check run → update()          (the worker, `basic` with a fieldId)
//   - an AI check of the field starts → 'ai_check'   (the worker, `check` with a fieldId)
//   - the field loses focus, another field takes it, the tab is hidden → 'blur'
//   - the user accepts a fix → 'accept';  the card is closed → 'close'   (`rulesSettle` messages)
// Never uploaded, the pending text dropped instead:
//   - Yigly paused or turned off for the site → forget()  (`rulesForget`)
//   - any sign-in or sign-out → forget() of every field (a settle already waiting is dropped too)
//   - incognito tabs: the worker ignores their field id and the content script sends none
//
// MV3: Chrome stops an idle service worker after about 30 s. The 12 s idle timer normally fires
// (every message restarts that 30 s), but a worker stopped before then loses the pending text with
// its memory. That is accepted: it matches "never queue", and blur / AI check / accept / close are
// the main paths and send at once.

import {
  createRulesUploader,
  type RulesUploadBatch,
  type RulesUploader,
  type UploadTrigger,
} from "../../../shared/basic-check/rules-upload";
import type { BasicAnswer } from "../../../shared/basic-check/basic";
import { ENDPOINTS, type ApiClient } from "./api";
import { MinuteLimiter } from "./cache";
import type { TokenStore } from "./tokens";

/** Upload requests per minute at most; more are dropped (never queued). Bounds a misbehaving tab. */
export const RULES_UPLOADS_PER_MINUTE = 20;

export interface ExtensionUploaderDeps {
  api: Pick<ApiClient, "call">;
  store: Pick<TokenStore, "access" | "refresh" | "onChange">;
  appVersion?: string;
  /** navigator.onLine at the moment of sending. */
  isOnline?: () => boolean;
  idleMs?: number;
  limiter?: MinuteLimiter;
}

export interface ExtensionUploader {
  /** The basic check just read `text` in field `fieldId` with this answer. */
  update(fieldId: string, text: string, answer: unknown): void;
  /** The field's text is final now. Resolves to the number of paragraphs sent. */
  settle(fieldId: string, trigger: UploadTrigger): Promise<number>;
  /** Drops the field's pending text, not sent (paused, site turned off). */
  forget(fieldId: string): void;
  /** Tests. */
  readonly inner: RulesUploader;
}

export function createExtensionUploader(deps: ExtensionUploaderDeps): ExtensionUploader {
  const limiter = deps.limiter ?? new MinuteLimiter(RULES_UPLOADS_PER_MINUTE);
  const isOnline = deps.isOnline ?? (() => (globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine !== false);
  // What the worker last read about the account (the uploader asks synchronously). Read again on
  // every update and settle; set on every sign-in and sign-out.
  let signedIn = false;
  // Bumped on every account change. A text taken under one generation is never sent under another:
  // a settle waiting for the token read, or a later chunk of a long text, is dropped.
  let generation = 0;
  // The generation each field's text was taken in (set when its first chunk is sent, which happens
  // in the same tick as the take; see createRulesUploader's sendField).
  const takenIn = new Map<string, number>();
  let takeGen: number | null = null;
  const readSignedIn = async (): Promise<void> => {
    try {
      signedIn = Boolean((await deps.store.refresh()) || (await deps.store.access()));
    } catch {
      signedIn = false;
    }
  };

  const inner = createRulesUploader({
    platform: "extension",
    appVersion: deps.appVersion,
    isOnline,
    isSignedIn: () => {
      // Called as a field's text is taken, right before its first chunk is sent (same tick).
      takeGen = generation;
      queueMicrotask(() => (takeGen = null));
      return signedIn;
    },
    idleMs: deps.idleMs,
    send: async (batch: RulesUploadBatch) => {
      const fieldId = batch.items[0]?.fieldId ?? "";
      if (takeGen !== null) {
        takenIn.set(fieldId, takeGen);
        takeGen = null;
      }
      // The account changed since this text was taken: dropped.
      if (takenIn.get(fieldId) !== generation) return;
      if (!limiter.tryTake()) return; // dropped, no queue
      // Same API base, headers and token handling as the check-v2 calls. Errors are ignored.
      await deps.api.call(ENDPOINTS.rulesResults, "POST", batch);
    },
  });

  // Every account change: drop pending text and the memory of what was sent, so nothing typed under
  // one account is sent under another.
  deps.store.onChange((now) => {
    generation++;
    signedIn = now;
    takenIn.clear();
    inner.forget();
  });

  return {
    update(fieldId, text, answer) {
      void readSignedIn();
      inner.update(fieldId, text, isAnswer(answer) ? answer : null);
    },
    async settle(fieldId, trigger) {
      const gen = generation;
      await readSignedIn();
      // Signed out or into another account while the token was read: the text was forgotten with
      // the old account; nothing is sent under the new one.
      if (gen !== generation) return 0;
      return inner.settle(fieldId, trigger);
    },
    forget(fieldId) {
      takenIn.delete(fieldId);
      inner.forget(fieldId);
    },
    inner,
  };
}

/** The basic check's answer as the uploader reads it (original + corrections). */
function isAnswer(v: unknown): v is BasicAnswer {
  if (!v || typeof v !== "object") return false;
  const a = v as { original?: unknown; corrections?: unknown };
  return typeof a.original === "string" && Array.isArray(a.corrections);
}
