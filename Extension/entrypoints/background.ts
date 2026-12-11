// Service worker. The only part of the extension that talks to the backend (plan §5.2).
import { browser } from "wxt/browser";
import { createBinaryModuleFromUrl, Dialect, LocalLinter } from "harper.js";
import { ApiClient } from "../src/bg/api";
import { himalayanWords } from "../../shared/basic-check/words";
import { basicCheck, lazyLinter } from "../src/bg/basic";
import { handleExternal, startSignIn } from "../src/bg/signin";
import { tokens } from "../src/bg/tokens";
import { allowedSender, parseWorkerRequest } from "../src/bg/wire";
import { createWorker, toBase64 } from "../src/bg/worker";
import { createDictionary, withUserWords } from "../src/bg/dictionary";
import { createExtensionUploader } from "../src/bg/rules-upload";

const FONT_PATH = "/fonts/NotoSerifTibetan-tibetan.woff2";
/** Harper's WebAssembly, copied into the package at build time (wxt.config.ts). */
const HARPER_WASM_PATH = "/harper/harper_wasm_bg.wasm";

export default defineBackground(() => {
  const api = new ApiClient(__YIGLY_API_BASE__, tokens);
  // The personal dictionary: kept in storage.local, synced with the account by this worker only.
  // Not read from the account when the worker starts (an MV3 worker starts many times a day, and
  // a selection or a page visit must send nothing): on sign-in, before a check when the copy is
  // older than 10 minutes, and when the options page opens.
  const dictionary = createDictionary({ area: browser.storage.local, api, store: tokens });
  let fontB64: Promise<string> | null = null;
  // British English: closer to how our users write than American (research run, 2026-11-18).
  const linter = lazyLinter(async () => {
    const harper = new LocalLinter({ binary: createBinaryModuleFromUrl((browser.runtime.getURL as (path: string) => string)(HARPER_WASM_PATH), "full"), dialect: Dialect.British });
    await harper.setup();
    // Tibetan and Himalayan names, places and foods are real words, not spelling mistakes.
    await harper.importWords(himalayanWords());
    // The user's own words too, brought up to date before each lint (they change in any tab).
    const userWords = withUserWords(harper, () => dictionary.words());
    return {
      lint: async (text: string) => {
        await userWords().catch(() => undefined); // basicCheck's filter still keeps the words
        return harper.lint(text, { language: "plaintext" });
      },
    };
  });
  const appVersion = browser.runtime.getManifest().version;
  // Signed in and online: the final text the basic check read, with its results, for the rules-vs-AI
  // comparison (bg/rules-upload.ts). Offline nothing is sent and nothing is queued.
  const rulesUpload = createExtensionUploader({ api, store: tokens, appVersion, isOnline: () => self.navigator.onLine });
  const worker = createWorker({
    api,
    store: tokens,
    dictionary,
    startSignIn: () => startSignIn(__YIGLY_WEBSITE__),
    appVersion,
    rulesUpload,
    basic: async (text) => basicCheck(linter, text, await dictionary.words()),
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
    // An incognito tab's text is never uploaded (bg/rules-upload.ts).
    void worker.handle(req, { incognito: sender.tab?.incognito === true }).then(sendResponse, () => sendResponse({ ok: false, error: { kind: "server" } }));
    return true; // async reply
  });

  // The website's /extension-signin page (externally_connectable allows only the website's origins).
  browser.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
    void handleExternal(message, sender, __YIGLY_SIGNIN_ORIGINS__, async (firebaseToken) => (await api.login(firebaseToken)).ok).then(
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
