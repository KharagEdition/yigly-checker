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
