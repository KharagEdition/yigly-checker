// The service worker's message handlers, kept free of entrypoint glue so they can be unit tested.

import { ApiClient, ENDPOINTS } from "./api";
import { MinuteLimiter, ResultCache } from "./cache";
import { tokens, type TokenStore } from "./tokens";
import type { AccountState, AssistAccess, CheckReply, QuotaWords, TextRange, Tone, Versions, Voice, WorkerRequest, WorkerResult } from "./wire";

/** Feedback goes in as `web` until the backend has an `extension` platform value (plan §10.2). */
export const FEEDBACK_PLATFORM = "web";
export const FEEDBACK_SCREEN = "browser_extension";

export interface WorkerDeps {
  api: ApiClient;
  store: TokenStore;
  openTab: (url: string) => Promise<void>;
  startSignIn: () => Promise<string>;
  /** The bundled Tibetan font as base64 (content scripts cannot read package files: overlay/font.ts). */
  loadFont?: () => Promise<string>;
  /** The basic check (bg/basic.ts): local rules, no network, no words from the plan. */
  basic?: (text: string) => Promise<unknown>;
  /** The extension's version, sent with feedback as `extension-<version>`. */
  appVersion?: string;
  cache?: ResultCache<CheckReply>;
  limiter?: MinuteLimiter;
  feedbackLimiter?: MinuteLimiter;
  newRequestId?: () => string;
  /** Milliseconds clock for the remembered plan; injectable for tests. */
  now?: () => number;
}

/** How long the worker trusts what it last heard about the plan (memory only). */
export const ACCESS_TTL_MS = 10 * 60_000;

interface Quota {
  plan?: string;
  /** "paid" for Premium, a group that grants it, or a tester/admin role (tier.middleware.ts). */
  tier?: string;
  words?: QuotaWords;
}

/** Premium as the server's gate sees it: the `paid` feature tier (or, from an older server, the plan name). */
export function premiumOf(q: Quota | undefined): boolean | null {
  if (!q) return null;
  if (typeof q.tier === "string") return q.tier === "paid";
  if (typeof q.plan === "string") return q.plan === "premium" || q.plan === "paid";
  return null;
}

