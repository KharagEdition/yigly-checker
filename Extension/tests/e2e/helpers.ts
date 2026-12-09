import type { BrowserContext, Page, Worker } from "@playwright/test";
import { PAGES } from "./fixtures";

export interface Logged {
  path: string;
  method?: string;
  body: Record<string, unknown> | null;
  authorization?: string | null;
  requestId?: string | null;
}
export const log = async () => (await (await fetch(`${PAGES}/__log`)).json()) as Logged[];
export const calls = async (path: string) => (await log()).filter((c) => c.path === path);

/** The website sign-in tab the popup opens (src/bg/signin.ts startSignIn). */
export const SIGNIN_PAGE = /\/extension-signin\?state=/;

/**
 * Runs `action` and returns the tab it opened, picked by its URL. Never wait for "the next page":
 * on a fresh profile the worker also opens welcome.html (onInstalled), a few ms after the test
 * starts. Usually that tab is already open before a test waits for one; under CPU load (the full
 * gate) it arrives later and a plain waitForEvent("page") returns it instead of the tab the action
 * opened. Playwright emits "page" once a tab has its first URL, so the predicate sees the real one.
 */
export async function openedTab(context: BrowserContext, url: RegExp, action: () => Promise<unknown>): Promise<Page> {
  const opened = context.waitForEvent("page", { predicate: (p) => url.test(p.url()) });
  await action();
  return opened;
}

type Chrome = typeof chrome;
const chromeOf = () => (globalThis as unknown as { chrome: Chrome }).chrome;

/** Seeds a signed-in account the way the worker stores it (src/bg/tokens.ts, src/bg/vault.ts). */
export async function signIn(worker: Worker) {
  await worker.evaluate(async () => {
    const c = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    await c.storage.session.set({ "auth.accessToken": "access-1" });
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("yigly", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("vault");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction("vault", "readwrite");
        tx.objectStore("vault").put("refresh-1", "auth.refreshToken");
        tx.objectStore("vault").put({ uid: "u1", email: "tester@example.com", name: "Tester" }, "auth.user");
        tx.oncomplete = () => {
          req.result.close();
          resolve();
        };
      };
    });
  });
}

/** Writes the settings object (src/settings.ts) as the popup and options page do. */
export async function setSettings(worker: Worker, settings: Record<string, unknown>) {
  await worker.evaluate(async (s) => {
    await (globalThis as unknown as { chrome: typeof chrome }).chrome.storage.local.set({ settings: s });
  }, settings);
}

export async function getSettings(worker: Worker): Promise<Record<string, unknown> | undefined> {
  return worker.evaluate(async () => (await (globalThis as unknown as { chrome: typeof chrome }).chrome.storage.local.get("settings")).settings as Record<string, unknown> | undefined);
}

export const overlay = (page: Page) => page.locator("yigly-overlay");
export const pill = (page: Page) => overlay(page).locator(".pill");
export const marks = (page: Page) => overlay(page).locator(".mark");
/**
 * The top of the first underline, found and measured in one synchronous page script, or null when
 * there is none. Use it with expect.poll while underlines move: an underline's element is replaced when
 * it moves (its key holds its position), so a find-then-measure in two steps (boundingBox, or
 * locator.evaluate) can measure the old, detached element and get null or 0 (EXT-11 flake).
 */
export const firstMarkTop = (page: Page) =>
  page.evaluate(() => {
    const m = document.querySelector("yigly-overlay")?.shadowRoot?.querySelector(".mark");
    return m?.isConnected ? m.getBoundingClientRect().y : null;
  });
export const panel = (page: Page) => overlay(page).locator(".panel");
export { chromeOf };
