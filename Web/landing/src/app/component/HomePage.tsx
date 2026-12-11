// ============================================
// Home page. A server component: every heading, paragraph and link below is in the server HTML and
// visible on first paint (no section starts hidden waiting for a scroll animation), so visitors and
// search engines see at once what Yigly is. Text still switches to Tibetan after load through <T>.
//
// Order: what Yigly is (hero) → Check (grammar, the core product) → AI tools (beta) → Translate
// (beta) → Keyboard → Apps (live / coming soon) → Pricing → FAQ.
// The lists of tools, pages and platforms live in data/site-nav.ts (shared with the nav and footer).
// ============================================

import Link from "next/link";
import { ArrowRight, Keyboard } from "lucide-react";
import Footer from "./Footer";
import ContactUs from "./ContactUs";
import TryDemo from "./TryDemo";
import FaqSection from "./FaqSection";
import NavBar from "./NavBar";
import FeatureShowcase from "./FeatureShowcase";
import MobileAppSection from "./MobileAppSection";
import DesktopAppSection from "./DesktopAppSection";
import PricingSection from "./PricingSection";
import HeroProofreadDemo from "./HeroProofreadDemo";
import HowItWorksSection from "./HowItWorksSection";
import { TranslatePairLabel } from "./TranslatePairLabel";
import { T } from "@/components/T";
import BetaBadge from "@/components/BetaBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { PLAY_STORE_URL } from "@/lib/config";
import type { MessageKey } from "@/lib/i18n";
import {
  AI_TOOLS,
  CHECK_TOOLS,
  KEYBOARD_LINKS,
  TOP_TRANSLATE_LANGUAGES,
  TRANSLATE_ENGLISH,
  pairHref,
  platforms,
  type NavLink,
  type Platform,
} from "@/data/site-nav";

const CONTAINER = "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8";
const KICKER = "text-sm font-semibold text-primary uppercase tracking-wide mb-4";
const H2 = "text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight";
const INTRO = "max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed";
const CARD = "flex items-center justify-between gap-3 border border-border rounded-xl p-4 bg-surface-elevated hover:border-primary hover:shadow-md transition-all";

function SectionHeader({ kicker, heading, body, beta = false }: { kicker: MessageKey; heading: MessageKey; body: MessageKey; beta?: boolean }) {
  return (
    <div className="text-center mb-12">
      <p className={KICKER}>
        <T k={kicker} />
      </p>
      <h2 className={`${H2} inline-flex flex-wrap items-center justify-center gap-3`}>
        <T k={heading} />
        {beta && <BetaBadge className="align-middle" />}
      </h2>
      <p className={INTRO}>
        <T k={body} />
      </p>
    </div>
  );
}

function LinkCard({ link }: { link: NavLink }) {
  return (
    <Link href={link.href} className={CARD}>
      <span className="font-semibold text-foreground">
        <T k={link.label} />
      </span>
      {link.beta ? <BetaBadge /> : <ArrowRight size={18} aria-hidden="true" className="text-foreground-secondary shrink-0" />}
    </Link>
  );
}

function PlatformNames({ list }: { list: Platform[] }) {
  return (
    <span className="text-sm text-foreground-secondary">
      {list.map((p, i) => (
        <span key={p.id}>
          {i > 0 && " · "}
          <T k={p.label} />
        </span>
      ))}
    </span>
  );
}

function PlatformCard({ platform }: { platform: Platform }) {
  const body = (
    <>
      <span className="flex items-center gap-3 mb-2">
        <span className="text-lg font-semibold text-foreground">
          <T k={platform.label} />
        </span>
        <StatusBadge live={platform.live} />
      </span>
      <span className="block text-sm text-foreground-secondary">
        <T k={`${platform.label}.desc` as MessageKey} />
      </span>
    </>
  );
  const cls = "block border border-border rounded-xl p-5 bg-surface-elevated hover:border-primary hover:shadow-md transition-all";
  return platform.external ? (
    <a href={platform.href} data-platform={platform.id} data-cta={`${platform.id}_app`} data-cta-location="apps_section" className={cls}>
      {body}
    </a>
  ) : (
    <Link href={platform.href} data-platform={platform.id} className={cls}>
      {body}
    </Link>
  );
}