export function createWorker(deps: WorkerDeps) {
  const cache = deps.cache ?? new ResultCache<CheckReply>();
  // Checks, rewrites and translations share one budget: each is an AI call on the user's quota.
  const limiter = deps.limiter ?? new MinuteLimiter();
  const feedbackLimiter = deps.feedbackLimiter ?? new MinuteLimiter(10);
  const newRequestId = deps.newRequestId ?? (() => crypto.randomUUID());
  // Results belong to the account that asked: drop them on every sign-in and sign-out, including
  // a sign-out the server forced (a refused refresh or a 401 clears the tokens).
  const now = deps.now ?? Date.now;
  // What the worker last heard about the plan: answers selection assist's "Premium?" without a
  // request. Memory only; forgotten on every account change.
  let access: { premium: boolean; at: number } | null = null;
  const remember = (premium: boolean | null) => {
    access = premium === null ? null : { premium, at: now() };
  };
  deps.store.onChange(() => {
    cache.clear();
    access = null;
  });

  /** A Premium-only call was refused: the plan changed and nobody told us (SELECTION-ASSIST.md §1.3). */
  function noteRefusal<T>(res: WorkerResult<T>): WorkerResult<T> {
    if (!res.ok && res.error.kind === "premium_required") remember(false);
    return res;
  }

  /**
   * A grammar check. With `selection` it is a ranged check (selection assist, Premium): the
   * range is part of the request body, so it is part of the cache key too, and the same text
   * with another range (or none) is never answered from this entry.
   */
  async function check(text: string, selection?: TextRange): Promise<WorkerResult<CheckReply>> {
    const body: Record<string, unknown> = { text, language: "auto" };
    if (selection) body.selection = { start: selection.start, end: selection.end };
    // A whole-text check may get the server's rules answer when the AI is down (marked fallback:
    // "rules", shown like the basic check). Never for a ranged check. Set before the cache key, so
    // an old entry made without it is not reused.
    else body.allowRulesFallback = true;
    const key = await ResultCache.key(ENDPOINTS.check, body);
    const hit = cache.get(key);
    if (hit !== undefined) return { ok: true, data: hit };
    if (!limiter.tryTake()) return { ok: false, error: { kind: "rate_limited" } };
    const requestId = newRequestId();
    const res = await deps.api.call<unknown>(ENDPOINTS.check, "POST", body, requestId);
    if (!res.ok) return noteRefusal(res);
    if (selection) remember(true);
    const reply = { answer: res.data, requestId };
    // A rules-only answer (the AI was down) is not kept: the next check should ask the AI again.
    if ((res.data as { fallback?: unknown } | null)?.fallback !== "rules") cache.set(key, reply);
    return { ok: true, data: reply };
  }

  /** Rewrite: up to three versions in a style (POST /v1/tone/adjust, as Desktop). */
  async function rewrite(text: string, tone: Tone, fresh: boolean): Promise<WorkerResult<Versions>> {
    if (!limiter.tryTake()) return { ok: false, error: { kind: "rate_limited" } };
    const requestId = newRequestId();
    const res = await deps.api.call<{ variations?: unknown }>(ENDPOINTS.rewrite, "POST", { text, tone, language: "auto", variations: 3, fresh }, requestId);
    if (!res.ok) return res;
    const versions = Array.isArray(res.data.variations) ? res.data.variations.filter((v): v is string => typeof v === "string" && v.trim().length > 0).slice(0, 5) : [];
    if (versions.length === 0) return { ok: false, error: { kind: "server" } };
    return { ok: true, data: { versions, requestId } };
  }

  /** Translate the text from its own language (POST /v1/translation/translate). */
  async function translate(text: string, target: string): Promise<WorkerResult<Versions>> {
    if (!limiter.tryTake()) return { ok: false, error: { kind: "rate_limited" } };
    const requestId = newRequestId();
    const res = await deps.api.call<{ translated?: unknown }>(ENDPOINTS.translate, "POST", { text, sourceLang: "auto", targetLang: target }, requestId);
    if (!res.ok) return res;
    const out = res.data.translated;
    if (typeof out !== "string" || !out.trim()) return { ok: false, error: { kind: "server" } };
    return { ok: true, data: { versions: [out], requestId } };
  }

  /** Humanize (Premium on the server: POST /v1/humanize). One version, as the website shows it. */
  async function humanize(text: string, voice: Voice): Promise<WorkerResult<Versions>> {
    if (!limiter.tryTake()) return { ok: false, error: { kind: "rate_limited" } };
    const requestId = newRequestId();
    const res = noteRefusal(await deps.api.call<{ humanized?: unknown }>(ENDPOINTS.humanize, "POST", { text, voice, language: "auto" }, requestId));
    if (!res.ok) return res;
    remember(true);
    const out = res.data.humanized;
    if (typeof out !== "string" || !out.trim()) return { ok: false, error: { kind: "server" } };
    return { ok: true, data: { versions: [out], requestId } };
  }

  /**
   * Whether selection assist is open to this account. Without `fetch` only what the worker already
   * knows (no request); with it, the plan is read from GET /v1/user/quota when not known (no text
   * is sent). The content script learns a yes or no, never the plan's name or the account.
   */
  async function assistAccess(fetchIt: boolean): Promise<WorkerResult<AssistAccess>> {
    if (access && now() - access.at > ACCESS_TTL_MS) access = null;
    if (access || !fetchIt) return { ok: true, data: { premium: access?.premium ?? null } };
    if (!(await deps.store.refresh()) && !(await deps.store.access())) return { ok: false, error: { kind: "signed_out" } };
    // A plan that stays unknown (quota failing) is not remembered, so bound how often it is asked.
    if (!limiter.tryTake()) return { ok: true, data: { premium: null } };
    const q = await deps.api.call<{ quota?: Quota }>(ENDPOINTS.quota, "GET");
    if (!q.ok) return q.error.kind === "signed_out" ? q : { ok: true, data: { premium: null } };
    const premium = premiumOf(q.data.quota);
    remember(premium);
    return { ok: true, data: { premium } };
  }

  async function feedback(payload: Record<string, unknown>): Promise<WorkerResult<null>> {
    if (!feedbackLimiter.tryTake()) return { ok: false, error: { kind: "rate_limited" } };
    const body: Record<string, unknown> = { ...payload, platform: FEEDBACK_PLATFORM, screen: FEEDBACK_SCREEN };
    if (deps.appVersion) body.appVersion = `extension-${deps.appVersion}`.slice(0, 30);
    const res = await deps.api.call<unknown>(ENDPOINTS.feedback, "POST", body);
    return res.ok ? { ok: true, data: null } : res;
  }

  async function account(): Promise<WorkerResult<AccountState>> {
    const user = await deps.store.user();
    if (!user || !(await deps.store.refresh())) return { ok: true, data: { signedIn: false } };
    const q = await deps.api.call<{ quota?: Quota }>(ENDPOINTS.quota, "GET");
    if (!q.ok) {
      if (q.error.kind === "signed_out") return { ok: true, data: { signedIn: false } };
      return { ok: true, data: { signedIn: true, user } };
    }
    remember(premiumOf(q.data.quota));
    return { ok: true, data: { signedIn: true, user, plan: q.data.quota?.plan, words: q.data.quota?.words } };
  }

  async function handle(req: WorkerRequest): Promise<WorkerResult<unknown>> {
    switch (req.action) {
      case "check":
        return check(req.text, req.selection);
      case "humanize":
        return humanize(req.text, req.voice);
      case "assistAccess":
        return assistAccess(req.fetch);
      case "basic":
        if (!deps.basic) return { ok: false, error: { kind: "bad_request" } };
        try {
          return { ok: true, data: await deps.basic(req.text) };
        } catch {
          return { ok: false, error: { kind: "server" } };
        }
      case "getAccount":
        return account();
      case "signIn":
        await deps.openTab(await deps.startSignIn());
        return { ok: true, data: null };
      case "signOut":
        await deps.api.logout();
        cache.clear();
        access = null;
        return { ok: true, data: null };
      case "rewrite":
        return rewrite(req.text, req.tone, req.fresh);
      case "translate":
        return translate(req.text, req.target);
      case "feedback":
        return feedback(req.payload);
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
