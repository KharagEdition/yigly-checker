"use client";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import Image from "next/image";
import { ChevronDown } from "lucide-react";
import { AuthButton } from "@/components/AuthButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LanguageToggle } from "@/components/LanguageToggle";
import { BetaBadge } from "@/components/StatusBadge";
import { useT, type MessageKey } from "@/lib/i18n";
import { NAV_TOOLS } from "@/data/site-nav";

// Menu: Tools (grammar checkers, translator, rewriter/tone, humanizer, AI writer) · Keyboard · Apps · Pricing.
const TOP_LINKS: { href: string; label: MessageKey }[] = [
  { href: "/tibetan-keyboard", label: "nav.keyboard" },
  { href: "/download", label: "nav.apps" },
  { href: "/#pricing", label: "nav.pricing" },
];

const itemClass =
  "px-3 xl:px-4 py-2 text-sm font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all";
const mobileItemClass =
  "block px-4 py-2 text-base font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all";

export default function NavBar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const t = useT();

  // The Tools menu closes on Escape, on a click outside it, and when keyboard focus leaves it.
  useEffect(() => {
    if (!toolsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setToolsOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) setToolsOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [toolsOpen]);

  return (
    <nav className="bg-surface-elevated border-b border-border fixed w-full z-50 backdrop-blur-sm bg-opacity-80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex items-center">
            <Link href="/" className="flex-shrink-0 flex items-center group">
              <div className="w-9 h-9 rounded-lg overflow-hidden mr-2 sm:mr-3 transition-transform group-hover:scale-105">
                <Image
                  src="/app-icon.png"
                  alt="Yigly Checker"
                  width={36}
                  height={36}
                  className="object-contain"
                />
              </div>
              <span className="text-lg sm:text-xl font-semibold text-foreground tracking-tight whitespace-nowrap">
                Yigly Checker
              </span>
            </Link>
          </div>

          <div className="hidden lg:flex items-center space-x-1 whitespace-nowrap">
            <div
              className="relative"
              ref={toolsRef}
              onBlur={(e) => {
                // Tabbing past the last item must not leave the menu open over the page.
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setToolsOpen(false);
              }}
            >
              <button
                type="button"
                aria-expanded={toolsOpen}
                aria-controls="nav-tools-menu"
                onClick={() => setToolsOpen((o) => !o)}
                className={`${itemClass} inline-flex items-center gap-1`}
              >
                {t("nav.tools")}
                <ChevronDown size={16} aria-hidden="true" className={`transition-transform ${toolsOpen ? "rotate-180" : ""}`} />
              </button>
              {toolsOpen && (
                <ul
                  id="nav-tools-menu"
                  className="absolute left-0 top-full mt-2 w-80 bg-surface-elevated border border-border rounded-xl shadow-lg p-2 whitespace-normal"
                >
                  {NAV_TOOLS.map((l) => (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        onClick={() => setToolsOpen(false)}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-md text-sm text-foreground hover:bg-interactive-hover transition-colors"
                      >
                        {t(l.label)}
                        {l.beta && <BetaBadge />}
                      </Link>
                    </li>
                  ))}
                  <li className="border-t border-border mt-2 pt-2">
                    <Link
                      href="/writing"
                      onClick={() => setToolsOpen(false)}
                      data-cta="start_writing"
                      data-cta-location="nav_tools"
                      className="block px-3 py-2 rounded-md text-sm font-medium text-primary hover:bg-interactive-hover transition-colors"
                    >
                      {t("footer.writingEditor")}
                    </Link>
                  </li>
                </ul>
              )}
            </div>
            {TOP_LINKS.map((l) => (
              <Link key={l.href} href={l.href} className={itemClass}>
                {t(l.label)}
              </Link>
            ))}
            <Link
              href="/writing"
              data-cta="start_writing"
              data-cta-location="nav"
              className={`ml-2 ${itemClass}`}
            >
              {t("nav.writing")}
            </Link>
            <ThemeToggle className="ml-1" />
            <LanguageToggle className="ml-1" />
            <div className="ml-2">
              <AuthButton />
            </div>
          </div>

          <div className="lg:hidden flex items-center gap-2">
            <ThemeToggle />
            <div className="lg:hidden">
              <AuthButton variant="compact" />
            </div>
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="inline-flex items-center justify-center p-2 rounded-md text-foreground-secondary hover:text-foreground hover:bg-interactive-hover transition-all"
              aria-label={t("nav.toggleMenu")}
              aria-expanded={isMenuOpen}
            >
              <svg
                className="h-6 w-6"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                {isMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
          </div>
        </div>
      </div>

      {isMenuOpen && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          className="lg:hidden bg-surface-elevated border-t border-border max-h-[calc(100vh-4rem)] overflow-y-auto"
        >
          <div className="px-4 py-3 space-y-1">
            <div className="flex justify-end px-4 pb-2">
              <LanguageToggle />
            </div>
            <p className="px-4 pt-1 pb-1 text-sm font-semibold text-foreground">{t("nav.tools")}</p>
            <ul data-testid="mobile-tools">
              {NAV_TOOLS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={`${mobileItemClass} flex items-center justify-between gap-3`} onClick={() => setIsMenuOpen(false)}>
                    {t(l.label)}
                    {l.beta && <BetaBadge />}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="border-t border-border pt-2 mt-2">
              {TOP_LINKS.map((l) => (
                <Link key={l.href} href={l.href} className={mobileItemClass} onClick={() => setIsMenuOpen(false)}>
                  {t(l.label)}
                </Link>
              ))}
            </div>
            <Link
              href="/writing"
              data-cta="start_writing"
              data-cta-location="nav_mobile"
              className="block px-4 py-2 text-base font-medium bg-primary text-on-primary hover:bg-primary-hover rounded-md transition-colors text-center mt-2"
              onClick={() => setIsMenuOpen(false)}
            >
              {t("nav.writingAssistant")}
            </Link>
          </div>
        </motion.div>
      )}
    </nav>
  );
}
