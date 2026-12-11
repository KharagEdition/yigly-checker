// JSON-LD structured data (schema.org) for search engines and AI answer engines.

import React from "react";
import { SITE_URL, SITE_NAME, SITE_DESCRIPTION, PUBLISHER, SUPPORT_EMAIL, ANDROID_PACKAGE, absoluteUrl } from "@/lib/site";
import { APP_STORE_URL, PLAY_STORE_URL, type InstallerInfo } from "@/lib/config";
import type { FaqItem } from "@/data/faq";

/** Renders one JSON-LD block. "<" is escaped so text can never close the script tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

const ORG_ID = `${SITE_URL}/#organization`;
const SITE_ID = `${SITE_URL}/#website`;
const APP_ID = `${SITE_URL}/#app`;

/** Organization, WebSite, the web app and the Android app — on every page. */
export function SiteStructuredData() {
  const graph: Record<string, unknown>[] = [
    {
      "@type": "Organization",
      "@id": ORG_ID,
      name: PUBLISHER.name,
      url: PUBLISHER.url,
      logo: absoluteUrl("/app-icon.png"),
      email: SUPPORT_EMAIL,
      brand: { "@type": "Brand", name: SITE_NAME },
    },
    {
      "@type": "WebSite",
      "@id": SITE_ID,
      url: SITE_URL,
      name: SITE_NAME,
      alternateName: ["Yigly", "Tibetan Grammar Checker"],
      description: SITE_DESCRIPTION,
      inLanguage: ["en", "bo"],
      publisher: { "@id": ORG_ID },
    },
    {
      "@type": "WebApplication",
      "@id": APP_ID,
      name: SITE_NAME,
      url: absoluteUrl("/writing"),
      description: SITE_DESCRIPTION,
      applicationCategory: "EducationalApplication",
      operatingSystem: "Any (web browser)",
      inLanguage: ["en", "bo"],
      featureList: [
        "Tibetan grammar checker",
        "Tibetan spell checker (tsheg and shad)",
        "English grammar checker",
        "Tibetan honorific (ཞེ་ས) tone suggestions",
        "English to Tibetan translation",
        "Tibetan to English translation",
        "AI humanizer",
        "AI content writer",
      ],
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD", description: "Free plan" },
      publisher: { "@id": ORG_ID },
    },
    {
      "@type": "MobileApplication",
      name: `${SITE_NAME} for Android`,
      operatingSystem: "Android",
      applicationCategory: "EducationalApplication",
      downloadUrl: PLAY_STORE_URL,
      installUrl: PLAY_STORE_URL,
      identifier: ANDROID_PACKAGE,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@id": ORG_ID },
    },
  ];

  if (APP_STORE_URL.startsWith("http")) {
    graph.push({
      "@type": "MobileApplication",
      name: `${SITE_NAME} for iOS`,
      operatingSystem: "iOS",
      applicationCategory: "EducationalApplication",
      downloadUrl: APP_STORE_URL,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@id": ORG_ID },
    });
  }

  return <JsonLd data={{ "@context": "https://schema.org", "@graph": graph }} />;
}

/**
 * The Windows desktop app as a SoftwareApplication, or null while it has no download (the site then
 * says "coming soon" and claims nothing). Version and size only when the deploy set them.
 * Unpublished apps (iPhone, Mac, the browser extension) get no entry.
 */
export function windowsAppSchema(href: string, installer: InstallerInfo | null): Record<string, unknown> | null {
  if (!href) return null;
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: `${SITE_NAME} for Windows`,
    operatingSystem: "Windows 10, Windows 11",
    applicationCategory: "BusinessApplication",
    downloadUrl: href.startsWith("/") ? absoluteUrl(href) : href,
    ...(installer ? { softwareVersion: installer.version, fileSize: `${Math.max(1, Math.round(installer.size / (1024 * 1024)))}MB` } : {}),
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@id": ORG_ID },
  };
}

export function WindowsAppStructuredData({ href, installer }: { href: string; installer: InstallerInfo | null }) {
  const data = windowsAppSchema(href, installer);
  return data ? <JsonLd data={data} /> : null;
}

/** BreadcrumbList for a page's visible breadcrumb trail. */
export function BreadcrumbStructuredData({ items }: { items: { name: string; path: string }[] }) {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: items.map((item, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: item.name,
          item: absoluteUrl(item.path),
        })),
      }}
    />
  );
}

/** FAQPage for a visible FAQ list (must match what the page shows). */
export function FaqStructuredData({ faqs }: { faqs: FaqItem[] }) {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({
          "@type": "Question",
          name: f.question,
          acceptedAnswer: { "@type": "Answer", text: f.answer },
        })),
      }}
    />
  );
}
