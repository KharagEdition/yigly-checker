// The layout of the keyboard and app pages (src/data/keyboard-pages.ts): breadcrumb, H1, intro,
// store buttons, an optional tool (the Wylie converter, the app list), sections, FAQ and links.
// FAQPage and BreadcrumbList structured data come from the same data as the visible page.

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import NavBar from "@/app/component/NavBar";
import Footer from "@/app/component/Footer";
import { BreadcrumbStructuredData, FaqStructuredData } from "@/components/seo/StructuredData";
import { BreadcrumbNav, EnglishOnly, T, TibetanOnly } from "@/components/T";
import { INFO_PAGES, type InfoPage, type InfoSection } from "@/data/keyboard-pages";
import { getTool, toolNameKey } from "@/data/tools";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/config";

const h2 = "text-2xl md:text-3xl font-bold text-foreground tracking-tight mb-6";

/** Label and description of a related address: a page of this family, a tool page or /translate. */
export function relatedLink(href: string): { href: string; label: ReactNode; description: string } | null {
  const info = INFO_PAGES.find((p) => `/${p.slug}` === href);
  if (info) return { href, label: info.name, description: info.metaDescription };
  if (href === "/translate") return { href, label: <T k="tool.translate.title" />, description: "" };
  const tool = getTool(href.slice(1));
  if (tool) return { href, label: <T k={toolNameKey(tool.slug)} />, description: tool.metaDescription };
  return null;
}

function StoreButtons({ store }: { store: InfoPage["store"] }) {
  if (store === "none") return null;
  const iphoneLive = APP_STORE_URL.startsWith("https://");
  const showAndroid = store === "keyboard" || store === "android";
  const showIphone = store === "keyboard" || store === "iphone";
  return (
    <div className="flex flex-wrap items-center gap-3 mb-12">
      {showAndroid && (
        <a
          href={PLAY_STORE_URL}
          data-cta="play_store"
          data-cta-location="keyboard_hero"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-foreground text-background font-semibold hover:opacity-90"
        >
          <T k="tool.getOnPlay" /> <ArrowRight size={18} />
        </a>
      )}
      {showIphone &&
        (iphoneLive ? (
          <a
            href={APP_STORE_URL}
            data-cta="app_store"
            data-cta-location="keyboard_hero"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-border text-foreground font-semibold hover:bg-surface-hover"
          >
            <T k="kb.getOnAppStore" />
          </a>
        ) : (
          <span className="inline-flex items-center px-4 py-2 rounded-full border border-border bg-surface text-sm text-foreground-secondary">
            <T k="kb.iphoneSoon" />
          </span>
        ))}
      {store === "iphone" && (
        <Link href="/writing" data-cta="open_editor" data-cta-location="keyboard_hero" className="text-primary font-medium hover:underline">
          <T k="tool.useWebEditor" />
        </Link>
      )}
    </div>
  );
}

function Section({ section }: { section: InfoSection }) {
  return (
    <div className="mb-14">
      <h2 className={h2}>{section.title}</h2>
      {section.intro && <p className="text-foreground-secondary leading-relaxed max-w-3xl mb-6">{section.intro}</p>}
      {section.items && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {section.items.map((item) => (
            <div key={item.title} className="bg-surface-elevated border border-border rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-1.5">{item.title}</h3>
              <p className="text-sm text-foreground-secondary leading-relaxed">{item.text}</p>
            </div>
          ))}
        </div>
      )}
      {section.steps && (
        <ol className="space-y-4 max-w-3xl">
          {section.steps.map((s, i) => (
            <li key={i} className="flex gap-4">
              <span className="w-8 h-8 flex-shrink-0 rounded-full bg-primary text-on-primary flex items-center justify-center text-sm font-bold">{i + 1}</span>
              <span className="text-foreground-secondary pt-1">{s}</span>
            </li>
          ))}
        </ol>
      )}
      {section.wylie && (
        <div className="overflow-x-auto border border-border rounded-xl">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-foreground-tertiary">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold"><T k="kb.wylie" /></th>
                <th scope="col" className="px-4 py-3 font-semibold"><T k="kb.tibetan" /></th>
                <th scope="col" className="px-4 py-3 font-semibold"><T k="kb.note" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {section.wylie.map((row) => (
                <tr key={row.wylie}>
                  <td className="px-4 py-3 font-mono text-foreground whitespace-nowrap">{row.wylie}</td>
                  <td className="px-4 py-3 font-tibetan text-xl leading-loose text-foreground whitespace-nowrap">{row.tibetan}</td>
                  <td className="px-4 py-3 text-foreground-secondary">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function InfoPageView({ page, children }: { page: InfoPage; children?: ReactNode }) {
  const related = page.related.map(relatedLink).filter((r): r is NonNullable<typeof r> => r !== null);
  const path = `/${page.slug}`;
  return (
    <div className="min-h-screen bg-background">
      <BreadcrumbStructuredData
        items={[
          { name: "Home", path: "/" },
          { name: page.name, path },
        ]}
      />
      <FaqStructuredData faqs={page.faqs} />
      <NavBar />

      <main className="pt-24 md:pt-28">
        <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
          <BreadcrumbNav className="text-sm text-foreground-tertiary mb-6">
            <Link href="/" className="hover:text-primary">
              <T k="tool.home" />
            </Link>
            <span className="mx-2">/</span>
            <span className="text-foreground-secondary">{page.name}</span>
          </BreadcrumbNav>
          <TibetanOnly>
            <p className="mb-4 text-sm text-foreground-secondary bg-surface border border-border rounded-lg px-3 py-2"><T k="tool.englishOnly" /></p>
          </TibetanOnly>
          <h1 className="text-4xl md:text-5xl font-bold text-foreground tracking-tight mb-5">{page.h1}</h1>
          <p className="text-lg md:text-xl text-foreground-secondary leading-relaxed mb-8 max-w-3xl">{page.intro}</p>
          <StoreButtons store={page.store} />
          {children && <div className="mb-14">{children}</div>}
        </section>

        {page.sections.length > 0 && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            {page.sections.map((s) => (
              <Section key={s.title} section={s} />
            ))}
          </section>
        )}

        <section className="bg-surface border-t border-border">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <h2 className={h2}><T k="tool.questions" /></h2>
            <div className="divide-y divide-border border-y border-border">
              {page.faqs.map((f) => (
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

        {related.length > 0 && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <h2 className="text-xl font-bold text-foreground mb-5"><T k="tool.moreTools" /></h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {related.map((r) => (
                <Link key={r.href} href={r.href} className="border border-border rounded-xl p-4 bg-surface-elevated hover:border-primary transition-colors">
                  <span className="font-semibold text-foreground">{r.label}</span>
                  {r.description && (
                    <EnglishOnly>
                      <span className="block text-sm text-foreground-secondary mt-1 line-clamp-2">{r.description}</span>
                    </EnglishOnly>
                  )}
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
