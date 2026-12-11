"use client";

import Image from "next/image";
import Link from "next/link";
import { PUBLISHER, PRIVACY_URL, TERMS_URL, SUPPORT_EMAIL } from "@/lib/site";
import { APP_STORE_URL, PLAY_STORE_URL, WINDOWS_DOWNLOAD_URL } from "@/lib/config";
import { TOOLS, toolNameKey } from "@/data/tools";
import { useLocale, type MessageKey } from "@/lib/i18n";
import { BUILD_DATE } from "@/lib/build-date";
import { formatDate } from "@/lib/dates";

// Only real destinations: footer links are internal links search engines follow.
// Tool names follow the language; the tool pages' long copy is English only (they say so in Tibetan).
const PRODUCT_LINKS: { href: string; label: MessageKey }[] = [
  { href: "/#features", label: "footer.features" },
  { href: "/#how-it-works", label: "footer.howItWorks" },
  { href: "/#pricing", label: "footer.pricing" },
  { href: "/#mobile", label: "footer.mobile" },
  { href: "/writing", label: "footer.writingEditor" },
];

const linkClass = "text-foreground-secondary hover:text-primary transition-colors text-sm";

const Footer = ({ buildDate = BUILD_DATE }: { buildDate?: string }) => {
  const { t, locale } = useLocale();
  // UTC, so the date is the same for every visitor.
  const updated = buildDate ? formatDate(buildDate, locale, "full", { timeZone: "UTC" }) : "";
  const currentYear = new Date().getFullYear();
  const hasAppStore = APP_STORE_URL.startsWith("http");

  return (
    <footer className="bg-surface border-t border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-8 lg:gap-10">
          {/* Brand Column */}
          <div className="lg:col-span-2">
            <Link href="/" className="inline-flex items-center mb-6 group">
              <div className="w-10 h-10 rounded-lg overflow-hidden mr-3 transition-transform group-hover:scale-105">
                <Image
                  src="/app-icon.png"
                  alt="Yigly Checker"
                  width={40}
                  height={40}
                  className="object-contain"
                />
              </div>
              <span className="text-xl font-semibold text-foreground">Yigly Checker</span>
            </Link>
            <p className="text-foreground-secondary mb-4 leading-relaxed max-w-sm">
              {t("footer.tagline")}
            </p>
            <a href={`mailto:${SUPPORT_EMAIL}`} className={linkClass}>
              {SUPPORT_EMAIL}
            </a>
          </div>

          {/* Tools Column */}
          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
              {t("footer.freeTools")}
            </h3>
            <ul className="space-y-3">
              {TOOLS.map((tool) => (
                <li key={tool.slug}>
                  <Link href={`/${tool.slug}`} className={linkClass}>
                    {t(toolNameKey(tool.slug))}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/translate" className={linkClass}>
                  {t("tool.translate.title")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Product Column */}
          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
              {t("footer.product")}
            </h3>
            <ul className="space-y-3">
              {PRODUCT_LINKS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={linkClass}>
                    {t(l.label)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Get the app */}
          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
              {t("footer.getApp")}
            </h3>
            <ul className="space-y-3">
              <li>
                <a href={PLAY_STORE_URL} className={linkClass}>
                  {t("footer.android")}
                </a>
              </li>
              {hasAppStore && (
                <li>
                  <a href={APP_STORE_URL} className={linkClass}>
                    {t("footer.iphone")}
                  </a>
                </li>
              )}
              {WINDOWS_DOWNLOAD_URL && (
                <li>
                  <a href={WINDOWS_DOWNLOAD_URL} rel="noopener" data-cta="windows_download" data-cta-location="footer" className={linkClass}>
                    {t("footer.windows")}
                  </a>
                </li>
              )}
              <li>
                <Link href="/writing" className={linkClass}>
                  {t("footer.webEditor")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Company Column */}
          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
              {t("footer.company")}
            </h3>
            <ul className="space-y-3">
              <li>
                <a href={PUBLISHER.url} className={linkClass}>
                  {PUBLISHER.name}
                </a>
              </li>
              <li>
                <Link href="/#contact" className={linkClass}>
                  {t("footer.contact")}
                </Link>
              </li>
              <li>
                <a href={PRIVACY_URL} className={linkClass}>
                  {t("footer.privacy")}
                </a>
              </li>
              <li>
                <a href={TERMS_URL} className={linkClass}>
                  {t("footer.terms")}
                </a>
              </li>
              <li>
                {/* Credits the open data and code the site ships (GeoNames CC BY 4.0 needs it). */}
                <a href="/THIRD-PARTY-NOTICES.txt" className={linkClass}>
                  {t("footer.notices")}
                </a>
              </li>
              <li>
                <Link href="/delete-account" className={linkClass}>
                  {t("profile.delete")}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 pt-8 border-t border-border">
          <div className="flex flex-col md:flex-row md:justify-between gap-2 text-sm text-foreground-tertiary text-center md:text-left">
            <p>{t("footer.copyright", { year: currentYear, publisher: PUBLISHER.name })}</p>
            {updated && (
              <p data-testid="last-updated">
                <time dateTime={buildDate}>{t("footer.lastUpdated", { date: updated })}</time>
              </p>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
