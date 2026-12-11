// "Beta" on the AI tools that are still being improved: Rewrite, Humanize and Translate. Checking
// (the Review and Fix tabs, the pill) is not beta and never gets the label. Same split in every
// Yigly app.
//
// The pill sits before each beta tool's intro line, not inside the tab: the card is 380 px and the
// popup 400 px, and three pills (Tibetan "ཚོད་ལྟའི་པར་གཞི།" at 14 px) do not fit beside the tab names.
// The tab itself is named "Rewrite, beta" for screen readers.

import { type MessageKey, type T, useT } from "../lib/i18n";

/** The tabs (card and selection popup) whose tool is beta. */
export const BETA_TABS: readonly string[] = ["rewrite", "humanize", "translate"];

export function isBeta(tab: string): boolean {
  return BETA_TABS.includes(tab);
}

/** A tab's accessible name: "Translate, beta" for a beta tool, none (its text) otherwise. */
export function tabAriaLabel(t: T, tab: string, label: MessageKey): string | undefined {
  return isBeta(tab) ? t("beta.tab", { name: t(label) }) : undefined;
}

/** The small, quiet "Beta" pill. */
export function BetaBadge() {
  const t = useT();
  return <span className="beta-pill">{t("beta.label")}</span>;
}
