"use client";

import Image from "next/image";
import Link from "next/link";
import { PUBLISHER, PRIVACY_URL, TERMS_URL, SUPPORT_EMAIL } from "@/lib/site";
import { useLocale } from "@/lib/i18n";
import { BUILD_DATE } from "@/lib/build-date";
import { formatDate } from "@/lib/dates";
import { BetaBadge } from "@/components/StatusBadge";
import { TranslatePairLabel } from "./TranslatePairLabel";
import {
  AI_TOOLS,
  CHECK_TOOLS,
  KEYBOARD_LINKS,
  TOP_TRANSLATE_LANGUAGES,
  TRANSLATE_ENGLISH,
  pairHref,
  platforms,
  type NavLink,
} from "@/data/site-nav";

// Only real destinations: footer links are internal links search engines follow.
// Columns: Tools / Translate / Keyboard / Apps / Company & legal. Grammar checks carry no badge;
// AI tools say "Beta". Tool names follow the language; the tool pages' long copy is English only.

const linkClass = "text-foreground-secondary hover:text-primary transition-colors text-sm";
const headClass = "text-sm font-semibold text-foreground uppercase tracking-wider mb-4";

function FooterLink({ link, label }: { link: NavLink; label: string }) {
  return (
    <li className="flex flex-wrap items-center gap-2">
      <Link href={link.href} className={linkClass}>
        {label}
      </Link>
      {link.beta && <BetaBadge />}
    </li>
  );
}

const Footer = ({ buildDate = BUILD_DATE }: { buildDate?: string }) => {
  const { t, locale } = useLocale();
  // UTC, so the date is the same for every visitor.
  const updated = buildDate ? formatDate(buildDate, locale, "full", { timeZone: "UTC" }) : "";
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-surface border-t border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-8">
          {/* Brand */}
          <div className="col-span-2 md:col-span-3 lg:col-span-2">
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

          {/* Tools */}
          <div>
            <h3 className={headClass}>{t("footer.tools")}</h3>
            <ul className="space-y-3" data-testid="footer-tools">
              {[...CHECK_TOOLS, ...AI_TOOLS].map((l) => (
                <FooterLink key={l.href} link={l} label={t(l.label)} />
              ))}
            </ul>
          </div>

          {/* Translate */}
          <div>
            {/* Every translator is in beta: one badge on the heading covers the whole column. */}
            <h3 className={`${headClass} flex flex-wrap items-center gap-2`}>
              {t("footer.translate")}
              <BetaBadge className="normal-case tracking-normal" />
            </h3>
            <ul className="space-y-3" data-testid="footer-translate">
              {TRANSLATE_ENGLISH.map((l) => (
                <FooterLink key={l.href} link={{ ...l, beta: false }} label={t(l.label)} />
              ))}
              {TOP_TRANSLATE_LANGUAGES.map((code) => (
                <li key={code}>
                  <Link href={pairHref(code, "from-tibetan")} className={linkClass}>
                    <TranslatePairLabel code={code} direction="from-tibetan" />
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/translate" className={`${linkClass} font-medium`}>
                  {t("home.translate.all")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Keyboard */}
          <div>
            <h3 className={headClass}>{t("footer.keyboard")}</h3>
            <ul className="space-y-3" data-testid="footer-keyboard">
              {KEYBOARD_LINKS.map((l) => (
                <FooterLink key={l.href} link={l} label={t(l.label)} />
              ))}
            </ul>
          </div>

          {/* Apps: live ones link to the app, the others to the download page and say "Coming soon". */}
          <div>
            <h3 className={headClass}>{t("footer.apps")}</h3>
            <ul className="space-y-3" data-testid="footer-apps">
              {platforms().map((p) => (
                <li key={p.id} data-platform={p.id} data-live={p.live}>
                  {p.external ? (
                    <a href={p.href} className={linkClass}>
                      {t(p.label)}
                    </a>
                  ) : (
                    <Link href={p.href} className={linkClass}>
                      {t(p.label)}
                    </Link>
                  )}
                  {!p.live && <span className="block text-xs text-foreground-secondary">{t("desktop.comingSoon")}</span>}
                </li>
              ))}
              <li>
                <Link href="/download" className={`${linkClass} font-medium`}>
                  {t("home.apps.all")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Company & legal */}
          <div>
            <h3 className={headClass}>{t("footer.company")}</h3>
            <ul className="space-y-3">
              <li>
                <a href={PUBLISHER.url} className={linkClass}>
                  {PUBLISHER.name}
                </a>
              </li>
              <li>
                <Link href="/#pricing" className={linkClass}>
                  {t("footer.pricing")}
                </Link>
              </li>
              <li>
                <Link href="/writing" className={linkClass}>
                  {t("footer.writingEditor")}
                </Link>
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
