// Calls into the Rust core, and the live view every window listens to.

import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Settings, SuggestionReport, UserInfo, Versions, View } from "./types";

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
  openLink:(which: "website" | "privacy" | "terms" | "support") => invoke<void>("open_link", { which }),
  showAllSuggestions: () => invoke<void>("show_all_suggestions"),
  closeCard: () => invoke<void>("close_card"),
  setCardHeight: (height: number) => invoke<void>("set_card_height", { height }),
  setCardFocusable: (focusable: boolean) => invoke<void>("set_card_focusable", { focusable }),
  accept: (id: number, choice?: string) => invoke<void>("accept", { id, choice: choice ?? null }),
  acceptAll: () => invoke<void>("accept_all"),
  undo: () => invoke<void>("undo"),
  redo: () => invoke<void>("redo"),
  dismiss: (id: number) => invoke<void>("dismiss", { id }),
  recheck: () => invoke<void>("recheck"),
  suggestionReport: () => invoke<SuggestionReport[]>("suggestion_report"),
  sendFeedback: (payload: Record<string, unknown>) => invoke<string | null>("send_feedback", { payload }),
  settings: () => invoke<Settings>("get_settings"),
  setAutoCheck: (on: boolean) => invoke<void>("set_auto_check", { on }),
  setEnabled: (on: boolean) => invoke<void>("set_enabled", { on }),
  setAppEnabled: (id: string, on: boolean) => invoke<void>("set_app_enabled", { id, on }),
  appInfo: () => invoke<{ version: string; apiBaseUrl: string; devSignin: boolean }>("app_info"),
  signIn: () => invoke<UserInfo>("sign_in"),
  devSignIn: () => invoke<UserInfo>("dev_sign_in"),
  signOut: () => invoke<void>("sign_out"),
  quota: () => invoke<Record<string, unknown>>("quota"),
  openSettings: () => invoke<void>("open_settings"),
};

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

/** An error from a command as a sentence. */
export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return "Something went wrong. Try again.";
}
