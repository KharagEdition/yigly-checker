// Metadata of the /ja, /zh-cn, /zh-tw and /ko pages (src/data/intl-pages.ts): title, description,
// canonical, hreflang alternates and Open Graph in the page's language.

import type { Metadata } from "next";
import { INTL_CONTENT, INTL_LOCALES, intlLanguages, intlPath, type IntlLocale, type IntlPageKind } from "@/data/intl-pages";
import { SITE_NAME } from "@/lib/site";

export function intlMetadata(locale: IntlLocale, kind: IntlPageKind): Metadata {
  const content = INTL_CONTENT[locale];
  const { metaTitle: title, metaDescription: description } = content.pages[kind];
  const path = intlPath(locale, kind);
  return {
    title,
    description,
    alternates: { canonical: path, languages: intlLanguages(locale, kind) },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title,
      description,
      url: path,
      locale: content.ogLocale,
      alternateLocale: INTL_LOCALES.filter((l) => l !== locale).map((l) => INTL_CONTENT[l].ogLocale),
    },
    twitter: { title, description },
  };
}
