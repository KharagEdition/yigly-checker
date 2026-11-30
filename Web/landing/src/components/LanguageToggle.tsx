"use client";

// ============================================
// LanguageToggle — switches the interface between English and Tibetan.
// ============================================

import React from "react";
import { LOCALES, useLocale, type Locale } from "@/lib/i18n";
import { track } from "@/lib/analytics";

export function LanguageToggle({ className = "", onChange }: { className?: string; onChange?: (locale: Locale) => void }) {
  const { locale, setLocale } = useLocale();
  return (
    <div role="group" aria-label="Language / སྐད་ཡིག" className={`inline-flex items-center rounded-md border border-border p-0.5 text-xs ${className}`}>
      {LOCALES.map((l) => (
        <button
          key={l.code}
          type="button"
          lang={l.code}
          aria-pressed={locale === l.code}
          title={l.label}
          onClick={() => {
            if (l.code !== locale) track("ui_language_changed", { from: locale, to: l.code });
            setLocale(l.code);
            onChange?.(l.code);
          }}
          className={`h-6 inline-flex items-center px-2 rounded ${l.code === "bo" ? "font-tibetan text-sm leading-[1.4]" : "font-medium"} ${
            locale === l.code ? "bg-foreground text-background" : "text-foreground-secondary hover:text-foreground"
          }`}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
}
