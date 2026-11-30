"use client";

// ============================================
// Small client pieces so server pages (e.g. the tool pages) can show text in the visitor's
// language. Like the rest of the site they render English on the server and switch after load.
// ============================================

import React from "react";
import { useLocale, type MessageKey } from "@/lib/i18n";

/** The message for `k` in the current language. */
export function T({ k, vars }: { k: MessageKey; vars?: Record<string, string | number> }) {
  return <>{useLocale().t(k, vars)}</>;
}

/** Children only when the interface is English (for English-only copy such as SEO text). */
export function EnglishOnly({ children }: { children: React.ReactNode }) {
  return useLocale().locale === "en" ? <>{children}</> : null;
}

/** Children only when the interface is Tibetan. */
export function TibetanOnly({ children }: { children: React.ReactNode }) {
  return useLocale().locale === "bo" ? <>{children}</> : null;
}

/** A breadcrumb <nav> whose accessible name follows the language. */
export function BreadcrumbNav({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <nav aria-label={useLocale().t("tool.breadcrumb")} className={className}>
      {children}
    </nav>
  );
}

