// "Beta" on AI features that are still being improved (Translate, Rewrite, Humanize). The grammar and
// spelling check (Review / Fix) is not beta and has no label.
//
// The pill sits before each beta tool's intro line, not inside the tab (as Desktop's card,
// Desktop/src/components/Beta.tsx): three pills do not fit beside the tab names in the 380 px card,
// and the Tibetan word is long. The tab itself is named "Translate, beta" for screen readers. The
// pill's look is `.beta` in overlay/css.ts (existing tokens only).

import { t } from "../i18n";

/** The card's and the selection popup's tabs that are labelled Beta. */
const BETA_FEATURES: ReadonlySet<string> = new Set(["rewrite", "translate", "humanize"]);

export function isBeta(feature: string): boolean {
  return BETA_FEATURES.has(feature);
}

/** The small, quiet "Beta" pill before a beta tool's intro. */
export function BetaPill() {
  return <span class="beta">{t("beta")}</span>;
}

/** A beta feature's accessible name, e.g. "Translate, beta". */
export function betaName(name: string): string {
  return t("beta.aria", { name });
}
