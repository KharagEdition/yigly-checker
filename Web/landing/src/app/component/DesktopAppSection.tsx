"use client";

// ============================================
// DesktopAppSection - download Yigly for Windows (works in any app)
// ============================================

import React from "react";
import { Monitor } from "lucide-react";
import { WINDOWS_DOWNLOAD_URL, WINDOWS_INSTALLER_SIGNED } from "@/lib/config";
import { useT } from "@/lib/i18n";

/** Hidden until the installer's URL is configured (NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL). */
export default function DesktopAppSection({
  href = WINDOWS_DOWNLOAD_URL,
  signed = WINDOWS_INSTALLER_SIGNED,
}: {
  href?: string;
  signed?: boolean;
}) {
  const t = useT();
  if (!href) return null;
  return (
    <section id="windows" className="py-20 md:py-28">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <p className="text-sm font-semibold text-primary uppercase tracking-wide mb-4">{t("desktop.kicker")}</p>
        <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-6 tracking-tight">{t("desktop.title")}</h2>
        <p className="text-lg text-foreground-secondary leading-relaxed mb-8">{t("desktop.body")}</p>
        <a
          href={href}
          rel="noopener"
          data-cta="windows_download"
          data-cta-location="desktop_section"
          className="inline-flex items-center gap-3 px-6 py-3 rounded-xl bg-foreground text-background hover:opacity-90 transition-opacity"
        >
          <Monitor size={24} aria-hidden="true" />
          <span className="text-base font-semibold">{t("desktop.download")}</span>
        </a>
        <p className="mt-4 text-sm text-foreground-secondary">{t("desktop.requirements")}</p>
        {!signed && <p className="mt-2 text-sm text-foreground-secondary">{t("desktop.unsigned")}</p>}
      </div>
    </section>
  );
}
