// Browser glue shared by the extension pages (popup, options, welcome).
import { browser } from "wxt/browser";
import { parseSiteInfo, SITE_QUERY, type SiteInfo } from "../content/site";
import { applyToDocument, resolveLang, setLang } from "../i18n";
import { createSettingsStore, type SettingsStore } from "../settings";

export const settingsStore: SettingsStore = createSettingsStore(browser.storage.local, browser.storage.onChanged);

/** Sets the UI language from the settings before the page renders. */
export async function initLang(): Promise<void> {
  let lang: "auto" | "en" | "bo" = "auto";
  try {
    lang = (await settingsStore.get()).uiLang;
  } catch {
    // defaults
  }
  setLang(resolveLang(lang, navigator.languages));
  applyToDocument(document);
}

/** Asks the active tab's top frame which site it is on (no "tabs" permission needed). */
export async function activeSite(): Promise<SiteInfo | null> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return null;
  try {
    return parseSiteInfo(await browser.tabs.sendMessage(tab.id, { type: SITE_QUERY }, { frameId: 0 }));
  } catch {
    return null; // no content script there: a browser page, or opened before install
  }
}

export function openOptions(): void {
  void browser.runtime.openOptionsPage();
}
