// Calls into the Rust core, and the live view every window listens to.

import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Locale, UiLanguage } from "./i18n";
import type { DictionaryView, OfferAnswer, PopupView, ResearchConsent, SelectionTab, Settings, SuggestionReport, UserInfo, Versions, View } from "./types";

/** The core's app_info: version, backend, and the OS ("windows" | "macos" | "linux"; lib/os.ts). */
export interface AppBuildInfo {
  version: string;
  apiBaseUrl: string;
  devSignin: boolean;
  os?: string;
}

export const ipc = {
  view: () => invoke<View>("get_view"),
  pillClicked: () => invoke<void>("pill_clicked"),
  pillDragStarted: () => invoke<void>("pill_drag_started"),
  rewrite: (tone: string, fresh = false) => invoke<Versions>("rewrite", { tone, fresh }),
  humanize: (voice: string) => invoke<Versions>("humanize", { voice }),
  translate: (source: string, target: string) => invoke<Versions>("translate", { source, target }),
  useVersion: (text: string, source: string) => invoke<void>("use_version", { text, source }),
  copyText: (text: string) => invoke<void>("copy_text", { text }),
  resetPill: () => invoke<void>("reset_pill"),
  account: () => invoke<{ plan?: string | null; tier?: string | null; unlimited?: boolean | null }>("account"),
  researchConsent: () => invoke<ResearchConsent>("get_research_consent"),
  setResearchConsent: (on: boolean) => invoke<ResearchConsent>("set_research_consent", { on }),
  openLink: (which: "website" | "account" | "privacy" | "terms" | "support" | "pricing") => invoke<void>("open_link", { which }),
  showAllSuggestions: () => invoke<void>("show_all_suggestions"),
  closeCard: () => invoke<void>("close_card"),
  setCardHeight: (height: number) => invoke<void>("set_card_height", { height }),
  setCardFocusable: (focusable: boolean) => invoke<void>("set_card_focusable", { focusable }),
  /** The language search takes the keyboard (the card and the popup are never focusable otherwise). */
  setKeyboard: (window: "card" | "popup", on: boolean) => invoke<void>("set_keyboard", { window, on }),
  accept: (id: number, choice?: string) => invoke<void>("accept", { id, choice: choice ?? null }),
  acceptAll: () => invoke<void>("accept_all"),
  undo: () => invoke<void>("undo"),
  redo: () => invoke<void>("redo"),
  dismiss: (id: number) => invoke<void>("dismiss", { id }),
  wrongSuggestion: (id: number) => invoke<void>("wrong_suggestion", { id }),
  // Personal dictionary. A refusal is a problem code (lib/dictionary.ts says it as a sentence).
  dictionaryList: () => invoke<DictionaryView>("dictionary_list"),
  dictionaryAdd: (word: string) => invoke<string>("dictionary_add", { word }),
  dictionaryRemove: (word: string) => invoke<boolean>("dictionary_remove", { word }),
  dictionaryOfferAnswer: (word: string, answer: OfferAnswer) => invoke<string | null>("dictionary_offer_answer", { word, answer }),
  recheck: () => invoke<void>("recheck"),
  suggestionReport: () => invoke<SuggestionReport[]>("suggestion_report"),
  sendFeedback: (payload: Record<string, unknown>) => invoke<string | null>("send_feedback", { payload }),
  settings: () => invoke<Settings>("get_settings"),
  setAutoCheck: (on: boolean) => invoke<void>("set_auto_check", { on }),
  setEnabled: (on: boolean) => invoke<void>("set_enabled", { on }),
  setAppEnabled: (id: string, on: boolean) => invoke<void>("set_app_enabled", { id, on }),
  appInfo: () => invoke<AppBuildInfo>("app_info"),
  signIn: () => invoke<UserInfo>("sign_in"),
  devSignIn: () => invoke<UserInfo>("dev_sign_in"),
  signOut: () => invoke<void>("sign_out"),
  quota: () => invoke<Record<string, unknown>>("quota"),
  openSettings: () => invoke<void>("open_settings"),
  // macOS Accessibility permission (the permission window)
  accessibilityStatus: () => invoke<boolean>("accessibility_status"),
  openAccessibilitySettings: () => invoke<void>("open_accessibility_settings"),
  permissionDone: () => invoke<void>("permission_done"),
  permissionLater: () => invoke<void>("permission_later"),
  // Selection assist
  selectionView: () => invoke<PopupView>("get_selection_view"),
  selectionOpen: () => invoke<void>("selection_open"),
  selectionClose: () => invoke<void>("selection_close"),
  selectionTab: (tab: SelectionTab) => invoke<void>("selection_tab", { tab }),
  selectionFix: () => invoke<void>("selection_fix"),
  selectionRun: (tab: SelectionTab, option: string, fresh = false) => invoke<void>("selection_run", { tab, option, fresh }),
  selectionAccept: (id: number, choice?: string) => invoke<void>("selection_accept", { id, choice: choice ?? null }),
  selectionAcceptAll: () => invoke<void>("selection_accept_all"),
  selectionReplace: (tab: SelectionTab, index: number) => invoke<void>("selection_replace", { tab, index }),
  selectionDismiss: (id: number) => invoke<void>("selection_dismiss", { id }),
  selectionUndo: () => invoke<void>("selection_undo"),
  setPopupHeight: (height: number) => invoke<void>("set_popup_height", { height }),
  /** The app's language: the setting ("auto" follows Windows) and what it resolves to. */
  uiLanguage: () => invoke<{ setting: UiLanguage; locale: Locale }>("get_ui_language"),
  setUiLanguage: (value: UiLanguage) => invoke<void>("set_ui_language", { value }),
  setCloseSelectionPopupOnOutsideClick: (on: boolean) => invoke<void>("set_close_selection_popup_on_outside_click", { on }),
};

