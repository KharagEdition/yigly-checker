// Tool landing pages (SEO phase 2): one template, content from src/data/tools.ts.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ToolPageView from "@/components/tools/ToolPageView";
import { TOOLS, getTool, toolNameKey } from "@/data/tools";
import { T } from "@/components/T";
import { intlLanguagesForEnglishPath } from "@/data/intl-pages";

export const dynamicParams = false;

export function generateStaticParams() {
  return TOOLS.map((t) => ({ tool: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ tool: string }> }): Promise<Metadata> {
  const tool = getTool((await params).tool);
  if (!tool) return {};
  const path = `/${tool.slug}`;
  return {
    title: tool.metaTitle,
    description: tool.metaDescription,
    // hreflang back to the Japanese, Chinese and Korean versions of this page, where they exist.
    alternates: { canonical: path, languages: intlLanguagesForEnglishPath(path) },
    openGraph: { title: tool.metaTitle, description: tool.metaDescription, url: path },
    twitter: { title: tool.metaTitle, description: tool.metaDescription },
  };
}

export default async function ToolPage({ params }: { params: Promise<{ tool: string }> }) {
  const tool = getTool((await params).tool);
  if (!tool) notFound();

  const related = tool.related.map(getTool).filter((t): t is NonNullable<typeof t> => Boolean(t));

  return (
    <ToolPageView
      tool={tool}
      crumbs={[
        { name: "Home", path: "/", label: <T k="tool.home" /> },
        { name: tool.name, path: `/${tool.slug}`, label: <T k={toolNameKey(tool.slug)} /> },
      ]}
      related={related.map((r) => ({ href: `/${r.slug}`, label: <T k={toolNameKey(r.slug)} />, description: r.metaDescription }))}
    />
  );
}
