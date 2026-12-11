// The template of the Japanese, Chinese and Korean pages (/ja, /zh-cn, /zh-tw, /ko and their
// /tibetan-keyboard, /tibetan-translator, /tibetan-grammar-checker). All text comes from
// src/data/intl-pages.ts; the page's language is set on <main>, and on <html> after load (HtmlLang:
// the root layout's <html lang="en"> is shared with the English pages).

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import NavBar from "@/app/component/NavBar";
import Footer from "@/app/component/Footer";
import FreeTryWidget from "@/components/tools/FreeTryWidget";
import IntlTranslator from "@/components/intl/IntlTranslator";
import HtmlLang from "@/components/intl/HtmlLang";
import { BreadcrumbStructuredData, FaqStructuredData } from "@/components/seo/StructuredData";
import {
  INTL_CONTENT,
  INTL_LOCALES,
  INTL_SUB_PAGES,
  TIBETAN_EXAMPLES,
  TIBETAN_GRAMMAR_SAMPLE,
  TIBETAN_TRANSLATE_SAMPLE,
  englishEquivalent,
  intlPath,
  type IntlLocale,
  type IntlPageKind,
} from "@/data/intl-pages";
import { PLAY_STORE_URL } from "@/lib/config";

const H2 = "text-2xl md:text-3xl font-bold text-foreground tracking-tight mb-6";

