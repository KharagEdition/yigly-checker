// The layout every tool landing page shares: the tool pages (/<tool>, src/data/tools.ts) and the
// translator pages (/translate/<pair>, src/data/translate-pairs.ts). Content comes from a ToolPage.

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Crown } from "lucide-react";
import NavBar from "@/app/component/NavBar";
import Footer from "@/app/component/Footer";
import MobileAssistantDemo from "@/app/component/MobileAssistantDemo";
import FreeTryWidget from "@/components/tools/FreeTryWidget";
import BetaBadge from "@/components/BetaBadge";
import { BreadcrumbStructuredData, FaqStructuredData } from "@/components/seo/StructuredData";
import type { ToolPage } from "@/data/tools";
import { PLAY_STORE_URL } from "@/lib/config";
import { BreadcrumbNav, EnglishOnly, T, TibetanOnly } from "@/components/T";

/** One step of the breadcrumb trail: `name` for structured data, `label` for the page. */
export interface Crumb {
  name: string;
  path: string;
  label: ReactNode;
}

/** A card under "More tools". */
export interface RelatedLink {
  href: string;
  label: ReactNode;
  description: string;
}

export default function ToolPageView({ tool, crumbs, related }: { tool: ToolPage; crumbs: Crumb[]; related: RelatedLink[] }) {
  const isApp = tool.slug === "tibetan-grammar-app";

  return (
    <div className="min-h-screen bg-background">
      <BreadcrumbStructuredData items={crumbs.map(({ name, path }) => ({ name, path }))} />
      <FaqStructuredData faqs={tool.faqs} />
      <NavBar />

      <main className="pt-24 md:pt-28">
        {/* Hero + tool */}
        <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
          <BreadcrumbNav className="text-sm text-foreground-tertiary mb-6">
            {crumbs.map((c, i) =>
              i < crumbs.length - 1 ? (
                <span key={c.path}>
                  <Link href={c.path} className="hover:text-primary">
                    {c.label}
                  </Link>
                  <span className="mx-2">/</span>
                </span>
              ) : (
                <span key={c.path} className="text-foreground-secondary">
                  {c.label}
                </span>
              ),
            )}
          </BreadcrumbNav>
          <TibetanOnly>
            <p className="mb-4 text-sm text-foreground-secondary bg-surface border border-border rounded-lg px-3 py-2"><T k="tool.englishOnly" /></p>
          </TibetanOnly>
          <h1 className="text-4xl md:text-5xl font-bold text-foreground tracking-tight mb-5">
            {tool.h1}
            {tool.beta && <BetaBadge className="ml-3 relative -top-1" />}
          </h1>
          <p className="text-lg md:text-xl text-foreground-secondary leading-relaxed mb-10 max-w-3xl">{tool.intro}</p>

          {tool.widget.kind !== "none" ? (
            <FreeTryWidget widget={tool.widget} slug={tool.slug} />
          ) : isApp ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-10 items-center">
              <div className="space-y-4">
                <a
                  href={PLAY_STORE_URL}
                  data-cta="play_store"
                  data-cta-location="tool_hero"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-foreground text-background font-semibold hover:opacity-90"
                >
                  <T k="tool.getOnPlay" /> <ArrowRight size={18} />
                </a>
                <p className="text-sm text-foreground-secondary">
                  <T k="tool.noAndroid" />{" "}
                  <Link href="/writing" className="text-primary hover:underline">
                    <T k="tool.useWebEditor" />
                  </Link>
                </p>
              </div>
              <MobileAssistantDemo />
            </div>
          ) : (
            <div className="bg-surface-elevated border border-border rounded-2xl p-6 md:p-8 flex flex-col md:flex-row md:items-center gap-5 justify-between">
              <div>
                {tool.premium && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning mb-2">
                    <Crown size={14} /> <T k="tool.premiumFeature" />
                  </span>
                )}
                <p className="text-foreground font-medium">
                  <T k={tool.premium ? "tool.premiumBody" : "tool.freeBody"} />
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/writing"
                  data-cta="open_editor"
                  data-cta-location="tool_hero"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-on-primary font-medium hover:bg-primary-hover"
                >
                  <T k="tool.openEditor" /> <ArrowRight size={16} />
                </Link>
                {tool.premium && (
                  <Link
                    href="/#pricing"
                    data-cta="see_plans"
                    data-cta-location="tool_hero"
                    data-paywall-trigger="feature"
                    className="inline-flex items-center px-5 py-2.5 rounded-lg border border-border text-foreground font-medium hover:bg-surface-hover"
                  >
                    <T k="editor.seePlans" />
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>

        {/* What it does */}
        <section className="bg-surface border-y border-border">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <h2 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight mb-8"><T k="tool.whatItDoes" /></h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {tool.highlights.map((h) => (
                <div key={h.title} className="bg-surface-elevated border border-border rounded-xl p-5">
                  <h3 className="font-semibold text-foreground mb-1.5">{h.title}</h3>
                  <p className="text-sm text-foreground-secondary leading-relaxed">{h.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works + examples */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid grid-cols-1 lg:grid-cols-2 gap-12">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight mb-6"><T k="tool.howToUse" /></h2>
            <ol className="space-y-4">
              {tool.steps.map((s, i) => (
                <li key={i} className="flex gap-4">
                  <span className="w-8 h-8 flex-shrink-0 rounded-full bg-primary text-on-primary flex items-center justify-center text-sm font-bold">
                    {i + 1}
                  </span>
                  <span className="text-foreground-secondary pt-1">{s}</span>
                </li>
              ))}
            </ol>
          </div>
          {tool.examples && tool.examples.length > 0 && (
            <div>
              <h2 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight mb-6"><T k="tool.examples" /></h2>
              <div className="space-y-4">
                {tool.examples.map((ex) => (
                  <div key={ex.label} className="border border-border rounded-xl p-4 bg-surface-elevated">
                    <p className="text-xs font-semibold uppercase tracking-wide text-foreground-tertiary mb-2">{ex.label}</p>
                    <p className={`text-error/80 line-through mb-1 ${ex.tibetan ? "font-tibetan text-lg leading-loose" : "text-sm"}`}>
                      {ex.before}
                    </p>
                    <p className={`text-success ${ex.tibetan ? "font-tibetan text-lg leading-loose" : "text-sm"}`}>{ex.after}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Common phrases in both languages (translator pages) */}
        {tool.phrases && tool.phrases.length > 0 && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
            <h2 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight mb-6"><T k="tool.phrases" /></h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {tool.phrases.map((p) => (
                <div key={p.meaning} className="border border-border rounded-xl p-4 bg-surface-elevated">
                  <p className="text-xs font-semibold uppercase tracking-wide text-foreground-tertiary mb-2">{p.meaning}</p>
                  <p dir="auto" className={`text-foreground-secondary mb-1 ${p.fromTibetan ? "font-tibetan text-lg leading-loose" : "text-base"}`}>
                    {p.from}
                  </p>
                  <p dir="auto" className={`text-foreground font-medium ${p.toTibetan ? "font-tibetan text-lg leading-loose" : "text-base"}`}>
                    {p.to}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* App + editor CTA */}
        {!isApp && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
            <div className="rounded-2xl bg-[#1155cc] text-white p-8 md:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div>
                <h2 className="text-2xl font-bold mb-2"><T k="tool.ctaTitle" /></h2>
                <p className="text-white/85">
                  <T k="tool.ctaBody" />
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link href="/writing" data-cta="open_editor" data-cta-location="tool_footer" className="px-5 py-2.5 rounded-lg bg-white text-[#1155cc] font-semibold">
                  <T k="tool.openEditor" />
                </Link>
                <a href={PLAY_STORE_URL} data-cta="play_store" data-cta-location="tool_footer" className="px-5 py-2.5 rounded-lg border border-white/40 font-semibold hover:bg-white/10">
                  <T k="tool.androidApp" />
                </a>
              </div>
            </div>
          </section>
        )}

        {/* FAQ */}
        <section className="bg-surface border-t border-border">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <h2 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight mb-6"><T k="tool.questions" /></h2>
            <div className="divide-y divide-border border-y border-border">
              {tool.faqs.map((f) => (
                <details key={f.question} className="group py-4">
                  <summary className="cursor-pointer list-none flex justify-between gap-4 font-medium text-foreground">
                    {f.question}
                    <span className="text-primary group-open:rotate-45 transition-transform">+</span>
                  </summary>
                  <p className="mt-3 text-foreground-secondary leading-relaxed">{f.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Related tools */}
        {related.length > 0 && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <h2 className="text-xl font-bold text-foreground mb-5"><T k="tool.moreTools" /></h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {related.map((r) => (
                <Link
                  key={r.href}
                  href={r.href}
                  className="border border-border rounded-xl p-4 bg-surface-elevated hover:border-primary transition-colors"
                >
                  <span className="font-semibold text-foreground">{r.label}</span>
                  <EnglishOnly>
                    <span className="block text-sm text-foreground-secondary mt-1 line-clamp-2">{r.description}</span>
                  </EnglishOnly>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}
