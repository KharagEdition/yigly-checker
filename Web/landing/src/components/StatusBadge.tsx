"use client";

// ============================================
// "Available now" / "Coming soon" pills for apps. Same look as the desktop section's badges
// (existing tokens only). The "Beta" pill is src/components/BetaBadge.tsx.
// ============================================

import React from "react";
import { useT } from "@/lib/i18n";

const PILL = "inline-flex items-center shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full";

export function StatusBadge({ live, className = "" }: { live: boolean; className?: string }) {
  const t = useT();
  return live ? (
    <span data-status="live" className={`${PILL} bg-success-subtle text-success ${className}`}>
      {t("desktop.available")}
    </span>
  ) : (
    <span data-status="soon" className={`${PILL} bg-surface border border-border text-foreground-secondary ${className}`}>
      {t("desktop.comingSoon")}
    </span>
  );
}