/** Calls `on` with the app's language whenever it changes (the `ui_language` event); returns the unsubscribe. */
export function onUiLanguage(on: (locale: Locale) => void): () => void {
  const off = listen<Locale>("ui_language", (e) => on(e.payload));
  return () => void off.then((f) => f());
}

/** The selection popup's view, kept current from the `selection` event. */
export function useSelectionView(): PopupView | null {
  const [view, setView] = useState<PopupView | null>(null);
  useEffect(() => {
    let alive = true;
    ipc.selectionView().then((v) => alive && setView(v)).catch(() => {});
    const off = listen<PopupView>("selection", (e) => setView(e.payload));
    return () => {
      alive = false;
      off.then((f) => f());
    };
  }, []);
  return view;
}

/** The assistant's view, kept current from the `assistant` event. */
export function useView(): View | null {
  const [view, setView] = useState<View | null>(null);
  useEffect(() => {
    let alive = true;
    ipc.view().then((v) => alive && setView(v)).catch(() => {});
    const off = listen<View>("assistant", (e) => setView(e.payload));
    return () => {
      alive = false;
      off.then((f) => f());
    };
  }, []);
  return view;
}

export function useSettings(): [Settings | null, (s: Settings) => void] {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    ipc.settings().then(setSettings).catch(() => {});
    const off = listen<Settings>("settings", (e) => setSettings(e.payload));
    return () => {
      off.then((f) => f());
    };
  }, []);
  return [settings, setSettings];
}

/** The personal dictionary, read again whenever the core says it changed (Settings only). */
export function useDictionary(): DictionaryView | null {
  const [list, setList] = useState<DictionaryView | null>(null);
  useEffect(() => {
    let alive = true;
    const read = () =>
      ipc
        .dictionaryList()
        .then((d) => alive && setList(d))
        .catch(() => {});
    void read();
    const off = listen("dictionary_changed", () => void read());
    return () => {
      alive = false;
      off.then((f) => f());
    };
  }, []);
  return list;
}

/** An error from a command as a sentence. */
export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return "Something went wrong. Try again.";
}
