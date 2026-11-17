// Service worker. The only part of the extension that talks to the backend (plan §5.2).
import { browser } from "wxt/browser";
import { ApiClient } from "../src/bg/api";
import { handleExternal, startSignIn } from "../src/bg/signin";
import { tokens } from "../src/bg/tokens";
import { parseWorkerRequest } from "../src/bg/wire";
import { createWorker } from "../src/bg/worker";

export default defineBackground(() => {
  const api = new ApiClient(__YIGLY_API_BASE__, tokens);
  const worker = createWorker({
    api,
    store: tokens,
    startSignIn: () => startSignIn(__YIGLY_WEBSITE__),
    openTab: async (url) => {
      await browser.tabs.create({ url });
    },
  });

  // Our own content scripts and pages. Messages from anywhere else are ignored.
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id) return false;
    const req = parseWorkerRequest(message);
    if (!req) {
      sendResponse({ ok: false, error: { kind: "bad_request" } });
      return false;
    }
    void worker.handle(req).then(sendResponse, () => sendResponse({ ok: false, error: { kind: "server" } }));
    return true; // async reply
  });

  // The website's /extension-signin page (externally_connectable allows only that origin).
  browser.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
    void handleExternal(message, sender, __YIGLY_WEBSITE__, async (firebaseToken) => (await api.login(firebaseToken)).ok).then(
      (reply) => {
        if (reply.ok && (message as { type?: string }).type === "yigly-signin") worker.cache.clear();
        sendResponse(reply);
      },
      () => sendResponse({ ok: false }),
    );
    return true;
  });

  browser.runtime.onInstalled.addListener((details) => {
    if (details.reason === "install") void browser.tabs.create({ url: browser.runtime.getURL("/welcome.html") });
  });
});
