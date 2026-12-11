// /translate: every translator page in one place (Tibetan to and from each language), grouped by
// region with a filter box. The groups are built here, on the server, so every link is in the HTML.

import type { Metadata } from "next";
import Link from "next/link";
import NavBar from "../component/NavBar";
import Footer from "../component/Footer";
import { BreadcrumbStructuredData } from "@/components/seo/StructuredData";
import { BreadcrumbNav, T } from "@/components/T";
import BetaBadge from "@/components/BetaBadge";
import TranslateHubList from "@/components/tools/TranslateHubList";
import { getTool, toolNameKey } from "@/data/tools";
import { hubGroups } from "@/data/translate-pairs";

const TITLE = "Tibetan Translator for 90+ Languages";
const DESCRIPTION =
  "Translate Tibetan to and from more than 90 languages: English, Hindi, Nepali, Chinese, Dzongkha, Japanese, French and more. Free AI translator in beta.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/translate" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/translate" },
  twitter: { title: TITLE, description: DESCRIPTION },
};

const cardClass = "block border border-border rounded-xl p-4 bg-surface-elevated hover:border-primary transition-colors font-semibold text-foreground";

export default function TranslateHubPage() {
  const toTibetan = getTool("english-to-tibetan-translation")!;
  const fromTibetan = getTool("tibetan-to-english-translation")!;
  return (
    <div className="min-h-screen bg-background">
      <BreadcrumbStructuredData
        items={[
          { name: "Home", path: "/" },
          { name: "Translate", path: "/translate" },
        ]}
      />
      <NavBar />
      <main className="pt-24 md:pt-28">
        <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
          <BreadcrumbNav className="text-sm text-foreground-tertiary mb-6">
            <Link href="/" className="hover:text-primary">
              <T k="tool.home" />
            </Link>
            <span className="mx-2">/</span>
            <span className="text-foreground-secondary"><T k="tool.translate" /></span>
          </BreadcrumbNav>
          <h1 className="text-4xl md:text-5xl font-bold text-foreground tracking-tight mb-5">
            <T k="tool.translate.title" />
            <BetaBadge className="ml-3 relative -top-1" />
          </h1>
          <p className="text-lg md:text-xl text-foreground-secondary leading-relaxed mb-10 max-w-3xl"><T k="tool.translate.intro" /></p>

          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-12">
            {[toTibetan, fromTibetan].map((tool) => (
              <li key={tool.slug}>
                <Link href={`/${tool.slug}`} className={cardClass}>
                  <T k={toolNameKey(tool.slug)} />
                </Link>
              </li>
            ))}
          </ul>

          <TranslateHubList groups={hubGroups()} />
        </section>
      </main>
      <Footer />
    </div>
  );
}
