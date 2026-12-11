import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";
import { TOOLS } from "@/data/tools";
import { TRANSLATE_PAIRS } from "@/data/translate-pairs";
import { intlLanguagesForEnglishPath, intlSitemapEntries } from "@/data/intl-pages";
import { INFO_PAGES } from "@/data/keyboard-pages";

// Add new pages here (tool pages, guides) as they ship.
const PAGES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/writing", priority: 0.8, changeFrequency: "monthly" },
  ...TOOLS.map((t) => ({ path: `/${t.slug}`, priority: 0.9, changeFrequency: "monthly" as const })),
  { path: "/translate", priority: 0.9, changeFrequency: "monthly" },
  ...TRANSLATE_PAIRS.map((p) => ({ path: `/translate/${p.slug}`, priority: 0.7, changeFrequency: "monthly" as const })),
  ...INFO_PAGES.map((p) => ({ path: `/${p.slug}`, priority: 0.8, changeFrequency: "monthly" as const })),
  { path: "/delete-account", priority: 0.2, changeFrequency: "yearly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [...PAGES.map((p) => {
    // English pages with a Japanese, Chinese or Korean version list them, as those list this page.
    const languages = intlLanguagesForEnglishPath(p.path);
    return {
      url: absoluteUrl(p.path),
      lastModified,
      changeFrequency: p.changeFrequency,
      priority: p.priority,
      ...(languages ? { alternates: { languages: Object.fromEntries(Object.entries(languages).map(([k, path]) => [k, absoluteUrl(path)])) } } : {}),
    };
  }), ...intlSitemapEntries(lastModified)];
}
