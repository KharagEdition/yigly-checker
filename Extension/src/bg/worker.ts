// The service worker's message handlers, kept free of entrypoint glue so they can be unit tested.

import { ApiClient, ENDPOINTS } from "./api";
import { MinuteLimiter, ResultCache } from "./cache";
import { tokens, type TokenStore } from "./tokens";
import type { AccountState, QuotaWords, WorkerRequest, WorkerResult } from "./wire";

export interface WorkerDeps {
  api: ApiClient;
  store: TokenStore;
  openTab: (url: string) => Promise<void>;
  startSignIn: () => Promise<string>;
  /** The bundled Tibetan font as base64 (content scripts cannot read package files: overlay/font.ts). */
  loadFont?: () => Promise<string>;
  cache?: ResultCache<unknown>;
  limiter?: MinuteLimiter;
}

export function createWorker(deps: WorkerDeps) {
  const cache = deps.cache ?? new ResultCache<unknown>();
  const limiter = deps.limiter ?? new MinuteLimiter();

  async function check(text: string): Promise<WorkerResult<unknown>> {
    const body = { text, language: "auto" };
    const key = await ResultCache.key(ENDPOINTS.check, body);
    const hit = cache.get(key);
    if (hit !== undefined) return { ok: true, data: hit };
    if (!limiter.tryTake()) return { ok: false, error: { kind: "rate_limited" } };
    const res = await deps.api.call<unknown>(ENDPOINTS.check, "POST", body);
    if (res.ok) cache.set(key, res.data);
    return res;
  }

  async function account(): Promise<WorkerResult<AccountState>> {
    const user = await deps.store.user();
    if (!user || !(await deps.store.refresh())) return { ok: true, data: { signedIn: false } };
    const q = await deps.api.call<{ quota?: { plan?: string; words?: QuotaWords } }>(ENDPOINTS.quota, "GET");
    if (!q.ok) {
      if (q.error.kind === "signed_out") return { ok: true, data: { signedIn: false } };
      return { ok: true, data: { signedIn: true, user } };
    }
    return { ok: true, data: { signedIn: true, user, plan: q.data.quota?.plan, words: q.data.quota?.words } };
  }

  async function handle(req: WorkerRequest): Promise<WorkerResult<unknown>> {
    switch (req.action) {
      case "check":
        return check(req.text);
      case "getAccount":
        return account();
      case "signIn":
        await deps.openTab(await deps.startSignIn());
        return { ok: true, data: null };
      case "signOut":
        await deps.api.logout();
        cache.clear();
        return { ok: true, data: null };
      case "font":
        if (!deps.loadFont) return { ok: false, error: { kind: "bad_request" } };
        try {
          return { ok: true, data: await deps.loadFont() };
        } catch {
          return { ok: false, error: { kind: "server" } };
        }
    }
  }

  return { handle, cache };
}

export { tokens };

/** Bytes → base64, in chunks so a large font does not overflow the call stack. */
export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
