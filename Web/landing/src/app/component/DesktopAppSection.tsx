"use client";

// ============================================
// DesktopAppSection - Yigly on the computer: Windows (download) and Mac (coming soon)
// ============================================

import React from "react";
import { Laptop, Monitor } from "lucide-react";
import { WINDOWS_DOWNLOAD_URL, WINDOWS_INSTALLER, WINDOWS_INSTALLER_SIGNED, type InstallerInfo } from "@/lib/config";
import { useLocale, type Locale } from "@/lib/i18n";
import { localDigits } from "@/lib/numbers";

/** 10_485_760 -> "10.0 MB" (Tibetan digits in Tibetan). */
export function formatSize(bytes: number, locale: Locale = "en"): string {
  return localDigits(locale, bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
}

/**
 * Always shown, so visitors learn there is a desktop app. The Windows button appears once the
 * installer's URL is configured (scripts/deploy-local/deploy-web.ps1 sets it when it ships the
 * installer); until then the Windows card says "coming soon" like the Mac one.
 */
export default function DesktopAppSection({
  href = WINDOWS_DOWNLOAD_URL,
  installer = WINDOWS_INSTALLER,
  signed = WINDOWS_INSTALLER_SIGNED,
}: {
  href?: string;
  installer?: InstallerInfo | null;
  signed?: boolean;
}) {
  const { t, locale } = useLocale();
  const card = "flex flex-col items-start text-left bg-surface-elevated border border-border rounded-2xl p-6";
  const badge = "text-xs font-semibold px-2 py-0.5 rounded-full";
  return (
    <section id="desktop" className="py-20 md:py-28">
      {/* Old links pointed at #windows. */}
      <span id="windows" aria-hidden="true" />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-12">
          <p className="text-sm font-semibold text-primary uppercase tracking-wide mb-4">{t("desktop.kicker")}</p>
          <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-6 tracking-tight">{t("desktop.title")}</h2>
          <p className="max-w-3xl mx-auto text-lg text-foreground-secondary leading-relaxed">{t("desktop.body")}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className={card} data-testid="desktop-windows">
            <div className="flex items-center gap-3 mb-3">
              <Monitor size={28} aria-hidden="true" className="text-foreground" />
              <h3 className="text-xl font-semibold text-foreground">Windows</h3>
              {href ? (
                <span className={`${badge} bg-success-subtle text-success`}>{t("desktop.available")}</span>
              ) : (
                <span className={`${badge} bg-surface border border-border text-foreground-secondary`}>{t("desktop.comingSoon")}</span>
              )}
            </div>
            <p className="text-sm text-foreground-secondary mb-5">{t("desktop.requirements")}</p>
            {href ? (
              <>
                <a
                  href={href}
                  rel="noopener"
                  download
                  data-cta="windows_download"
                  data-cta-location="desktop_section"
                  className="inline-flex items-center gap-3 px-6 py-3 rounded-xl bg-foreground text-background hover:opacity-90 transition-opacity"
                >
                  <Monitor size={22} aria-hidden="true" />
                  <span className="text-base font-semibold">{t("desktop.download")}</span>
                </a>
                {installer && (
                  <p className="mt-3 text-sm text-foreground-secondary">
                    {t("desktop.details", { version: installer.version, size: formatSize(installer.size, locale) })}
                  </p>
                )}
                {installer && (
                  <details className="mt-2 text-sm text-foreground-secondary max-w-full">
                    <summary className="cursor-pointer">{t("desktop.verify")}</summary>
                    <code className="block mt-2 text-xs break-all font-mono">{installer.sha256}</code>
                  </details>
                )}
                {!signed && <p className="mt-3 text-sm text-foreground-secondary">{t("desktop.unsigned")}</p>}
              </>
            ) : (
              <p className="text-sm text-foreground-secondary">{t("desktop.windowsSoon")}</p>
            )}
          </div>

          <div className={card} data-testid="desktop-mac">
            <div className="flex items-center gap-3 mb-3">
              <Laptop size={28} aria-hidden="true" className="text-foreground" />
              <h3 className="text-xl font-semibold text-foreground">Mac</h3>
              <span className={`${badge} bg-surface border border-border text-foreground-secondary`}>{t("desktop.comingSoon")}</span>
            </div>
            <p className="text-sm text-foreground-secondary">{t("desktop.macBody")}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
