// Which OS the app runs on. The windows are the same on every OS (one design); only the macOS
// wording (`key.mac` strings in i18n.tsx), the Settings frame and the fonts (html[data-os="macos"]
// in styles.css) differ (docs/design/MAC-PARITY.md §5 item 5, §8).
//
// The core says it in `app_info.os`. Until that answer arrives, the web view's user agent gives the
// same answer, so the first paint already has the right font and frame.

import { useEffect, useState } from "react";

export type Os = "windows" | "macos" | "linux";

/** "macos", "linux" or "windows" from anything (the core's answer); unknown → Windows, the shipping app. */
export function asOs(value: unknown): Os {
  return value === "macos" || value === "linux" ? value : "windows";
}

/** The OS from a user agent: WKWebView says "Macintosh", WebKitGTK "Linux", WebView2 "Windows". */
export function osFromUserAgent(ua: string): Os {
  if (/Macintosh|Mac OS X/.test(ua)) return "macos";
  if (/Windows/.test(ua)) return "windows";
  if (/Linux|X11/.test(ua)) return "linux";
  return "windows";
}

/** Puts the OS on <html data-os>, which the macOS CSS keys on. */
export function applyOs(os: Os, root: HTMLElement = document.documentElement): void {
  root.dataset.os = os;
}

/** The OS on <html data-os> now (set in main.tsx before the first render). */
export function currentOs(root: HTMLElement = document.documentElement): Os {
  return asOs(root.dataset.os);
}

/** The OS, from <html data-os> at first, then from the core (and <html data-os> follows it). */
export function useAppOs(load: () => Promise<{ os?: string }>): Os {
  const [os, setOs] = useState<Os>(currentOs);
  useEffect(() => {
    let alive = true;
    load()
      .then((info) => {
        if (!alive || info?.os == null) return;
        const next = asOs(info.os);
        applyOs(next);
        setOs(next);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return os;
}