export default function HomePage() {
  const all = platforms();
  const live = all.filter((p) => p.live);
  const soon = all.filter((p) => !p.live);
  const iphone = all.find((p) => p.id === "iphone")!;

  return (
    <div className="min-h-screen bg-background">
      <NavBar />

      {/* Hero: the main search phrase in the H1, server-rendered and visible on first paint. */}
      <section className="pt-24 pb-16 md:pt-32 md:pb-24">
        <div className={CONTAINER}>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <p className="text-lg font-semibold text-primary mb-3">Yigly Checker</p>
              <h1 className="text-4xl md:text-5xl font-bold text-foreground mb-6 tracking-tight leading-tight">
                <T k="hero.title" />
              </h1>
              <p className="text-lg md:text-xl text-foreground-secondary mb-8 leading-relaxed">
                <T k="hero.subtitle" />
              </p>
              <div className="flex flex-col sm:flex-row gap-4">
                <Link
                  href="/writing"
                  data-cta="start_writing"
                  data-cta-location="hero"
                  className="inline-flex items-center justify-center px-6 py-3 bg-primary text-on-primary text-base font-medium rounded-lg hover:bg-primary-hover active:bg-primary-active transition-colors shadow-sm"
                >
                  <T k="hero.ctaStart" />
                  <ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" />
                </Link>
                <a
                  href={PLAY_STORE_URL}
                  data-cta="play_store"
                  data-cta-location="hero"
                  className="inline-flex items-center justify-center px-6 py-3 bg-surface border border-border text-foreground text-base font-medium rounded-lg hover:bg-surface-hover transition-all"
                >
                  <T k="hero.ctaAndroid" />
                </a>
              </div>
              <div className="mt-8 space-y-2" data-testid="hero-platforms">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge live />
                  <PlatformNames list={live} />
                </div>
                {soon.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge live={false} />
                    <PlatformNames list={soon} />
                  </div>
                )}
              </div>
            </div>

            <div className="relative">
              <div className="bg-surface-elevated border border-border rounded-xl shadow-lg overflow-hidden">
                <div className="bg-surface border-b border-border px-4 py-3 flex items-center">
                  <div className="flex space-x-2" aria-hidden="true">
                    <div className="w-3 h-3 rounded-full bg-error opacity-80"></div>
                    <div className="w-3 h-3 rounded-full bg-warning opacity-80"></div>
                    <div className="w-3 h-3 rounded-full bg-success opacity-80"></div>
                  </div>
                  <div className="ml-4 text-sm font-medium text-foreground-secondary">
                    <T k="hero.editor" />
                  </div>
                </div>
                <div className="p-6">
                  <HeroProofreadDemo />
                </div>
              </div>
              <div className="absolute -right-4 -bottom-4 bg-surface-elevated border border-border rounded-lg shadow-md px-4 py-2">
                <div className="flex items-center space-x-2">
                  <svg className="h-5 w-5 text-success" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span className="text-sm font-medium text-foreground">
                    <T k="hero.aiPowered" />
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 1. Check: grammar and spelling, the core product (no beta badge). */}
      <section id="check" data-section="check" className="py-20 md:py-24">
        {/* Old links pointed at #features. */}
        <span id="features" aria-hidden="true" />
        <div className={CONTAINER}>
          <SectionHeader kicker="home.check.kicker" heading="home.check.title" body="home.check.body" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-12">
            {CHECK_TOOLS.map((l) => (
              <LinkCard key={l.href} link={l} />
            ))}
          </div>
          {/* The proofreading preview belongs here, not under the AI section's Beta heading. */}
          <FeatureShowcase show="check" />
        </div>
      </section>

      <section id="how-it-works" className="py-20 md:py-28 bg-surface">
        <HowItWorksSection />
      </section>

      {/* 2. AI tools (beta). */}
      <section id="ai-tools" data-section="ai-tools" className="py-20 md:py-28">
        <div className={CONTAINER}>
          <SectionHeader kicker="home.ai.kicker" heading="home.ai.title" body="home.ai.body" beta />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-12">
            {AI_TOOLS.map((l) => (
              <LinkCard key={l.href} link={l} />
            ))}
          </div>
          <FeatureShowcase show="ai" />
        </div>
      </section>

      {/* 3. Translate (beta, 95 languages). */}
      <section id="translate" data-section="translate" className="py-20 md:py-28 bg-surface">
        <div className={CONTAINER}>
          <SectionHeader kicker="home.translate.kicker" heading="home.translate.title" body="home.translate.body" beta />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            {TRANSLATE_ENGLISH.map((l) => (
              <LinkCard key={l.href} link={l} />
            ))}
          </div>
          <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 mb-8">
            {TOP_TRANSLATE_LANGUAGES.flatMap((code) =>
              (["from-tibetan", "to-tibetan"] as const).map((dir) => (
                <li key={`${code}-${dir}`}>
                  <Link
                    href={pairHref(code, dir)}
                    className="block border border-border rounded-lg px-4 py-3 bg-surface-elevated text-foreground hover:border-primary transition-colors"
                  >
                    <TranslatePairLabel code={code} direction={dir} />
                  </Link>
                </li>
              )),
            )}
          </ul>
          <div className="text-center">
            <Link
              href="/translate"
              data-cta="all_languages"
              data-cta-location="translate_section"
              className="inline-flex items-center justify-center px-6 py-3 bg-primary text-on-primary text-base font-medium rounded-lg hover:bg-primary-hover active:bg-primary-active transition-colors shadow-sm"
            >
              <T k="home.translate.all" />
              <ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* 4. Keyboard: Android now, iPhone coming soon. */}
      <section id="keyboard" data-section="keyboard" className="py-20 md:py-28">
        <div className={CONTAINER}>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <p className={KICKER}>
                <T k="home.keyboard.kicker" />
              </p>
              <h2 className={H2}>
                <T k="home.keyboard.title" />
              </h2>
              <p className="text-lg text-foreground-secondary leading-relaxed mb-6">
                <T k="home.keyboard.body" />
              </p>
              <ul className="flex flex-wrap gap-2 mb-6">
                {(["keyboard.layout.tibetan", "keyboard.layout.wylie", "keyboard.layout.english"] as const).map((k) => (
                  <li key={k} className="px-3 py-1 rounded-full border border-border bg-surface text-sm text-foreground">
                    <T k={k} />
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-x-6 gap-y-2 mb-8" data-testid="keyboard-status">
                <span className="inline-flex items-center gap-2 text-foreground">
                  <T k="apps.android" />
                  <StatusBadge live />
                </span>
                <span className="inline-flex items-center gap-2 text-foreground">
                  <T k="apps.iphone" />
                  <StatusBadge live={iphone.live} />
                </span>
              </div>
              <a
                href={PLAY_STORE_URL}
                data-cta="play_store"
                data-cta-location="keyboard_section"
                className="inline-flex items-center gap-3 px-5 py-3 rounded-xl bg-foreground text-background hover:opacity-90 transition-opacity"
              >
                <Keyboard size={22} aria-hidden="true" />
                <span className="text-base font-semibold">
                  <T k="tool.getOnPlay" />
                </span>
              </a>
            </div>
            <ul className="grid grid-cols-1 gap-3">
              {KEYBOARD_LINKS.map((l) => (
                <li key={l.href}>
                  <LinkCard link={l} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 5. Apps: every platform with its real status. */}
      <section id="apps" data-section="apps" className="py-20 md:py-28 bg-surface">
        <div className={CONTAINER}>
          <SectionHeader kicker="home.apps.kicker" heading="home.apps.title" body="home.apps.body" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
            {all.map((p) => (
              <PlatformCard key={p.id} platform={p} />
            ))}
          </div>
          <div className="text-center">
            <Link href="/download" className="inline-flex items-center text-primary hover:text-primary-hover font-medium transition-colors">
              <T k="home.apps.all" />
              <ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* The two detailed app sections (old #desktop / #mobile links land here). */}
      <DesktopAppSection />
      <MobileAppSection />

      {/* 6. Pricing */}
      <section id="pricing" className="py-20 md:py-28">
        <PricingSection />
      </section>

      {/* 7. FAQ */}
      <FaqSection windowsLive={all.find((p) => p.id === "windows")!.live} />

      <TryDemo />
      <ContactUs />
      <Footer />
    </div>
  );
}
