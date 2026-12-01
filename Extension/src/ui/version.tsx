// The version line at the bottom of Options and the popup: "Version 0.1.0 · built 30 Nov 2026".
// The date is the built commit's (wxt.config.ts → __YIGLY_BUILD_DATE__), shown in UTC so it is the
// same for everyone; Tibetan dates as on the website, with Tibetan digits (docs/design/TIBETAN-TYPOGRAPHY.md §6); the
// version string itself stays as it is (it identifies the build, as on the desktop app).

import { browser } from "wxt/browser";
import { getLang, localDigits, t, type Lang } from "../i18n";

/** "30 Nov 2026" / "སྤྱི་ལོ་ ༢༠༢༦ ཟླ་ ༡༡ ཚེས་ ༣༠"; "" for a missing or broken date. */
export function formatBuildDate(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  if (lang === "bo") return localDigits(`སྤྱི་ལོ་ ${d.getUTCFullYear()} ཟླ་ ${d.getUTCMonth() + 1} ཚེས་ ${d.getUTCDate()}`, lang);
  return d.toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
}

export function versionLine(version: string, buildDate: string, lang: Lang = getLang()): string {
  const date = formatBuildDate(buildDate, lang);
  return date ? t("app.versionBuilt", { version, date }) : t("app.version", { version });
}

/** The installed version from the manifest ("" when it cannot be read). */
export function appVersion(): string {
  try {
    return browser.runtime.getManifest().version ?? "";
  } catch {
    return "";
  }
}

export function VersionLine() {
  const version = appVersion();
  if (!version) return null;
  return (
    <p class="muted version" data-testid="version">
      {versionLine(version, __YIGLY_BUILD_DATE__)}
    </p>
  );
}
