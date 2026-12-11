"use client";

// The cards on /download: every version of Yigly Checker with its honest status (src/data/apps.ts).

import Link from "next/link";
import { Globe, Laptop, Monitor, Puzzle, Smartphone } from "lucide-react";
import type { AppChannel, AppId } from "@/data/apps";
import type { InstallerInfo } from "@/lib/config";
import { useLocale } from "@/lib/i18n";
import { localDigits } from "@/lib/numbers";

const ICONS: Record<AppId, typeof Globe> = { web: Globe, android: Smartphone, windows: Monitor, iphone: Smartphone, mac: Laptop, extension: Puzzle };

/** 10_485_760 → "10.0 MB" (as on the home page's desktop section). */
function size(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function AppsList({ channels, installer }: { channels: AppChannel[]; installer: InstallerInfo | null }) {
  const { t, locale } = useLocale();
  const badge = "text-xs font-semibold px-2 py-0.5 rounded-full";
  return (
    <ul className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {channels.map((c) => {
        const Icon = ICONS[c.id];
        return (
          <li key={c.id} data-testid={`app-${c.id}`} className="flex flex-col items-start bg-surface-elevated border border-border rounded-2xl p-6">
            <div className="flex flex-wrap items-center gap-3 mb-3">
              <Icon size={26} aria-hidden="true" className="text-foreground" />
              <h2 className="text-xl font-semibold text-foreground">{t(c.name)}</h2>
              {c.live ? (
                <span className={`${badge} bg-success-subtle text-success`}>{t("desktop.available")}</span>
              ) : (
                <span className={`${badge} bg-surface border border-border text-foreground-secondary`}>{t("desktop.comingSoon")}</span>
              )}
            </div>
            <p className="text-sm text-foreground-secondary mb-5 flex-1">{t(c.body)}</p>
            <div className="flex flex-wrap items-center gap-4">
              {c.live &&
                (c.link === "internal" ? (
                  <Link
                    href={c.href}
                    data-cta={`get_${c.id}`}
                    data-cta-location="download_page"
                    className="inline-flex items-center px-5 py-2.5 rounded-lg bg-primary text-on-primary font-medium hover:bg-primary-hover"
                  >
                    {t(c.cta)}
                  </Link>
                ) : (
                  <a
                    href={c.href}
                    rel="noopener"
                    {...(c.link === "download" ? { download: true } : {})}
                    data-cta={`get_${c.id}`}
                    data-cta-location="download_page"
                    className="inline-flex items-center px-5 py-2.5 rounded-lg bg-foreground text-background font-medium hover:opacity-90"
                  >
                    {t(c.cta)}
                  </a>
                ))}
              {c.more && (
                <Link href={c.more.href} className="text-sm text-primary font-medium hover:underline">
                  {t(c.more.label)}
                </Link>
              )}
            </div>
            {c.id === "windows" && c.live && installer && (
              <p className="mt-3 text-sm text-foreground-secondary">
                {t("desktop.details", { version: installer.version, size: localDigits(locale, size(installer.size)) })}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
