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
//   - the field loses focus, another field takes it, the tab is hidden, Yigly is paused → 'blur'
//   - the user accepts a fix → 'accept';  the card is closed → 'close'   (`rulesSettle` messages)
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
  /** Tests. */
  readonly inner: RulesUploader;
}

export function createExtensionUploader(deps: ExtensionUploaderDeps): ExtensionUploader {
  const limiter = deps.limiter ?? new MinuteLimiter(RULES_UPLOADS_PER_MINUTE);
  const isOnline = deps.isOnline ?? (() => (globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine !== false);
  // What the worker last read about the account (the uploader asks synchronously). Read again on
  // every update and settle; set on every sign-in and sign-out.
  let signedIn = false;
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
    isSignedIn: () => signedIn,
    idleMs: deps.idleMs,
    send: async (batch: RulesUploadBatch) => {
      if (!limiter.tryTake()) return; // dropped, no queue
      // Same API base, headers and token handling as the check-v2 calls. Errors are ignored.
      await deps.api.call(ENDPOINTS.rulesResults, "POST", batch);
    },
  });

  // Every account change: drop pending text and the memory of what was sent, so nothing typed under
  // one account is sent under another.
  deps.store.onChange((now) => {
    signedIn = now;
    inner.forget();
  });

  return {
    update(fieldId, text, answer) {
      void readSignedIn();
      inner.update(fieldId, text, isAnswer(answer) ? answer : null);
    },
    async settle(fieldId, trigger) {
      await readSignedIn();
      return inner.settle(fieldId, trigger);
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
