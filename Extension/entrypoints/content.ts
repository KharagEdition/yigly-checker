// Content script (plan §5.1): field detection, pill, underlines, card. Runs in every frame, because
// many editors live in iframes. Never holds a token; asks the worker through named actions only.
import { browser } from "wxt/browser";
import { AUTH_SIGNAL, parseAuthSignal } from "../src/bg/wire";
import { Controller } from "../src/content/controller";
import { siteInfo, SITE_QUERY } from "../src/content/site";
import { resolveLang, setLang } from "../src/i18n";
import { createSettingsStore, DEFAULT_SETTINGS, type Settings } from "../src/settings";
import { ask } from "../src/ui/ask";
import { createDictionaryReader, type DictionaryView } from "../src/dictionary";
import { emptyDismissals } from "../../shared/basic-check/dictionary";

export default defineContentScript({
  matches: ["https://*/*", "http://*/*"],
  allFrames: true,
  // Rich editors in about:blank / srcdoc iframes (designMode): run there too. frameBlocked judges
  // such a frame by the pages it is inside (audit EXT-6).
  matchAboutBlank: true,
  matchOriginAsFallback: true,
  runAt: "document_idle",
  async main() {
    const store = createSettingsStore(browser.storage.local, browser.storage.onChanged);
    let settings: Settings = DEFAULT_SETTINGS;
    try {
      settings = await store.get();
    } catch {
      // Storage unavailable: defaults (auto-check off).
    }
    setLang(resolveLang(settings.uiLang, navigator.languages));
    // The personal dictionary: read here, changed only through the worker (src/bg/dictionary.ts).
    const dictStore = createDictionaryReader(browser.storage.local, browser.storage.onChanged);
    let dict: DictionaryView = { words: [], dismissals: emptyDismissals() };
    try {
      dict = await dictStore.get();
    } catch {
      // Storage unavailable: no words.
    }
    const controller = new Controller({
      ask,
      openPlans: () => window.open(`${__YIGLY_WEBSITE__}/#pricing`, "_blank", "noopener"),
      settings: () => settings,
      dictionary: () => dict,
      // Text typed in an incognito window is never uploaded (the worker checks the tab too).
      rulesUpload: () => {
        try {
          return browser.extension?.inIncognitoContext !== true;
        } catch {
          return false;
        }
      },
      // After an update or reload the old content script loses its runtime (audit EXT-12).
      alive: () => {
        try {
          return Boolean(browser.runtime?.id);
        } catch {
          return false;
        }
      },
    });
    store.watch((next) => {
      settings = next;
      setLang(resolveLang(next.uiLang, navigator.languages));
      controller.settingsChanged();
    });
    dictStore.watch((next) => {
      dict = next;
      controller.dictionaryChanged();
    });
    controller.dictionaryChanged();
    controller.start();

    // Sign-in and sign-out anywhere in this browser (src/bg/tokens.ts writes the signal).
    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !(AUTH_SIGNAL in changes)) return;
      const signal = parseAuthSignal(changes[AUTH_SIGNAL]?.newValue);
      if (signal) controller.authChanged(signal.signedIn);
    });

    // The popup asks the top frame which site the tab is on, so it needs no "tabs" permission.
    // The host stays on this machine: it only feeds the "Check writing on <site>" switch.
    if (window === window.top) {
      browser.runtime.onMessage.addListener((message, sender) => {
        if (sender.id !== browser.runtime.id || (message as { type?: unknown } | null)?.type !== SITE_QUERY) return undefined;
        return Promise.resolve(siteInfo(location.href));
      });
    }
  },
});
