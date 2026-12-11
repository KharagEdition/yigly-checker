// Translator pages: Tibetan to and from each language in src/data/translate-pairs.ts.
// Same layout as the tool pages (ToolPageView); only the listed pairs exist.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ToolPageView from "@/components/tools/ToolPageView";
import { T } from "@/components/T";
import { intlLanguagesForEnglishPath } from "@/data/intl-pages";
import { getTool, toolNameKey } from "@/data/tools";
import { TRANSLATE_PAIRS, getPair, neighbourPairs, reversePair, type TranslatePair } from "@/data/translate-pairs";

export const dynamicParams = false;

export function generateStaticParams() {
  return TRANSLATE_PAIRS.map((p) => ({ pair: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ pair: string }> }): Promise<Metadata> {
  const pair = getPair((await params).pair);
  if (!pair) return {};
  const path = `/translate/${pair.slug}`;
  const { metaTitle: title, metaDescription: description } = pair.page;
  return {
    title,
    description,
    // hreflang back to the Japanese, Chinese and Korean translator pages (japanese-, chinese-, korean-to-tibetan).
    alternates: { canonical: path, languages: intlLanguagesForEnglishPath(path) },
    openGraph: { title, description, url: path },
    twitter: { title, description },
  };
}

function pairLink(p: TranslatePair) {
  return { href: `/translate/${p.slug}`, label: p.page.name, description: p.page.metaDescription };
}

export default async function TranslatePairPage({ params }: { params: Promise<{ pair: string }> }) {
  const pair = getPair((await params).pair);
  if (!pair) notFound();

  // The English page in the same direction: the pair most visitors also need.
  const english = getTool(pair.direction === "from-tibetan" ? "tibetan-to-english-translation" : "english-to-tibetan-translation")!;

  return (
    <ToolPageView
      tool={pair.page}
      crumbs={[
        { name: "Home", path: "/", label: <T k="tool.home" /> },
        { name: "Translate", path: "/translate", label: <T k="tool.translate" /> },
        { name: pair.page.name, path: `/translate/${pair.slug}`, label: pair.page.name },
      ]}
      related={[
        pairLink(reversePair(pair)),
        { href: `/${english.slug}`, label: <T k={toolNameKey(english.slug)} />, description: english.metaDescription },
        ...neighbourPairs(pair).map(pairLink),
      ]}
    />
  );
}
