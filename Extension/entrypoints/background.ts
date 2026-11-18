// Service worker. The only part of the extension that talks to the backend (plan §5.2).
import { browser } from "wxt/browser";
import { ApiClient } from "../src/bg/api";
import { handleExternal, startSignIn } from "../src/bg/signin";
import { tokens } from "../src/bg/tokens";
import { allowedSender, parseWorkerRequest } from "../src/bg/wire";
import { createWorker, toBase64 } from "../src/bg/worker";

const FONT_PATH = "/fonts/NotoSerifTibetan-tibetan.woff2";

export default defineBackground(() => {
  const api = new ApiClient(__YIGLY_API_BASE__, tokens);
  let fontB64: Promise<string> | null = null;
  const worker = createWorker({
    api,
    store: tokens,
    startSignIn: () => startSignIn(__YIGLY_WEBSITE__),
    appVersion: browser.runtime.getManifest().version,
    openTab: async (url) => {
      await browser.tabs.create({ url });
    },
    loadFont: async () => {
      fontB64 ??= fetch(browser.runtime.getURL(FONT_PATH)).then(async (r) => {
        if (!r.ok) throw new Error("font missing");
        return toBase64(new Uint8Array(await r.arrayBuffer()));
      });
      fontB64.catch(() => (fontB64 = null));
      return fontB64;
    },
  });

  // Our own content scripts and pages. Messages from anywhere else are ignored.
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id) return false;
    const req = parseWorkerRequest(message);
    if (!req || !allowedSender(req, sender, browser.runtime.getURL("/"))) {
      sendResponse({ ok: false, error: { kind: "bad_request" } });
      return false;
    }
    void worker.handle(req).then(sendResponse, () => sendResponse({ ok: false, error: { kind: "server" } }));
    return true; // async reply
  });

  // The website's /extension-signin page (externally_connectable allows only that origin).
  browser.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
    void handleExternal(message, sender, __YIGLY_WEBSITE__, async (firebaseToken) => (await api.login(firebaseToken)).ok).then(
      // A sign-in clears the result cache through tokens.onChange (worker.ts).
      (reply) => sendResponse(reply),
      () => sendResponse({ ok: false }),
    );
    return true;
  });

  browser.runtime.onInstalled.addListener((details) => {
    if (details.reason === "install") void browser.tabs.create({ url: browser.runtime.getURL("/welcome.html") });
  });
});
