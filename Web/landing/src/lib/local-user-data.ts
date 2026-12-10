// ============================================
// Everything this browser keeps that holds a signed-in user's own text, and how to forget it.
//
// Sign-out, account deletion and a different account signing in all call clearLocalUserData(), so
// the next person on this browser never sees (or saves into their account) the last user's text.
// Add every new localStorage key that holds user text here; local-user-data.test.ts lists them.
// Settings that are not user text (interface language, theme, panel open) are kept.
// ============================================

import { clearCachedResults } from "./ai-result-cache";
import { forgetDictionary } from "./dictionary-store";

/** Keys holding user text or what the user picked while writing. */
export const USER_TEXT_KEYS = [
  "yigly.draft", // the open document (useDocuments)
  "yigly.currentDocument", // id of the open document
  "yigly.voiceSample", // Humanize "your voice" sample
  "yigly.recentLanguages", // Translate recent languages
  "yigly.dictionary", // the personal dictionary's copy (dictionary-store); the account keeps the list
  "yigly.dictionaryOffers", // words the user keeps dismissing (device only)
  "yigly.deviceAiQueue", // on-device AI checks waiting to be sent while offline (lib/device-ai)
] as const;

/** Key prefixes for caches of results per paragraph of user text (every version). */
export const USER_TEXT_PREFIXES = ["yigly.reviewCache"] as const;

function removeAll(s: Storage): void {
  const keys: string[] = [...USER_TEXT_KEYS];
  for (let i = 0; i < s.length; i++) {
    const key = s.key(i);
    if (key && USER_TEXT_PREFIXES.some((p) => key.startsWith(p))) keys.push(key);
  }
  for (const key of keys) {
    try {
      s.removeItem(key);
    } catch {
      // Storage blocked: nothing to remove.
    }
  }
}

/** Remove every local copy of user text: drafts, review cache, AI result cache, voice sample. */
export function clearLocalUserData(): void {
  if (typeof window === "undefined") return;
  try {
    removeAll(window.localStorage);
  } catch {
    // localStorage unavailable: nothing was stored.
  }
  clearCachedResults();
  forgetDictionary(); // the copy in memory as well
}
