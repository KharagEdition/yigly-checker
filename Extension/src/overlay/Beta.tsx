// The "Beta" pill on AI features that are still being improved (Translate, Rewrite, Humanize). The
// grammar and spelling check (Review / Fix) is not beta and has no pill. The same pill is drawn in the
// card, the selection popup and the options page; its look is `.beta` in overlay/css.ts and
// ui/pages.css (existing tokens only).

import { t } from "../i18n";

/** The card's and the selection popup's tabs that are labelled Beta. */
const BETA_FEATURES: ReadonlySet<string> = new Set(["rewrite", "translate", "humanize"]);

export function isBeta(feature: string): boolean {
  return BETA_FEATURES.has(feature);
}

/** The visible pill. Hidden from screen readers: the control's own name says "…, beta" (betaName). */
export function BetaPill() {
  return (
    <span class="beta" aria-hidden="true">
      {t("beta")}
    </span>
  );
}

/** A beta feature's accessible name, e.g. "Translate, beta". */
export function betaName(name: string): string {
  return t("beta.aria", { name });
}