export default function IntlPageView({ locale, kind }: { locale: IntlLocale; kind: IntlPageKind }) {
  const content = INTL_CONTENT[locale];
  const { ui } = content;
  const page = content.pages[kind];
  const homePath = intlPath(locale, "");
  const crumbs = kind ? [{ name: ui.home, path: homePath }, { name: page.name, path: intlPath(locale, kind) }] : [{ name: ui.home, path: homePath }];
  const analyticsSlug = `${locale}/${kind || "home"}`;
  const english = englishEquivalent(locale, kind);
  const otherPages = INTL_SUB_PAGES.filter((k) => k !== kind);

  return (
    <div className="min-h-screen bg-background">
      <HtmlLang lang={content.lang} />
      <BreadcrumbStructuredData items={crumbs} />
      <FaqStructuredData faqs={page.faqs} />
      <NavBar />

      {/* Korean breaks lines between words, not inside them (word-break: keep-all). */}
      <main lang={content.lang} style={{ fontFamily: content.fontFamily }} className={`pt-24 md:pt-28 ${locale === "ko" ? "break-keep" : ""}`}>
        <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
          {kind && (
            <nav aria-label={ui.breadcrumb} className="text-sm text-foreground-tertiary mb-6">
              <Link href={homePath} className="hover:text-primary">
                {ui.home}
              </Link>
              <span className="mx-2">/</span>
              <span className="text-foreground-secondary">{page.name}</span>
            </nav>
          )}
          <h1 className="text-4xl md:text-5xl font-bold text-foreground tracking-tight mb-5">
            {page.h1}
            {kind === "tibetan-translator" && (
              <span className="ml-3 align-middle inline-block text-sm font-semibold px-2 py-0.5 rounded bg-primary-subtle text-primary">{ui.beta}</span>
            )}
          </h1>
          <p className="text-lg md:text-xl text-foreground-secondary leading-relaxed mb-10 max-w-3xl">{page.intro}</p>

          {kind === "tibetan-translator" && (
            <>
              <IntlTranslator
                apiLanguage={content.apiLanguage}
                labels={{ toTibetan: ui.toTibetan, fromTibetan: ui.fromTibetan, swap: ui.swap }}
                placeholders={{ toTibetan: ui.placeholderToTibetan, fromTibetan: ui.placeholderFromTibetan }}
                samples={{ toTibetan: ui.sample, fromTibetan: TIBETAN_TRANSLATE_SAMPLE }}
                slug={analyticsSlug}
              />
              <p className="text-xs text-foreground-tertiary mt-3">{ui.widgetNote}</p>
            </>
          )}

          {kind === "tibetan-grammar-checker" && (
            <>
              <FreeTryWidget
                widget={{ kind: "grammar", placeholder: ui.placeholderGrammar, sample: TIBETAN_GRAMMAR_SAMPLE }}
                slug={analyticsSlug}
              />
              <p className="text-xs text-foreground-tertiary mt-3">{ui.widgetNote}</p>
            </>
          )}

          {kind === "tibetan-keyboard" && (
            <div className="bg-surface-elevated border border-border rounded-2xl p-6 md:p-8 space-y-3">
              <a
                href={PLAY_STORE_URL}
                data-cta="play_store"
                data-cta-location="intl_keyboard"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-foreground text-background font-semibold hover:opacity-90"
              >
                {ui.getOnPlay} <ArrowRight size={18} />
              </a>
              <p className="text-sm text-foreground-secondary">{ui.iphoneSoon}</p>
            </div>
          )}

          {kind === "" && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {INTL_SUB_PAGES.map((k) => (
                <Link
                  key={k}
                  href={intlPath(locale, k)}
                  className="border border-border rounded-xl p-5 bg-surface-elevated hover:border-primary transition-colors"
                >
                  <span className="font-semibold text-foreground">{content.pages[k].name}</span>
                  <span className="block text-sm text-foreground-secondary mt-2">{content.pages[k].metaDescription}</span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="bg-surface border-y border-border">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <h2 className={H2}>{ui.features}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {page.highlights.map((h) => (
                <div key={h.title} className="bg-surface-elevated border border-border rounded-xl p-5">
                  <h3 className="font-semibold text-foreground mb-1.5">{h.title}</h3>
                  <p className="text-sm text-foreground-secondary leading-relaxed">{h.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {(page.steps || kind === "tibetan-grammar-checker") && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid grid-cols-1 lg:grid-cols-2 gap-12">
            {page.steps && (
              <div>
                <h2 className={H2}>{ui.steps}</h2>
                <ol className="space-y-4">
                  {page.steps.map((s, i) => (
                    <li key={i} className="flex gap-4">
                      <span className="w-8 h-8 flex-shrink-0 rounded-full bg-primary text-on-primary flex items-center justify-center text-sm font-bold">
                        {i + 1}
                      </span>
                      <span className="text-foreground-secondary pt-1">{s}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {kind === "tibetan-grammar-checker" && (
              <div>
                <h2 className={H2}>{ui.examples}</h2>
                <div className="space-y-4">
                  {[
                    { label: ui.exampleErgative, ...TIBETAN_EXAMPLES.ergative },
                    { label: ui.exampleTsheg, ...TIBETAN_EXAMPLES.tsheg },
                  ].map((ex) => (
                    <div key={ex.label} className="border border-border rounded-xl p-4 bg-surface-elevated">
                      <p className="text-xs font-semibold tracking-wide text-foreground-tertiary mb-2">{ex.label}</p>
                      <p lang="bo" className="text-error/80 line-through mb-1 font-tibetan text-lg leading-loose">
                        {ex.before}
                      </p>
                      <p lang="bo" className="text-success font-tibetan text-lg leading-loose">
                        {ex.after}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 pt-4">
          <div className="rounded-2xl bg-[#1155cc] text-white p-8 md:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h2 className="text-2xl font-bold mb-2">{ui.ctaTitle}</h2>
              <p className="text-white/85">{ui.ctaBody}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/writing" data-cta="open_editor" data-cta-location="intl_footer" className="px-5 py-2.5 rounded-lg bg-white text-[#1155cc] font-semibold">
                {ui.openEditor}
              </Link>
              <a href={PLAY_STORE_URL} data-cta="play_store" data-cta-location="intl_footer" className="px-5 py-2.5 rounded-lg border border-white/40 font-semibold hover:bg-white/10">
                {ui.getOnPlay}
              </a>
            </div>
          </div>
        </section>

        <section className="bg-surface border-t border-border">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <h2 className={H2}>{ui.faq}</h2>
            <div className="divide-y divide-border border-y border-border">
              {page.faqs.map((f) => (
                <details key={f.question} className="group py-4">
                  <summary className="cursor-pointer list-none flex justify-between gap-4 font-medium text-foreground">
                    {f.question}
                    <span className="text-primary group-open:rotate-45 transition-transform" aria-hidden>
                      +
                    </span>
                  </summary>
                  <p className="mt-3 text-foreground-secondary leading-relaxed">{f.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
          {kind && (
            <div>
              <h2 className="text-xl font-bold text-foreground mb-5">{ui.morePages}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[...otherPages.map((k) => ({ path: intlPath(locale, k), name: content.pages[k].name })), { path: homePath, name: ui.home }].map((p) => (
                  <Link key={p.path} href={p.path} className="border border-border rounded-xl p-4 bg-surface-elevated hover:border-primary transition-colors">
                    <span className="font-semibold text-foreground">{p.name}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
          <nav aria-label={ui.otherLanguages}>
            <h2 className="text-xl font-bold text-foreground mb-4">{ui.otherLanguages}</h2>
            <ul className="flex flex-wrap gap-3">
              {INTL_LOCALES.filter((l) => l !== locale).map((l) => (
                <li key={l}>
                  <Link
                    href={intlPath(l, kind)}
                    hrefLang={INTL_CONTENT[l].lang}
                    lang={INTL_CONTENT[l].lang}
                    className="inline-block px-4 py-2 rounded-lg border border-border hover:border-primary text-foreground"
                  >
                    {INTL_CONTENT[l].nativeName}
                  </Link>
                </li>
              ))}
              {english && (
                <li>
                  <Link href={english} hrefLang="en" lang="en" className="inline-block px-4 py-2 rounded-lg border border-border hover:border-primary text-foreground">
                    English
                  </Link>
                </li>
              )}
            </ul>
          </nav>
        </section>
      </main>

      <Footer />
    </div>
  );
}
