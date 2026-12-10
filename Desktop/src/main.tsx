// One page for every window; the window's label picks what it shows.

import { lazy, StrictMode, Suspense, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Pill } from "./windows/Pill";
import { CardWindow } from "./windows/CardWindow";
import { SettingsWindow } from "./windows/SettingsWindow";
import { Marks } from "./windows/Marks";
import { SelectionButtonWindow } from "./windows/SelectionButton";
import { SelectionPopup } from "./windows/SelectionPopup";
import { PermissionWindow } from "./windows/PermissionWindow";
import { ipc, onUiLanguage, useSelectionView, useView } from "./lib/ipc";
import { LocaleProvider, useUiLocale } from "./lib/i18n";
import { applyOs, osFromUserAgent, useAppOs } from "./lib/os";
import "./styles.css";

// Only the hidden rules window loads the rules (Tibetan engine, word list, Harper): the other windows stay small.
const RulesWindow = lazy(() => import("./windows/Rules").then((m) => ({ default: m.RulesWindow })));

function Card() {
  return <CardWindow view={useView()} />;
}

function Popup() {
  return <SelectionPopup view={useSelectionView()} />;
}

/** Every window shows the app's language, and changes with it at once; on macOS, in macOS words. */
function Localized({ children }: { children: ReactNode }) {
  return (
    <LocaleProvider locale={useUiLocale(ipc.uiLanguage, onUiLanguage)} os={useAppOs(ipc.appInfo)}>
      {children}
    </LocaleProvider>
  );
}

const label = getCurrentWindow().label;
document.documentElement.dataset.window = label;
// html[data-os]: the macOS fonts and Settings frame (styles.css). The user agent answers before the
// first paint; the core's app_info confirms it (useAppOs).
applyOs(osFromUserAgent(navigator.userAgent));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Localized>
      {label === "pill" ? (
        <Pill />
      ) : label === "card" ? (
        <Card />
      ) : label === "marks" ? (
        <Marks />
      ) : label === "selbtn" ? (
        <SelectionButtonWindow />
      ) : label === "selpopup" ? (
        <Popup />
      ) : label === "permission" ? (
        <PermissionWindow />
      ) : label === "rules" ? (
        <Suspense fallback={null}>
          <RulesWindow />
        </Suspense>
      ) : (
        <SettingsWindow />
      )}
    </Localized>
  </StrictMode>,
);
