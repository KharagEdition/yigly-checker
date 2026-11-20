"use client";

// ============================================
// Selection assist's preference "Close when I click outside" (closeSelectionPopupOnOutsideClick,
// off by default; docs/engineering/SELECTION-ASSIST.md §1.2 rule 5).
//
// Kept on this device for now: the server's profile preferences accept a fixed list of fields
// (backend/src/modules/user/profile.schema.ts is strict), so sending a new one would fail the whole
// save. When the backend adds the field, move this into ProfilePreferences.
// ============================================

import { useCallback, useSyncExternalStore } from "react";

export const CLOSE_ON_OUTSIDE_KEY = "yigly.closeSelectionPopupOnOutsideClick";

const listeners = new Set<() => void>();

export function readCloseOnOutsideClick(): boolean {
  try {
    return localStorage.getItem(CLOSE_ON_OUTSIDE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeCloseOnOutsideClick(on: boolean) {
  try {
    if (on) localStorage.setItem(CLOSE_ON_OUTSIDE_KEY, "1");
    else localStorage.removeItem(CLOSE_ON_OUTSIDE_KEY);
  } catch {
    /* storage unavailable: the default (off) */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => e.key === CLOSE_ON_OUTSIDE_KEY && l();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

/** [closeSelectionPopupOnOutsideClick, set it]. */
export function useCloseOnOutsideClick(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, readCloseOnOutsideClick, () => false);
  return [on, useCallback((v: boolean) => writeCloseOnOutsideClick(v), [])];
}
