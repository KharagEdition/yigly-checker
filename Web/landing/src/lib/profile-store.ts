"use client";

// ============================================
// The signed-in user's profile and writing preferences, loaded once and shared by the
// editor and the profile page. Saves send only what changed; the server merges
// preferences and consent field by field.
// ============================================

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { apiClient } from "./api-client";
import { analyticsAllowed, setAnalyticsConsent, track } from "./analytics";
import type { Profile, ProfilePatch, ProfilePreferences } from "./api-types";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

interface State {
  profile: Profile | null;
  loaded: boolean;
  status: Record<string, SaveStatus>;
}

let state: State = { profile: null, loaded: false, status: {} };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

/** The loaded profile's analytics consent; null = not loaded, or the load failed. */
let profileConsent: boolean | null = null;

/** Load the signed-in user's profile once, then tell analytics the user's consent. */
export function loadProfile(): Promise<void> {
  loading ??= apiClient
    .getProfile()
    .then((profile) => {
      set({ profile: profile ?? {}, loaded: true });
      profileConsent = analyticsAllowed(profile ?? {});
    })
    .catch(() => {
      // Consent unknown: analytics keeps waiting rather than guessing.
      set({ profile: {}, loaded: true });
      profileConsent = null;
    });
  // Every call reports, so a caller that came after the load still gets the answer.
  return loading.then(() => setAnalyticsConsent(profileConsent));
}

/** The profile if it is loaded, else null. Never loads (safe when signed out). */
export function currentProfile(): Profile | null {
  return state.loaded ? state.profile : null;
}

/** Forget the cached profile (e.g. after sign-out). */
export function resetProfile() {
  loading = null;
  profileConsent = null;
  set({ profile: null, loaded: false, status: {} });
  setAnalyticsConsent(null);
}

/** "ageGroup", "preferences.autoCheck", … — the names only, never the values. */
function changedFields(patch: ProfilePatch): string {
  const names: string[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === "object" && !Array.isArray(v)) names.push(...Object.keys(v).map((sub) => `${k}.${sub}`));
    else names.push(k);
  }
  return names.join(",");
}

function merge(p: Profile | null, patch: ProfilePatch): Profile {
  const base = p ?? {};
  return {
    ...base,
    ...patch,
    preferences: patch.preferences ? { ...base.preferences, ...patch.preferences } : base.preferences,
    consent: patch.consent ? ({ ...base.consent, ...patch.consent } as Profile["consent"]) : base.consent,
  };
}

/**
 * Save part of the profile. `section` names the place that shows "Saving… / saved".
 * The change shows at once; on failure it stays on screen and the section reports the error.
 */
export async function saveProfile(patch: ProfilePatch, section = "default"): Promise<boolean> {
  set({ profile: merge(state.profile, patch), status: { ...state.status, [section]: "saving" } });
  try {
    const saved = await apiClient.updateProfile(patch);
    set({ profile: merge(saved, {}), status: { ...state.status, [section]: "saved" } });
    if (patch.consent || patch.ageGroup) setAnalyticsConsent((profileConsent = analyticsAllowed(state.profile ?? {})));
    track("profile_updated", { fields: changedFields(patch) });
    return true;
  } catch {
    set({ status: { ...state.status, [section]: "error" } });
    return false;
  }
}

export function useProfile() {
  const snap = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
  useEffect(() => {
    loadProfile();
  }, []);
  const prefs: ProfilePreferences = snap.profile?.preferences ?? {};
  const savePrefs = useCallback((p: Partial<ProfilePreferences>, section = "prefs") => saveProfile({ preferences: p }, section), []);
  return { profile: snap.profile, loaded: snap.loaded, status: snap.status, prefs, save: saveProfile, savePrefs };
}
