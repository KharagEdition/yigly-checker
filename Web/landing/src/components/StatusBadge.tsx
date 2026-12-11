"use client";

// ============================================
// Small pills: "Beta" for AI tools still being tested, and "Available now" / "Coming soon" for apps.
// Same look as the desktop section's badges (existing tokens only). The text is real text, so
// screen readers and search engines read "Beta" next to the tool's name.
//
// This file is not named BetaBadge.tsx on purpose: the tool and translator pages PR (#554) adds
// src/components/BetaBadge.tsx, and two new files at one path cannot merge. Once both are on
// develop, keep one Beta pill: make the BetaBadge here re-export that component (it needs the
// data-badge="beta" attribute the tests look for) and drop the "badge.beta" message.
// ============================================

import React from "react";
import { useT } from "@/lib/i18n";

const PILL = "inline-flex items-center shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full";

export function BetaBadge({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <span data-badge="beta" className={`${PILL} bg-primary-subtle text-primary ${className}`}>
      {t("badge.beta")}
    </span>
  );
}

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

export default BetaBadge;
