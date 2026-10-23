import Image from "next/image";
import Link from "next/link";
import { PUBLISHER, PRIVACY_URL, TERMS_URL, SUPPORT_EMAIL } from "@/lib/site";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/config";
import { TOOLS } from "@/data/tools";

// Only real destinations: footer links are internal links search engines follow.
const PRODUCT_LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#mobile", label: "Mobile app" },
  { href: "/writing", label: "Writing editor" },
];

const linkClass = "text-foreground-secondary hover:text-primary transition-colors text-sm";

const Footer = () => {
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
              AI writing assistant for Tibetan and English: grammar and spelling checks,
              translation, tone and a humanizer.
            </p>
            <a href={`mailto:${SUPPORT_EMAIL}`} className={linkClass}>
              {SUPPORT_EMAIL}
            </a>
          </div>

          {/* Tools Column */}
          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
              Free tools
            </h3>
            <ul className="space-y-3">
              {TOOLS.map((t) => (
                <li key={t.slug}>
                  <Link href={`/${t.slug}`} className={linkClass}>
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Product Column */}
          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
              Product
            </h3>
            <ul className="space-y-3">
              {PRODUCT_LINKS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={linkClass}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Get the app */}
          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
              Get the app
            </h3>
            <ul className="space-y-3">
              <li>
                <a href={PLAY_STORE_URL} className={linkClass}>
                  Android (Google Play)
                </a>
              </li>
              {hasAppStore && (
                <li>
                  <a href={APP_STORE_URL} className={linkClass}>
                    iPhone (App Store)
                  </a>
                </li>
              )}
              <li>
                <Link href="/writing" className={linkClass}>
                  Web editor
                </Link>
              </li>
            </ul>
          </div>

          {/* Company Column */}
          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
              Company
            </h3>
            <ul className="space-y-3">
              <li>
                <a href={PUBLISHER.url} className={linkClass}>
                  {PUBLISHER.name}
                </a>
              </li>
              <li>
                <Link href="/#contact" className={linkClass}>
                  Contact
                </Link>
              </li>
              <li>
                <a href={PRIVACY_URL} className={linkClass}>
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href={TERMS_URL} className={linkClass}>
                  Terms of Service
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 pt-8 border-t border-border">
          <p className="text-sm text-foreground-tertiary text-center md:text-left">
            &copy; {currentYear} Yigly Checker by {PUBLISHER.name}. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
