import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark";
const KEY = "yigly-analytics-theme";

export function readThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function applyThemePref(pref: ThemePref): void {
  const root = document.documentElement;
  if (pref === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", pref);
  try {
    if (pref === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    // Private window or blocked storage: the choice lasts until reload.
  }
}

function systemDark(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveTheme(pref: ThemePref, dark = systemDark()): "light" | "dark" {
  return pref === "system" ? (dark ? "dark" : "light") : pref;
}

/** The theme actually showing; re-renders when the preference or the OS setting changes. */
export function useTheme(): { pref: ThemePref; resolved: "light" | "dark"; setPref: (p: ThemePref) => void } {
  const [pref, setPrefState] = useState<ThemePref>(readThemePref);
  const [dark, setDark] = useState(systemDark);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => setDark(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const setPref = (p: ThemePref) => {
    applyThemePref(p);
    setPrefState(p);
  };
  return { pref, resolved: resolveTheme(pref, dark), setPref };
}

/** Reads a CSS custom property from :root (for Chart.js, which draws on canvas). */
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * `#rgb` / `#rrggbb` plus an alpha 0..1 as `rgba()`. The CSS minifier shortens `#1155cc` to `#15c`,
 * so never build a colour by appending hex digits. Anything else is returned unchanged.
 */
export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  let hex = m[1]!;
  if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
  const n = parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
