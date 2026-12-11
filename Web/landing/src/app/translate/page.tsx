// /translate: every translator page in one place (Tibetan to and from each language).

import type { Metadata } from "next";
import Link from "next/link";
import NavBar from "../component/NavBar";
import Footer from "../component/Footer";
import { BreadcrumbStructuredData } from "@/components/seo/StructuredData";
import { BreadcrumbNav, T } from "@/components/T";
import { getTool, toolNameKey } from "@/data/tools";
import { TRANSLATE_PAIRS, type PairDirection } from "@/data/translate-pairs";

const TITLE = "Tibetan Translator for 20+ Languages";
const DESCRIPTION =
  "Translate Tibetan to and from English, Hindi, Nepali, Chinese, Dzongkha, Japanese, French, German and more. Free AI translator, no sign-in for short text.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/translate" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/translate" },
  twitter: { title: TITLE, description: DESCRIPTION },
};

const ENGLISH_SLUG: Record<PairDirection, string> = {
  "from-tibetan": "tibetan-to-english-translation",
  "to-tibetan": "english-to-tibetan-translation",
};

const cardClass = "border border-border rounded-xl p-4 bg-surface-elevated hover:border-primary transition-colors";

function PairList({ direction }: { direction: PairDirection }) {
  const english = getTool(ENGLISH_SLUG[direction])!;
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      <li>
        <Link href={`/${english.slug}`} className={`block ${cardClass}`}>
          <span className="font-semibold text-foreground"><T k={toolNameKey(english.slug)} /></span>
        </Link>
      </li>
      {TRANSLATE_PAIRS.filter((p) => p.direction === direction).map((p) => (
        <li key={p.slug}>
          <Link href={`/translate/${p.slug}`} className={`block ${cardClass}`}>
            <span className="font-semibold text-foreground">{p.page.name}</span>
            <span dir="auto" className="block text-sm text-foreground-secondary mt-1">{p.language.nativeName}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function TranslateHubPage() {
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
          <h1 className="text-4xl md:text-5xl font-bold text-foreground tracking-tight mb-5"><T k="tool.translate.title" /></h1>
          <p className="text-lg md:text-xl text-foreground-secondary leading-relaxed mb-12 max-w-3xl"><T k="tool.translate.intro" /></p>

          <h2 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight mb-6"><T k="tool.translate.fromTibetan" /></h2>
          <PairList direction="from-tibetan" />

          <h2 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight mt-14 mb-6"><T k="tool.translate.toTibetan" /></h2>
          <PairList direction="to-tibetan" />
        </section>
      </main>
      <Footer />
    </div>
  );
}
