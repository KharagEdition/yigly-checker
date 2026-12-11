// /zh-cn/<page>: the keyboard, translator and grammar checker pages in this language
// (content: src/data/intl-pages.ts). Only those three exist; anything else is a 404.

import { notFound } from "next/navigation";
import IntlPageView from "@/components/intl/IntlPageView";
import { INTL_SUB_PAGES, isIntlSubPage } from "@/data/intl-pages";
import { intlMetadata } from "@/lib/intl-metadata";

export const dynamicParams = false;

export function generateStaticParams() {
  return INTL_SUB_PAGES.map((page) => ({ page }));
}

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  return isIntlSubPage(page) ? intlMetadata("zh-cn", page) : {};
}

export default async function Page({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  if (!isIntlSubPage(page)) notFound();
  return <IntlPageView locale="zh-cn" kind={page} />;
}
