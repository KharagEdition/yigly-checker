"use client";

// The "Beta" pill on features that are still improving: Translate, Rewrite and Tone (honorific
// included), Humanize and Write. Grammar and spelling checks carry no label (decision 2026-12-11).
// The one Beta pill on the site: tool pages, the editor, the home page, the navigation and the footer.
// data-badge="beta" lets tests find it.

import { useT } from "@/lib/i18n";

export default function BetaBadge({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <span
      data-badge="beta"
      title={t("tool.betaHint")}
      className={`inline-flex items-center rounded-full border border-primary/30 bg-primary-subtle px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-primary align-middle ${className}`}
    >
      {t("tool.beta")}
    </span>
  );
}
