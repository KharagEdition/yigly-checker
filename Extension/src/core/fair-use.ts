// Premium's fair-use limit (25k AI words in 5 h, then rules only): the words shown when the AI is
// paused. The time AI is back is shown in the user's own clock, as on Desktop and the web editor.

import { getLang, localDigits, t } from "../i18n";

/** "18:40" in the user's own clock (Tibetan: 24-hour, Tibetan digits); null for a missing or broken time. */
export function localTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return getLang() === "bo"
    ? localDigits(d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }))
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/**
 * A tool or ranged check refused because the fair-use limit is reached (429 WORD_LIMIT_REACHED,
 * scope "fair-use"). Not a plan limit: the user already has Premium, so no "See plans" goes with it.
 * With a time: our own words in the UI language; without one, the server's message.
 */
export function fairUsePauseText(e: { message?: string; resetAt?: string }): string {
  const time = localTime(e.resetAt);
  if (time) return t("error.fairUsePause", { time });
  return e.message ?? t("error.fairUse");
}
