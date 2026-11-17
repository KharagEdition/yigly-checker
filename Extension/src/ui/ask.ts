// Extension pages and the content script ask the service worker through named actions only.
import { browser } from "wxt/browser";
import type { WorkerRequest, WorkerResult } from "../bg/wire";

export type Ask = <T>(req: WorkerRequest) => Promise<WorkerResult<T>>;

export const ask: Ask = async <T,>(req: WorkerRequest) => {
  try {
    const reply = (await browser.runtime.sendMessage(req)) as WorkerResult<T> | undefined;
    return reply ?? { ok: false, error: { kind: "network" } };
  } catch {
    // The worker was restarting or the extension was updated under this page.
    return { ok: false, error: { kind: "network" } };
  }
};
